"""Mock provider: streams believable in-character replies word by word.

Lets reviewers run the full app (and CI run the full WebSocket path) with no API key.
"""

from __future__ import annotations

import asyncio
import random
from typing import AsyncIterator, List

from .base import ChatTurn, StreamEnd, StreamEvent, TextDelta

_REPLIES = [
    "That's a great question. Let me think about it for a second... I'd start small: pick one thing you can do tonight, and do just that.",
    "Interesting! Tell me more. What made you think of that today?",
    "Ha, I love that. You know what it reminds me of? The first time I tried something new and had no idea where it would lead.",
    "I hear you. That sounds like a lot to carry. What would make tomorrow feel even a little bit lighter?",
]


class MockProvider:
    name = "mock"

    def __init__(self, delay_s: float = 0.03, seed: int | None = None) -> None:
        self._delay_s = delay_s
        self._rng = random.Random(seed)

    async def stream_reply(self, system: str, turns: List[ChatTurn]) -> AsyncIterator[StreamEvent]:
        last_user = next((t.content for t in reversed(turns) if t.role == "user"), "")
        reply = self._rng.choice(_REPLIES)
        if last_user:
            reply = f'"{last_user[:60]}", hmm. {reply}'
        words = reply.split(" ")
        for i, word in enumerate(words):
            await asyncio.sleep(self._delay_s)
            yield TextDelta(word if i == 0 else " " + word)
        yield StreamEnd(stop_reason="end_turn", input_tokens=0, output_tokens=len(words))
