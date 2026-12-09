"""Token-bucket rate limiter (per connection).

For multiple instances, the same algorithm moves to Redis keyed by user id.
"""

from __future__ import annotations

import time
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
