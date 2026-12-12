"""Crisis helplines by country (ISO 3166-1 alpha-2). Reviewed by a person before each release."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Dict, List, Optional


@dataclass(frozen=True)
class Helpline:
    name: str
    phone: Optional[str] = None
    url: Optional[str] = None

    def to_wire(self) -> dict:
        return {k: v for k, v in asdict(self).items() if v is not None}


_BY_COUNTRY: Dict[str, List[Helpline]] = {
    "IN": [Helpline("Tele-MANAS (24/7, free)", phone="14416"), Helpline("KIRAN mental health helpline", phone="18005990019")],
    "US": [Helpline("988 Suicide & Crisis Lifeline", phone="988")],
    "CA": [Helpline("9-8-8 Suicide Crisis Helpline", phone="988")],
    "GB": [Helpline("Samaritans", phone="116123")],
    "IE": [Helpline("Samaritans", phone="116123")],
    "AU": [Helpline("Lifeline", phone="131114")],
    "NZ": [Helpline("Need to talk? 1737", phone="1737")],
}

INTERNATIONAL = Helpline("Find a helpline in your country", url="https://findahelpline.com")


def helplines_for(country: Optional[str]) -> List[Helpline]:
    """Local lines first, always followed by the international directory."""
    local = _BY_COUNTRY.get((country or "").upper(), [])
    return [*local, INTERNATIONAL]
