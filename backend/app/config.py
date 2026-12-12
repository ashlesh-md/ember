"""Runtime configuration, read once from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    return int(raw) if raw else default


def _env_float(name: str, default: float) -> float:
    raw = os.getenv(name)
    return float(raw) if raw else default


@dataclass(frozen=True)
class Settings:
    # "anthropic" streams from Claude; "mock" streams canned in-character replies
    # so the app can be demoed without an API key.
    llm_provider: str
    claude_model: str
    max_output_tokens: int

    # How many recent messages of a conversation are sent to the model.
    history_window: int
    max_message_chars: int

    # Token deltas are coalesced into frames at most this often (seconds).
    # Fewer, larger frames = fewer JS bridge crossings + re-renders on the phone.
    flush_interval_s: float

    # Per-connection token bucket: `rate_burst` messages, refilled at `rate_per_s`.
    rate_burst: int
    rate_per_s: float

    # Messages one device may send per UTC day, across all its connections.
    daily_message_cap: int

    # Where ratings and reports are appended (JSON lines) until there's a database.
    feedback_dir: str

    # Long-term memory (PRD F6): where it is kept, how long a chat must be quiet
    # before facts are extracted, and the small model that extracts them.
    memory_dir: str
    memory_idle_s: float
    memory_model: str


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    has_credentials = bool(os.getenv("ANTHROPIC_API_KEY") or os.getenv("ANTHROPIC_AUTH_TOKEN"))
    return Settings(
        llm_provider=os.getenv("LLM_PROVIDER", "anthropic" if has_credentials else "mock"),
        claude_model=os.getenv("CLAUDE_MODEL", "claude-opus-5-5"),
        max_output_tokens=_env_int("MAX_OUTPUT_TOKENS", 1024),
        history_window=_env_int("HISTORY_WINDOW", 30),
        max_message_chars=_env_int("MAX_MESSAGE_CHARS", 2000),
        flush_interval_s=_env_float("FLUSH_INTERVAL_S", 0.04),
        rate_burst=_env_int("RATE_BURST", 5),
        rate_per_s=_env_float("RATE_PER_S", 0.5),
        daily_message_cap=_env_int("DAILY_MESSAGE_CAP", 500),
        feedback_dir=os.getenv("FEEDBACK_DIR", "data"),
        memory_dir=os.getenv("MEMORY_DIR", "data/memory"),
        memory_idle_s=_env_float("MEMORY_IDLE_S", 600),
        memory_model=os.getenv("MEMORY_MODEL", "claude-haiku-5-5"),
    )
