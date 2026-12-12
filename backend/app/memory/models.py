"""Memory records and the rules for what one may contain."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Optional

from pydantic import BaseModel, Field
from typing_extensions import Literal

# Ordinary things a friend would remember.
CATEGORIES = ("identity", "preference", "event", "relationship", "other")
# Never stored unless the user adds them by hand (PRD FR-6.4).
SENSITIVE_CATEGORIES = ("health", "sexuality", "religion", "finances", "location")

Category = Literal["identity", "preference", "event", "relationship", "other",
                   "health", "sexuality", "religion", "finances", "location"]

MAX_MEMORY_CHARS = 200
MAX_PER_CHARACTER = 200
DEFAULT_IMPORTANCE = 3

_SPACES = re.compile(r"\s+")


def clean_text(text: str) -> str:
    """One line, no prompt delimiters, bounded length."""
    text = _SPACES.sub(" ", text.replace("<", "").replace(">", "")).strip()
    return text[:MAX_MEMORY_CHARS]


class Memory(BaseModel):
    id: str
    character_id: str
    category: Category
    text: str = Field(min_length=1, max_length=MAX_MEMORY_CHARS)
    importance: int = Field(ge=1, le=5)
    # "auto": extracted from chat; "user": typed or edited on the memory screen.
    source: Literal["auto", "user"]
    created_at: float
    updated_at: float


@dataclass(frozen=True)
class Candidate:
    """A fact an extractor proposes. The store decides whether to keep it."""

    category: str
    text: str
    importance: int = DEFAULT_IMPORTANCE
    # Id of an existing memory this one replaces (e.g. a new name).
    supersedes: Optional[str] = None
