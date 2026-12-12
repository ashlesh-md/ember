"""Rate limiting: a token bucket per connection, and per-device limits across connections.

For multiple instances, the same algorithms move to Redis keyed by user id.
"""

from __future__ import annotations

import time
from collections import OrderedDict
from typing import Callable


class TokenBucket:
    def __init__(self, capacity: int, refill_per_s: float, clock: Callable[[], float] = time.monotonic) -> None:
        self._capacity = float(capacity)
        self._refill = refill_per_s
        self._clock = clock
        self._tokens = float(capacity)
        self._last = clock()

    def try_take(self) -> bool:
        now = self._clock()
        self._tokens = min(self._capacity, self._tokens + (now - self._last) * self._refill)
        self._last = now
        if self._tokens >= 1:
            self._tokens -= 1
            return True
        return False


class DeviceLimiter:
    """Per-device limits shared by every connection of this process (TRD TR-9).

    A device that opens many sockets still gets one bucket and one daily
    allowance. In a multi-instance deployment this moves to Redis with the same
    interface. Entries are bounded so a flood of fake ids can't grow memory.
    """

    MAX_DEVICES = 50_000

    def __init__(
        self,
        burst: int,
        refill_per_s: float,
        daily_cap: int,
        clock: Callable[[], float] = time.monotonic,
        wall_clock: Callable[[], float] = time.time,
    ) -> None:
        self._burst = burst
        self._refill = refill_per_s
        self._daily_cap = daily_cap
        self._clock = clock
        self._wall = wall_clock
        self._buckets: "OrderedDict[str, TokenBucket]" = OrderedDict()
        self._daily: "OrderedDict[str, tuple[int, int]]" = OrderedDict()  # device -> (day, count)

    def check(self, device_id: str) -> str | None:
        """Returns None if allowed, else "rate_limited" or "daily_limit"."""
        day = int(self._wall() // 86_400)
        used_day, used = self._daily.get(device_id, (day, 0))
        if used_day != day:
            used = 0
        if used >= self._daily_cap:
            return "daily_limit"

        bucket = self._buckets.get(device_id)
        if bucket is None:
            bucket = TokenBucket(self._burst, self._refill, self._clock)
            self._buckets[device_id] = bucket
        self._buckets.move_to_end(device_id)
        if not bucket.try_take():
            return "rate_limited"

        self._daily[device_id] = (day, used + 1)
        self._daily.move_to_end(device_id)
        for store in (self._buckets, self._daily):
            while len(store) > self.MAX_DEVICES:
                store.popitem(last=False)
        return None

    def seconds_until_reset(self) -> int:
        return 86_400 - int(self._wall() % 86_400)
