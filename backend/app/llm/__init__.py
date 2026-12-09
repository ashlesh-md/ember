from __future__ import annotations

from ..config import Settings
from .base import ChatTurn, LLMError, LLMProvider, StreamEnd, StreamEvent, TextDelta


def create_provider(settings: Settings) -> LLMProvider:
    """Factory: choose the provider from config."""
    if settings.llm_provider == "anthropic":
        from .anthropic_provider import AnthropicProvider

        return AnthropicProvider(settings.claude_model, settings.max_output_tokens)
    if settings.llm_provider == "mock":
        from .mock_provider import MockProvider

        return MockProvider()
    raise ValueError(f"Unknown LLM_PROVIDER: {settings.llm_provider!r}")


__all__ = [
    "ChatTurn",
    "LLMError",
    "LLMProvider",
    "StreamEnd",
    "StreamEvent",
    "TextDelta",
    "create_provider",
]
