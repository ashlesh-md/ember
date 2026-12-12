"""What the chat session uses: memory context for a turn, and noting new messages.

Extraction runs once a conversation has been quiet for `idle_s` (TR-27): the
user's recent messages are buffered per (device, character) and the timer
restarts with each one. Buffers live in this process only; a restart before
the timer fires loses that batch, which costs a few facts and nothing else.
"""

from __future__ import annotations

import asyncio
import logging
import time
from typing import Callable, Dict, List, Optional, Tuple

from .extractor import Extractor
from .retrieval import continuity_line, memory_block, select
from .store import MemoryStore

log = logging.getLogger(__name__)

MAX_BUFFERED = 30

_Key = Tuple[str, str]


class MemoryService:
    def __init__(self, store: MemoryStore, extractor: Extractor, idle_s: float,
                 clock: Callable[[], float] = time.time) -> None:
        self.store = store
        self._extractor = extractor
        self._idle_s = idle_s
        self._clock = clock
        self._pending: Dict[_Key, List[str]] = {}
        self._timers: Dict[_Key, asyncio.Task] = {}

    async def context_for(self, device: str, character: str, query: str) -> Optional[str]:
        """Memory block plus continuity for the system prompt; None when memory is off."""
        return await asyncio.to_thread(self._context, device, character, query)

    def _context(self, device: str, character: str, query: str) -> Optional[str]:
        if not self.store.enabled(device, character):
            return None
        now = self._clock()
        previous = self.store.touch(device, character)
        chosen = select(self.store.list(device, character), query, now)
        parts = [memory_block(chosen), continuity_line(previous, now, self.store.summary(device, character))]
        return "\n\n".join(p for p in parts if p)

    def note(self, device: str, character: str, text: str) -> None:
        """Buffer a user message for extraction and restart the idle timer."""
        key = (device, character)
        buffer = self._pending.setdefault(key, [])
        buffer.append(text)
        del buffer[:-MAX_BUFFERED]
        timer = self._timers.pop(key, None)
        if timer is not None:
            timer.cancel()
        self._timers[key] = asyncio.create_task(self._after_idle(key))

    async def _after_idle(self, key: _Key) -> None:
        await asyncio.sleep(self._idle_s)
        self._timers.pop(key, None)
        await self.flush(key)

    async def flush(self, key: Optional[_Key] = None) -> int:
        """Extract now (one key, or everything buffered). Returns facts added or changed."""
        keys = [key] if key else list(self._pending)
        changed = 0
        for k in keys:
            texts = self._pending.pop(k, [])
            if not texts:
                continue
            device, character = k
            try:
                existing = await asyncio.to_thread(self.store.list, device, character)
                result = await self._extractor.extract(texts, existing)
                changed += await asyncio.to_thread(
                    self.store.apply, device, character, result.candidates, result.summary
                )
            except Exception:
                log.exception("memory extraction failed")  # never the text itself
        return changed

    async def close(self) -> None:
        for task in self._timers.values():
            task.cancel()
        self._timers.clear()
