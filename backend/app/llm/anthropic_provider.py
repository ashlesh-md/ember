"""Claude provider: streams text deltas from the Anthropic Messages API."""

from __future__ import annotations

import logging
from typing import AsyncIterator, List

import anthropic

from .base import ChatTurn, LLMError, StreamEnd, StreamEvent, TextDelta

log = logging.getLogger(__name__)


class AnthropicProvider:
    name = "anthropic"

    def __init__(self, model: str, max_tokens: int, client: anthropic.AsyncAnthropic | None = None) -> None:
        # Zero-arg client: picks up ANTHROPIC_API_KEY or an `ant auth login` profile.
        # The SDK already retries 429/5xx/connection errors (max_retries=2).
        # `client` is injectable so the error mapping can be tested without the network.
        self._client = client or anthropic.AsyncAnthropic()
        self._model = model
        self._max_tokens = max_tokens

    async def stream_reply(self, system: str, turns: List[ChatTurn]) -> AsyncIterator[StreamEvent]:
        messages = [{"role": t.role, "content": t.content} for t in turns]
        try:
            async with self._client.beta.messages.stream(
                model=self._model,
                max_tokens=self._max_tokens,
                system=system,
                messages=messages,
                # Chat replies are short and latency-sensitive: low effort keeps
                # time-to-first-token down without hurting persona quality.
                output_config={"effort": "low"},
                # If a safety classifier declines, retry server-side on a suitable model
                # instead of surfacing a hard refusal to the user.
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            ) as stream:
                async for text in stream.text_stream:
                    if text:
                        yield TextDelta(text)
                final = await stream.get_final_message()
        except anthropic.RateLimitError as e:
            raise LLMError("rate_limited", "The model is busy. Try again in a moment.", True) from e
        except anthropic.AuthenticationError as e:
            raise LLMError("auth", "Server is not configured with valid model credentials.", False) from e
        except anthropic.BadRequestError as e:
            log.warning("bad request to model: %s", e)
            raise LLMError("bad_request", "That message could not be processed.", False) from e
        except anthropic.APIStatusError as e:
            raise LLMError("upstream", "The model service had a problem.", e.status_code >= 500) from e
        except anthropic.APIConnectionError as e:
            raise LLMError("upstream_unreachable", "Could not reach the model service.", True) from e

        yield StreamEnd(
            stop_reason=final.stop_reason,
            input_tokens=final.usage.input_tokens,
            output_tokens=final.usage.output_tokens,
        )
