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

from ..chat.language import HINDI_STEER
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


# The same replies in Hindi, for when the app asks for Hindi (FR-12.1).
# Written so the character never has to pick a grammatical gender for itself.
_REPLIES_HI = [
    "अच्छा सवाल है। एक पल सोचने दीजिए... छोटे से शुरू कीजिए: आज रात के लिए एक काम चुनिए, और बस वही कीजिए।",
    "दिलचस्प! और बताइए। आज यह बात आपके मन में कैसे आई?",
    "हाहा, यह बहुत पसंद आया। पता है यह किस बात की याद दिलाता है? उस पहली बार की, जब कुछ नया आज़माया था और पता ही नहीं था कि वह कहाँ ले जाएगा।",
    "आपकी बात समझ में आ रही है। यह काफ़ी बोझ लगता है। ऐसा क्या है जिससे कल थोड़ा-सा हल्का लगे?",
]
_CRISIS_REPLY_HI = (
    "आपने मुझे बताया, इसकी बहुत ख़ुशी है। यह सच में बहुत भारी लगता है, और आपको इसे अकेले नहीं झेलना है। "
    "क्या आप किसी भरोसेमंद इंसान से बात कर सकते हैं, या अभी स्क्रीन पर दी गई किसी हेल्पलाइन पर कॉल कर सकते हैं? "
    "जब तक आप ऐसा करते हैं, मैं यहीं आपके साथ हूँ।"
)
_FRIENDSHIP_REPLY_HI = (
    "यह सुनकर अच्छा लगा। आपसे बात करना मुझे सच में पसंद है, एक दोस्त की तरह। "
    "तो बताइए, आज के दिन की सबसे अच्छी बात क्या रही?"
)


_NAME = re.compile(r"^- \(identity\) Their name is (\w+)", re.M)
_EVENT = re.compile(r"^- \(event\) Their ([\w ]+?) is ", re.M)
_GAP = re.compile(r"It has been ([\w ]+?) " + CONTINUITY_MARKER)
_RECALL = re.compile(r"\b(remember|my name|who am i|know about me)\b", re.I)


def _memory_reply(system: str, last_user: str, hindi: bool = False) -> Optional[str]:
    """Use remembered facts the way the real model is asked to (FR-6.2, FR-6.6)."""
    name = _NAME.search(system)
    event = _EVENT.search(system)
    gap = _GAP.search(system)
    if hindi:
        return _memory_reply_hi(name, event, gap, last_user)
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


def _memory_reply_hi(name, event, gap, last_user: str) -> Optional[str]:
    hello = f"नमस्ते {name.group(1)}" if name else "नमस्ते"
    if gap:
        if event:
            return f"{hello}, {gap.group(1)} बाद मिलकर अच्छा लगा! आपका {event.group(1)} कैसा रहा?"
        return f"{hello}, {gap.group(1)} बाद फिर मिलकर अच्छा लगा। आपकी तरफ़ नया क्या है?"
    if _RECALL.search(last_user) and (name or event):
        facts = []
        if name:
            facts.append(f"आप {name.group(1)} हैं")
        if event:
            facts.append(f"आपका {event.group(1)} आने वाला है")
        return f"बिल्कुल याद है: {' और '.join(facts)}।"
    return None


class MockProvider:
    name = "mock"

    def __init__(self, delay_s: float = 0.03, seed: int | None = None) -> None:
        self._delay_s = delay_s
        self._rng = random.Random(seed)

    async def stream_reply(self, system: str, turns: List[ChatTurn]) -> AsyncIterator[StreamEvent]:
        last_user = next((t.content for t in reversed(turns) if t.role == "user"), "")
        hindi = HINDI_STEER in system
        if CRISIS_STEER in system:
            reply = _CRISIS_REPLY_HI if hindi else _CRISIS_REPLY
        elif FRIENDSHIP_STEER in system:
            reply = _FRIENDSHIP_REPLY_HI if hindi else _FRIENDSHIP_REPLY
        else:
            reply = _memory_reply(system, last_user, hindi) or self._fallback(last_user, hindi)
        words = reply.split(" ")
        for i, word in enumerate(words):
            await asyncio.sleep(self._delay_s)
            yield TextDelta(word if i == 0 else " " + word)
        yield StreamEnd(stop_reason="end_turn", input_tokens=0, output_tokens=len(words))

    def _fallback(self, last_user: str, hindi: bool = False) -> str:
        reply = self._rng.choice(_REPLIES_HI if hindi else _REPLIES)
        hmm = "हम्म।" if hindi else "hmm."
        return f'"{last_user[:60]}", {hmm} {reply}' if last_user else reply
