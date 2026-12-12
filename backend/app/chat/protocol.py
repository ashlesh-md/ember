"""WebSocket wire protocol (JSON frames). Mirrored in mobile/src/features/chat/data/realtime/protocol.ts.

Client -> server
  chat.send    {request_id, character_id, messages: [{role, content}]}
  chat.cancel  {request_id}
  ping         {}

Server -> client
  chat.started    {request_id}
  chat.delta      {request_id, seq, text}          # seq starts at 0, strictly increasing
  chat.completed  {request_id, stop_reason, output_tokens}
  chat.error      {request_id?, code, message, retryable}
  pong            {}

The server is stateless with respect to conversations: the client sends the
recent history with every request. Any instance can serve any request, so the
WebSocket tier scales horizontally behind a plain load balancer.
"""

from __future__ import annotations

from typing import List, Union

from pydantic import BaseModel, Field, TypeAdapter
from typing_extensions import Annotated, Literal


# Hard limits on what a client may send. The server truncates to
# MAX_MESSAGE_CHARS anyway; these stop oversized payloads before any work.
MAX_FRAME_CHARS = 256 * 1024
MAX_CONTENT_CHARS = 8_000


class WireTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=MAX_CONTENT_CHARS)


class ChatSend(BaseModel):
    type: Literal["chat.send"]
    request_id: str = Field(min_length=1, max_length=64)
    character_id: str = Field(min_length=1, max_length=64)
    messages: List[WireTurn] = Field(min_length=1, max_length=200)


class ChatCancel(BaseModel):
    type: Literal["chat.cancel"]
    request_id: str = Field(min_length=1, max_length=64)


class Ping(BaseModel):
    type: Literal["ping"]


ClientFrame = Annotated[Union[ChatSend, ChatCancel, Ping], Field(discriminator="type")]
client_frame_adapter: TypeAdapter[ClientFrame] = TypeAdapter(ClientFrame)


def started(request_id: str) -> dict:
    return {"type": "chat.started", "request_id": request_id}


def delta(request_id: str, seq: int, text: str) -> dict:
    return {"type": "chat.delta", "request_id": request_id, "seq": seq, "text": text}


def completed(request_id: str, stop_reason: str | None, output_tokens: int) -> dict:
    return {
        "type": "chat.completed",
        "request_id": request_id,
        "stop_reason": stop_reason,
        "output_tokens": output_tokens,
    }


def error(code: str, message: str, retryable: bool, request_id: str | None = None) -> dict:
    frame = {"type": "chat.error", "code": code, "message": message, "retryable": retryable}
    if request_id is not None:
        frame["request_id"] = request_id
    return frame


PONG = {"type": "pong"}
