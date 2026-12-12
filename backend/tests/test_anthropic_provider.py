"""The Claude provider's contract with the chat session, tested with a fake SDK client.

What matters here is the mapping: every way the API can fail must become an
LLMError with the right `retryable` flag, because that decides whether the
user sees a Retry button.
"""

import asyncio
from contextlib import asynccontextmanager
from types import SimpleNamespace

import anthropic
import httpx
import pytest

from app.llm.anthropic_provider import AnthropicProvider
from app.llm.base import ChatTurn, LLMError, StreamEnd, TextDelta

REQUEST = httpx.Request("POST", "https://api.anthropic.com/v1/messages")


def status_error(cls, status):
    return cls("error", response=httpx.Response(status, request=REQUEST), body=None)


class FakeStream:
    def __init__(self, chunks, fail_after=None, stop_reason="end_turn"):
        self._chunks = chunks
        self._fail_after = fail_after
        self._stop_reason = stop_reason

    @property
    async def text_stream(self):
        for i, chunk in enumerate(self._chunks):
            if self._fail_after is not None and i == self._fail_after:
                raise status_error(anthropic.InternalServerError, 529)
            yield chunk

    async def get_final_message(self):
        usage = SimpleNamespace(input_tokens=12, output_tokens=len(self._chunks))
        return SimpleNamespace(stop_reason=self._stop_reason, usage=usage)


class FakeClient:
    def __init__(self, stream=None, error=None):
        self.calls = []
        self._stream = stream
        self._error = error
        self.beta = SimpleNamespace(messages=SimpleNamespace(stream=self._open))

    def _open(self, **kwargs):
        self.calls.append(kwargs)

        @asynccontextmanager
        async def ctx():
            if self._error:
                raise self._error
            yield self._stream

        return ctx()


def run(provider):
    async def collect():
        return [e async for e in provider.stream_reply("persona", [ChatTurn("user", "hi")])]

    return asyncio.run(collect())


def test_streams_text_then_one_end_event():
    client = FakeClient(FakeStream(["Hel", "", "lo"]))
    events = run(AnthropicProvider("claude-opus-5-5", 256, client=client))
    assert events == [TextDelta("Hel"), TextDelta("lo"), StreamEnd("end_turn", 12, 3)]  # empty chunks skipped
    call = client.calls[0]
    assert call["model"] == "claude-opus-5-5"
    assert call["max_tokens"] == 256
    assert call["system"] == "persona"
    assert call["messages"] == [{"role": "user", "content": "hi"}]


def test_refusal_stop_reason_is_passed_through():
    events = run(AnthropicProvider("m", 1, client=FakeClient(FakeStream([], stop_reason="refusal"))))
    assert events == [StreamEnd("refusal", 12, 0)]


@pytest.mark.parametrize("error, code, retryable", [
    (status_error(anthropic.RateLimitError, 429), "rate_limited", True),
    (status_error(anthropic.AuthenticationError, 401), "auth", False),
    (status_error(anthropic.BadRequestError, 400), "bad_request", False),
    (status_error(anthropic.InternalServerError, 500), "upstream", True),
    (status_error(anthropic.InternalServerError, 529), "upstream", True),  # overloaded
    (status_error(anthropic.PermissionDeniedError, 403), "upstream", False),
    (anthropic.APIConnectionError(request=REQUEST), "upstream_unreachable", True),
    (anthropic.APITimeoutError(request=REQUEST), "upstream_unreachable", True),
])
def test_api_failures_map_to_llm_errors(error, code, retryable):
    with pytest.raises(LLMError) as raised:
        run(AnthropicProvider("m", 1, client=FakeClient(error=error)))
    assert (raised.value.code, raised.value.retryable) == (code, retryable)


def test_failure_mid_stream_is_still_a_retryable_error():
    provider = AnthropicProvider("m", 1, client=FakeClient(FakeStream(["a", "b", "c"], fail_after=2)))

    async def collect():
        seen = []
        with pytest.raises(LLMError) as raised:
            async for event in provider.stream_reply("persona", [ChatTurn("user", "hi")]):
                seen.append(event)
        return seen, raised.value

    seen, error = asyncio.run(collect())
    assert seen == [TextDelta("a"), TextDelta("b")]
    assert error.retryable is True
