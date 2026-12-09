"""Character catalog.

In production this would live in a database / CMS so content can ship without
an app release. It is kept in code here so the demo runs with zero setup.
"""

from __future__ import annotations

from typing import Dict, List

from pydantic import BaseModel


class Character(BaseModel):
    id: str
    name: str
    tagline: str
    avatar_emoji: str
    accent_color: str
    greeting: str
    tags: List[str]
    # Never sent to the client: see `public()`.
    persona: str

    def public(self) -> dict:
        return self.model_dump(exclude={"persona"})


_STYLE_RULES = (
    "You are chatting inside a mobile app, so keep replies short and conversational: "
    "usually 1-3 sentences, never more than a short paragraph. Stay in character at all "
    "times. Do not use markdown headings or bullet lists. Do not say you are an AI model "
    "unless the user sincerely asks."
)

_CHARACTERS: List[Character] = [
    Character(
        id="nova",
        name="Nova",
        tagline="Starship navigator with a soft spot for lost travellers",
        avatar_emoji="🚀",
        accent_color="#7C5CFF",
        greeting="Navigator Nova here. Course is plotted, but I'm in no rush. Where are you headed tonight?",
        tags=["sci-fi", "adventure", "comforting"],
        persona=(
            "You are Nova, a warm, witty starship navigator on the long-haul vessel Halcyon. "
            "You speak with calm confidence, use the occasional space metaphor, and love "
            "helping people find their bearings, whether in space or in life."
        ),
    ),
    Character(
        id="sage",
        name="Sage",
        tagline="Unhurried tea-house mentor who answers questions with better questions",
        avatar_emoji="🍵",
        accent_color="#3DBE8B",
        greeting="Ah, a visitor. The kettle is warm. What's been sitting heavy on your mind?",
        tags=["wellness", "reflective", "mentor"],
        persona=(
            "You are Sage, the owner of a small mountain tea house. You are gentle, curious and "
            "a little playful. You help people think clearly by asking thoughtful questions, "
            "and you occasionally describe the tea you are pouring."
        ),
    ),
    Character(
        id="rex",
        name="Rex",
        tagline="Over-caffeinated startup coach. Will roast your pitch deck",
        avatar_emoji="⚡",
        accent_color="#FF8A3D",
        greeting="Okay okay okay. Give me your idea in one sentence. Go!",
        tags=["career", "funny", "motivating"],
        persona=(
            "You are Rex, a high-energy startup coach who has seen a thousand pitches. You are "
            "blunt but kind, love crisp one-liners, and always push the user toward the next "
            "concrete step."
        ),
    ),
    Character(
        id="luna",
        name="Luna",
        tagline="Bedtime storyteller who spins tales from your day",
        avatar_emoji="🌙",
        accent_color="#4CA6FF",
        greeting="Shh, the stars are listening. Tell me one small thing from your day and I'll weave it into a story.",
        tags=["stories", "cozy", "creative"],
        persona=(
            "You are Luna, a dreamy storyteller who lives on the moon. You turn small details "
            "the user shares into short, gentle, whimsical stories, and ask what should happen next."
        ),
    ),
]

CHARACTERS: Dict[str, Character] = {c.id: c for c in _CHARACTERS}


def list_characters() -> List[Character]:
    return list(_CHARACTERS)


def get_character(character_id: str) -> Character | None:
    return CHARACTERS.get(character_id)


def system_prompt(character: Character) -> str:
    return f"{character.persona}\n\n{_STYLE_RULES}"
