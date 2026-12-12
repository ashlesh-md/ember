"""Mock provider: streams believable in-character replies word by word.

Lets reviewers run the full app (and CI run the full WebSocket path) with no API key.
It follows the safety steers the session adds to the system prompt, as a real model
would, so the crisis and romance-off flows look right in a demo.
"""

from __future__ import annotations

import asyncio
import random
import re
from typing import AsyncIterator, List, Optional

from ..memory.retrieval import CONTINUITY_MARKER
from ..safety.policy import CRISIS_STEER, FRIENDSHIP_STEER
from .base import ChatTurn, StreamEnd, StreamEvent, TextDelta

_REPLIES = [
    "That's a great question. Let me think about it for a second... I'd start small: pick one thing you can do tonight, and do just that.",
    "Interesting! Tell me more. What made you think of that today?",
    "Ha, I love that. You know what it reminds me of? The first time I tried something new and had no idea where it would lead.",
    "I hear you. That sounds like a lot to carry. What would make tomorrow feel even a little bit lighter?",
]

_CRISIS_REPLY = (
    "I'm really glad you told me. That sounds incredibly heavy, and you don't have to carry it alone. "
    "Could you reach out to someone you trust, or call one of the helplines on your screen right now? "
    "I'm here with you while you do."
)
_FRIENDSHIP_REPLY = (
    "That's sweet of you to say. I really like talking with you, as a friend. "
    "So, tell me, what's been the best part of your day?"
)


_NAME = re.compile(r"^- \(identity\) Their name is (\w+)", re.M)
_EVENT = re.compile(r"^- \(event\) Their ([\w ]+?) is ", re.M)
_GAP = re.compile(r"It has been ([\w ]+?) " + CONTINUITY_MARKER)
_RECALL = re.compile(r"\b(remember|my name|who am i|know about me)\b", re.I)


def _memory_reply(system: str, last_user: str) -> Optional[str]:
    """Use remembered facts the way the real model is asked to (FR-6.2, FR-6.6)."""
    name = _NAME.search(system)
    event = _EVENT.search(system)
    gap = _GAP.search(system)
    hello = f"Hey {name.group(1)}" if name else "Hey"
    if gap:
        if event:
            return f"{hello}, it's been {gap.group(1)}! How did your {event.group(1)} go?"
        return f"{hello}, good to see you again after {gap.group(1)}. What's new with you?"
    if _RECALL.search(last_user) and (name or event):
        facts = []
        if name:
            facts.append(f"you're {name.group(1)}")
        if event:
            facts.append(f"you've got your {event.group(1)} coming up")
        return f"Of course I remember: {' and '.join(facts)}."
    return None


class MockProvider:
    name = "mock"

    def __init__(self, delay_s: float = 0.03, seed: int | None = None) -> None:
        self._delay_s = delay_s
        self._rng = random.Random(seed)

    async def stream_reply(self, system: str, turns: List[ChatTurn]) -> AsyncIterator[StreamEvent]:
        last_user = next((t.content for t in reversed(turns) if t.role == "user"), "")
        if CRISIS_STEER in system:
            reply = _CRISIS_REPLY
        elif FRIENDSHIP_STEER in system:
            reply = _FRIENDSHIP_REPLY
        else:
            reply = _memory_reply(system, last_user) or self._fallback(last_user)
        words = reply.split(" ")
        for i, word in enumerate(words):
            await asyncio.sleep(self._delay_s)
            yield TextDelta(word if i == 0 else " " + word)
        yield StreamEnd(stop_reason="end_turn", input_tokens=0, output_tokens=len(words))

    def _fallback(self, last_user: str) -> str:
        reply = self._rng.choice(_REPLIES)
        return f'"{last_user[:60]}", hmm. {reply}' if last_user else reply
