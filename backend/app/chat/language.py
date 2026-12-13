"""Which language the character replies in (PRD FR-12.1, TRD TR-33).

The app sends the user's chosen language with every request. English needs no
instruction; any other language gets one line in the system prompt, placed before
the safety block so the safety rules still come last.
"""

from __future__ import annotations

from typing import Literal, Optional

Language = Literal["en", "hi"]

HINDI_STEER = (
    "Language: the user chats in Hindi. Always reply in natural, everyday Hindi written in "
    "Devanagari script, even if they write in English or Hinglish. Keep names as they are, "
    "and keep your own personality and speaking style."
)

_STEERS = {"hi": HINDI_STEER}


def language_block(language: Optional[Language]) -> str:
    """The instruction for this language, or "" when none is needed."""
    return _STEERS.get(language or "en", "")
