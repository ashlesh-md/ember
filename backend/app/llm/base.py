"""LLM provider abstraction (Strategy pattern).

The chat session only depends on this interface, so swapping Claude for a mock,
a different model, or a self-hosted model is a one-line change in the factory.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import AsyncIterator, List, Optional, Protocol, Union

from typing_extensions import Literal


@dataclass(frozen=True)
class ChatTurn:
    role: Literal["user", "assistant"]
    content: str


@dataclass(frozen=True)
class TextDelta:
    text: str


@dataclass(frozen=True)
class StreamEnd:
    # "end_turn" | "max_tokens" | "refusal" | ...
    stop_reason: Optional[str]
    input_tokens: int = 0
    output_tokens: int = 0


StreamEvent = Union[TextDelta, StreamEnd]


class LLMError(Exception):
    def __init__(self, code: str, message: str, retryable: bool) -> None:
        super().__init__(message)
        self.code = code
        self.retryable = retryable


class LLMProvider(Protocol):
    name: str

    def stream_reply(self, system: str, turns: List[ChatTurn]) -> AsyncIterator[StreamEvent]:
        """Yield TextDelta events, then exactly one StreamEnd. Raise LLMError on failure."""
        ...
