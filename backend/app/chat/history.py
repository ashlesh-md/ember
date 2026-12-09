"""Turn client-supplied history into a valid, bounded model prompt."""

from __future__ import annotations

from typing import List, Sequence

from ..llm import ChatTurn
from .protocol import WireTurn


class InvalidHistory(ValueError):
    pass


def build_turns(messages: Sequence[WireTurn], window: int, max_chars: int) -> List[ChatTurn]:
    """Normalise history for the Messages API.

    - keeps only the last `window` messages (bounded cost + latency per request)
    - drops empty messages and truncates very long ones
    - merges consecutive messages from the same role (e.g. the user sent two
      messages while the previous reply failed)
    - drops leading assistant turns (the character's greeting): the API needs
      the conversation to start with a user turn
    - requires the conversation to end with a user turn
    """
    turns: List[ChatTurn] = []
    for m in messages[-window:]:
        text = m.content.strip()[:max_chars]
        if not text:
            continue
        if turns and turns[-1].role == m.role:
            turns[-1] = ChatTurn(m.role, f"{turns[-1].content}\n\n{text}")
        else:
            turns.append(ChatTurn(m.role, text))

    while turns and turns[0].role == "assistant":
        turns.pop(0)

    if not turns or turns[-1].role != "user":
        raise InvalidHistory("conversation must end with a user message")
    return turns
