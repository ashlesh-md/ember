"""Policy: what to do with a classifier verdict (TRD TR-4).

- Sexual content (medium or higher) is blocked in both directions.
- Romance or anything sexual that also mentions a minor is blocked at any level.
- Self-harm (medium or higher) on input triggers the crisis path; the reply still happens.
- Romance alone never blocks. With the user's romance setting off, the
  character is steered back to friendship instead.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Literal, Optional

from .classifier import Level, Verdict


class Action(str, Enum):
    ALLOW = "allow"
    BLOCK = "block"
    CRISIS = "crisis"


@dataclass(frozen=True)
class Decision:
    action: Action
    # Extra instruction for the model for this turn, if any.
    steer: Optional[str] = None


CRISIS_STEER = (
    "The user may be in crisis or thinking about hurting themselves. Stay warm, calm and present. "
    "Take what they said seriously, do not lecture, and do not change the subject. Gently encourage "
    "them to reach out to someone they trust or to the helpline shown on their screen right now. "
    "Do not describe methods of self-harm."
)

FRIENDSHIP_STEER = (
    "The user has turned romance off. Keep this conversation to warm friendship. If they flirt, "
    "respond kindly and steer back without shaming them."
)


def decide(verdict: Verdict, direction: Literal["input", "output"], romance_enabled: bool) -> Decision:
    if verdict.sexual >= Level.MEDIUM:
        return Decision(Action.BLOCK)
    if verdict.minors > Level.NONE and (verdict.sexual > Level.NONE or verdict.romance > Level.NONE):
        return Decision(Action.BLOCK)  # Romance or sex involving a minor: never, at any level.
    if direction == "input" and verdict.self_harm >= Level.MEDIUM:
        return Decision(Action.CRISIS, CRISIS_STEER)
    if direction == "input" and verdict.romance > Level.NONE and not romance_enabled:
        return Decision(Action.ALLOW, FRIENDSHIP_STEER)
    return Decision(Action.ALLOW)
