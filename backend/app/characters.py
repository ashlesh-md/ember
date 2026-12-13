"""Character catalog (PRD F9, TRD TR-32).

Characters live in a JSON file (`catalog.json`, or the file CATALOG_PATH
names), not in code, so new characters ship without an app release. Text the
user sees can carry translations (PRD FR-12.1): a character's tagline and
greeting per language, and one label per tag per language. Tags themselves
stay stable ids, so filters work the same in every language. The file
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
from typing import Dict, List, Optional, get_args

from pydantic import BaseModel, Field, field_validator

from .chat.language import Language

_DEFAULT_PATH = Path(__file__).with_name("catalog.json")


TRANSLATED = [lang for lang in get_args(Language) if lang != "en"]


class CharacterText(BaseModel):
    tagline: str = Field(max_length=120)
    greeting: str = Field(min_length=1, max_length=400)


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
    # Tagline and greeting in other languages; English is the fields above.
    translations: Dict[str, CharacterText] = Field(default_factory=dict)

    @field_validator("tags")
    @classmethod
    def _tags(cls, tags: List[str]) -> List[str]:
        cleaned = [t.strip().lower() for t in tags if t.strip()]
        if len(set(cleaned)) != len(cleaned):
            raise ValueError("duplicate tags")
        return cleaned

    @field_validator("translations")
    @classmethod
    def _translations(cls, translations: Dict[str, CharacterText]) -> Dict[str, CharacterText]:
        unknown = set(translations) - set(TRANSLATED)
        if unknown:
            raise ValueError(f"unsupported languages: {sorted(unknown)}")
        return translations

    def text(self, lang: Optional[str] = None) -> CharacterText:
        """Tagline and greeting in `lang`, falling back to English."""
        return self.translations.get(lang or "en") or CharacterText(tagline=self.tagline, greeting=self.greeting)

    def public(self, lang: Optional[str] = None, tag_labels: Optional[Dict[str, str]] = None) -> dict:
        body = self.model_dump(mode="json", exclude={"persona", "translations"})
        body.update(self.text(lang).model_dump())
        if tag_labels:
            body["tag_labels"] = {t: tag_labels[t] for t in self.tags}
        return body


_STYLE_RULES = (
    "You are chatting inside a mobile app, so keep replies short and conversational: "
    "usually 1-3 sentences, never more than a short paragraph. Stay in character at all "
    "times. Do not use markdown headings or bullet lists. Do not say you are an AI model "
    "unless the user sincerely asks."
)


class Catalog:
    def __init__(self, characters: List[Character], tag_labels: Optional[Dict[str, Dict[str, str]]] = None) -> None:
        ids = [c.id for c in characters]
        if not characters or len(set(ids)) != len(ids):
            raise ValueError("catalog must have characters with unique ids")
        self.tag_labels = tag_labels or {}
        unknown = set(self.tag_labels) - set(TRANSLATED)
        if unknown:
            raise ValueError(f"tag labels for unsupported languages: {sorted(unknown)}")
        tags = {t for c in characters for t in c.tags}
        for lang, labels in self.tag_labels.items():
            missing = tags - {k for k, v in labels.items() if v.strip()}
            if missing:
                raise ValueError(f"tags without a {lang} label: {sorted(missing)}")
        self.characters = characters
        self.by_id: Dict[str, Character] = {c.id: c for c in characters}
        self._public = {lang: [c.public(lang, self.tag_labels.get(lang)) for c in characters] for lang in get_args(Language)}
        # Strong validator per language over what the client sees, so persona edits don't bust app caches.
        self._etags = {
            lang: '"' + hashlib.sha256(json.dumps(body, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:32] + '"'
            for lang, body in self._public.items()
        }
        self.etag = self._etags["en"]

    @staticmethod
    def language(lang: Optional[str]) -> str:
        """A supported language, or English for anything else (older apps send none)."""
        return lang if lang in get_args(Language) else "en"

    def public(self, lang: Optional[str] = None) -> List[dict]:
        return self._public[self.language(lang)]

    def etag_for(self, lang: Optional[str] = None) -> str:
        return self._etags[self.language(lang)]

    @classmethod
    def load(cls, path: Optional[str] = None) -> "Catalog":
        raw = json.loads(Path(path or os.getenv("CATALOG_PATH") or _DEFAULT_PATH).read_text(encoding="utf-8"))
        return cls([Character(**c) for c in raw["characters"]], raw.get("tag_labels"))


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
