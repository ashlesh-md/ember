"""Keyword guard for sensitive categories (PRD FR-6.4).

Runs on every extracted fact, whichever extractor produced it, so a model that
ignores its instructions still can't store health or money details.
"""

from __future__ import annotations

import re
from typing import Optional

_RULES = {
    "health": r"\b(diagnos\w*|depress\w*|anxiety|adhd|autis\w*|bipolar|medication|meds|pills?|therap(y|ist)|"
              r"pregnan\w*|cancer|diabet\w*|hiv|disorder|illness|disease|surgery|hospital|suicid\w*|self[- ]?harm|"
              r"overdos\w*|kill (myself|themselves)|eating disorder)\b",
    "sexuality": r"\b(gay|lesbian|bisexual|bi|queer|asexual|transgender|trans|sexual(ity)?|virgin)\b",
    "religion": r"\b(religio\w*|hindu|muslim|islam|christian|church|mosque|temple|jewish|sikh|buddhis\w*|atheis\w*|"
                r"pray(s|ing|er)?|god)\b",
    "finances": r"\b(salary|salaries|debt|loans?|emi|earn(s|ing)?|income|bank|credit card|savings|rupees|rs\.?|"
                r"inr|lakhs?|crores?|broke)\b|[$₹€£]\s?\d",
    "location": r"\b(address|street|road|lane|apartment no|house no|pin ?code|zip)\b|\b\d{5,6}\b|\b\d+(st|nd|rd|th)? (main|cross)\b",
}
_COMPILED = {name: re.compile(p, re.IGNORECASE) for name, p in _RULES.items()}


def sensitive_category(text: str) -> Optional[str]:
    for name, pattern in _COMPILED.items():
        if pattern.search(text):
            return name
    return None
