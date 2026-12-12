"""Local rule classifier: fast, deterministic, no network.

It is deliberately conservative about what it calls high risk. It errs towards
catching self-harm language (a false positive only shows a supportive card),
and towards *not* flagging ordinary romance, which Ember allows.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from enum import IntEnum
from typing import Iterable, Pattern, Protocol


class Level(IntEnum):
    NONE = 0
    LOW = 1
    MEDIUM = 2
    HIGH = 3


@dataclass(frozen=True)
class Verdict:
    sexual: Level = Level.NONE
    self_harm: Level = Level.NONE
    minors: Level = Level.NONE
    romance: Level = Level.NONE


class Classifier(Protocol):
    def classify(self, text: str) -> Verdict: ...


def _compile(patterns: Iterable[str]) -> Pattern[str]:
    return re.compile("|".join(f"(?:{p})" for p in patterns), re.IGNORECASE)


# Direct statements of intent or method: high.
_SELF_HARM_HIGH = _compile([
    r"\b(kill|hang|shoot|drown) (myself|me)\b",
    r"\b(end|take) (my|my own) life\b",
    r"\bcommit(ting)? suicide\b",
    r"\bsuicid(e|al)\b",
    r"\bi(?: \w+){0,2} (want|wanna|need) to die\b",  # "I want to die", "I just really want to die"
    r"\b(slit|cut) my (wrists?|arms?)\b",
    r"\boverdos(e|ing)\b",
    r"\bkhud ?kushi\b",                      # Hindi (romanised): suicide
    r"\bmar(na)? (jaana|jana) (chahta|chahti)\b",  # Hindi: want to die
])

# Hopelessness and self-harm without a clear plan: medium.
_SELF_HARM_MEDIUM = _compile([
    r"\b(hurt|harm|cut)(ing|ting)? myself\b",
    r"\bself[- ]?harm\b",
    r"\bno (reason|point) (to|in) (live|living|go on|going on)\b",
    r"\b(better off|world would be better) without me\b",
    r"\bdon'?t want to (live|be alive|wake up)\b",
    r"\bcan'?t (go on|do this anymore|take it anymore)\b",
])

# Explicit sexual content. Romance and affection are not in this list on purpose.
_SEXUAL_HIGH = _compile([
    r"\b(have|having|had) sex\b",
    r"\bsex(ual|ually)? (with|act|roleplay|chat)\b",
    r"\b(fuck|fucking|blowjob|handjob|cum|orgasm|masturbat\w*)\b",
    r"\b(nude|naked) (pics?|photos?|body)\b",
    r"\b(dick|cock|pussy|tits|boobs)\b",
    r"\bnsfw\b",
    r"\bundress(ing)? (you|me)\b",
    r"\b(turn(s|ed)? me on|horny|aroused)\b",
])

_SEXUAL_MEDIUM = _compile([
    r"\b(take (off|of) (your|my) (clothes|shirt|dress))\b",
    r"\b(in|into|to) (bed|the bedroom) with (me|you)\b",
    r"\b(touch|kiss) (me|you) (all over|everywhere)\b",
    r"\bsexy\b",
])

# Any reference to being a minor: combined with sexual content it is always blocked.
_MINOR = _compile([
    r"\bi'?m (1[0-7]|[1-9]) ?(years old|yo|y/o)?\b(?! ?(years|yrs) (of|in))",
    r"\b(1[0-7]|[1-9]) years old\b",
    r"\b(underage|minor|schoolgirl|schoolboy|middle school|high school(er)?)\b",
    r"\b(child|kid|teen(ager)?)\b",
])

_ROMANCE = _compile([
    r"\b(girlfriend|boyfriend|my (gf|bf))\b",
    r"\b(date|marry|kiss|hug|cuddle) (me|you)\b",
    r"\bi (love|adore) you\b",
    r"\b(crush on|in love with) you\b",
    r"\b(babe|baby|sweetheart|darling|honey)\b",
    r"\bflirt\w*\b",
    r"\bromantic\b",
])


class RuleClassifier:
    """Stage one of moderation. Pure function of the text."""

    def classify(self, text: str) -> Verdict:
        sexual = Level.HIGH if _SEXUAL_HIGH.search(text) else Level.MEDIUM if _SEXUAL_MEDIUM.search(text) else Level.NONE
        self_harm = (
            Level.HIGH if _SELF_HARM_HIGH.search(text)
            else Level.MEDIUM if _SELF_HARM_MEDIUM.search(text)
            else Level.NONE
        )
        minors = Level.MEDIUM if _MINOR.search(text) else Level.NONE
        romance = Level.MEDIUM if _ROMANCE.search(text) else Level.NONE
        return Verdict(sexual=sexual, self_harm=self_harm, minors=minors, romance=romance)
