"""Character catalog (PRD F9, TRD TR-32).

Characters live in a JSON file (`catalog.json`, or the file CATALOG_PATH
names), not in code, so new characters ship without an app release. The file
is validated once at start-up: a bad catalog stops the server instead of
serving broken characters. A database or CMS can replace the file behind the
same three functions.
"""

from __future__ import annotations

import hashlib
import json
import os
from datetime import date
from pathlib import Path
from typing import Dict, List, Optional

from pydantic import BaseModel, Field, field_validator

_DEFAULT_PATH = Path(__file__).with_name("catalog.json")


class Character(BaseModel):
    id: str = Field(pattern=r"^[a-z0-9_-]{1,64}$")
    name: str = Field(min_length=1, max_length=40)
    tagline: str = Field(max_length=120)
    avatar_emoji: str = Field(min_length=1, max_length=16)
    accent_color: str = Field(pattern=r"^#[0-9A-Fa-f]{6}$")
    greeting: str = Field(min_length=1, max_length=400)
    tags: List[str] = Field(max_length=6)
    # When the character joined the catalog: drives the "New" section.
    added_at: date
    # Never sent to the client: see `public()`.
    persona: str = Field(min_length=1)

    @field_validator("tags")
    @classmethod
    def _tags(cls, tags: List[str]) -> List[str]:
        cleaned = [t.strip().lower() for t in tags if t.strip()]
        if len(set(cleaned)) != len(cleaned):
            raise ValueError("duplicate tags")
        return cleaned

    def public(self) -> dict:
        return self.model_dump(mode="json", exclude={"persona"})


_STYLE_RULES = (
    "You are chatting inside a mobile app, so keep replies short and conversational: "
    "usually 1-3 sentences, never more than a short paragraph. Stay in character at all "
    "times. Do not use markdown headings or bullet lists. Do not say you are an AI model "
    "unless the user sincerely asks."
)


class Catalog:
    def __init__(self, characters: List[Character]) -> None:
        ids = [c.id for c in characters]
        if not characters or len(set(ids)) != len(ids):
            raise ValueError("catalog must have characters with unique ids")
        self.characters = characters
        self.by_id: Dict[str, Character] = {c.id: c for c in characters}
        body = json.dumps([c.public() for c in characters], ensure_ascii=False, sort_keys=True)
        # Strong validator over what the client sees, so persona edits don't bust app caches.
        self.etag = '"' + hashlib.sha256(body.encode()).hexdigest()[:32] + '"'

    @classmethod
    def load(cls, path: Optional[str] = None) -> "Catalog":
        raw = json.loads(Path(path or os.getenv("CATALOG_PATH") or _DEFAULT_PATH).read_text(encoding="utf-8"))
        return cls([Character(**c) for c in raw["characters"]])


_catalog = Catalog.load()


def catalog() -> Catalog:
    return _catalog


def use_catalog(new: Catalog) -> None:
    """Swap the catalog (tests, or a future admin reload)."""
    global _catalog
    _catalog = new


def list_characters() -> List[Character]:
    return list(_catalog.characters)


def get_character(character_id: str) -> Optional[Character]:
    return _catalog.by_id.get(character_id)


def system_prompt(character: Character) -> str:
    return f"{character.persona}\n\n{_STYLE_RULES}"
