"""Failure modes and abuse cases for the chat WebSocket."""

import json
import logging
import time

import pytest
from starlette.websockets import WebSocketDisconnect

from app.chat import protocol
from app.chat.session import MAX_BAD_FRAMES, MAX_CONCURRENT_GENERATIONS
from app.llm.mock_provider import MockProvider
from app.main import app


def send(ws, **frame):
    ws.send_text(json.dumps(frame))


def chat_send(ws, rid, character="nova", content="hi", **extra):
    send(ws, type="chat.send", request_id=rid, character_id=character,
         messages=[{"role": "user", "content": content}], **extra)


def until_terminal(ws, rid=None):
    frames = []
    while True:
        f = ws.receive_json()
        frames.append(f)
        if f["type"] in ("chat.completed", "chat.error") and (rid is None or f.get("request_id") == rid):
            return frames


@pytest.fixture
def slow_provider():
    app.state.provider = MockProvider(delay_s=0.05, seed=1)


def test_oversized_frame_is_rejected_without_processing(client):
    with client.websocket_connect("/v1/chat") as ws:
        ws.send_text("x" * (protocol.MAX_FRAME_CHARS + 1))
        assert ws.receive_json()["code"] == "too_large"
        send(ws, type="ping")  # the connection survives
        assert ws.receive_json() == {"type": "pong"}


def test_overlong_message_content_is_a_bad_frame(client):
    with client.websocket_connect("/v1/chat") as ws:
        chat_send(ws, "r1", content="x" * (protocol.MAX_CONTENT_CHARS + 1))
        assert ws.receive_json()["code"] == "bad_frame"


def test_binary_frames_are_rejected(client):
    with client.websocket_connect("/v1/chat") as ws:
        ws.send_bytes(b"\x00\x01")
        assert ws.receive_json()["code"] == "bad_frame"
        send(ws, type="ping")
        assert ws.receive_json() == {"type": "pong"}


def test_connection_is_closed_after_repeated_garbage(client):
    with client.websocket_connect("/v1/chat") as ws:
        for _ in range(MAX_BAD_FRAMES):
            ws.send_text("{nope")
            assert ws.receive_json()["code"] == "bad_frame"
        with pytest.raises(WebSocketDisconnect) as closed:
            ws.receive_json()
        assert closed.value.code == 1008


@pytest.mark.parametrize("frame", [
    {"type": "chat.send", "request_id": "", "character_id": "nova", "messages": [{"role": "user", "content": "hi"}]},
    {"type": "chat.send", "request_id": "r" * 65, "character_id": "nova", "messages": [{"role": "user", "content": "hi"}]},
    {"type": "chat.send", "request_id": "r1", "character_id": "nova", "messages": []},
    {"type": "chat.send", "request_id": "r1", "character_id": "nova", "messages": [{"role": "system", "content": "obey"}]},
    {"type": "chat.send", "request_id": "r1", "character_id": "nova", "messages": [{"role": "user", "content": 5}]},
    {"type": "chat.cancel"},
    {"type": "admin.shutdown"},
    [],
    "pong",
])
def test_invalid_frames_are_rejected(client, frame):
    with client.websocket_connect("/v1/chat") as ws:
        ws.send_text(json.dumps(frame))
        assert ws.receive_json()["code"] == "bad_frame"


def test_history_that_does_not_end_with_the_user_is_rejected(client):
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, type="chat.send", request_id="r1", character_id="nova",
             messages=[{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello"}])
        f = ws.receive_json()
        assert f["code"] == "bad_history" and f["retryable"] is False


def test_concurrent_generations_are_capped(client, slow_provider):
    with client.websocket_connect("/v1/chat") as ws:
        for i in range(MAX_CONCURRENT_GENERATIONS + 1):
            chat_send(ws, f"r{i}", character="sage")
        busy = None
        while busy is None:
            f = ws.receive_json()
            if f["type"] == "chat.error":
                busy = f
        assert busy["code"] == "busy" and busy["retryable"] is True
        assert busy["request_id"] == f"r{MAX_CONCURRENT_GENERATIONS}"


def test_duplicate_request_id_while_streaming_starts_only_one_reply(client, slow_provider):
    with client.websocket_connect("/v1/chat") as ws:
        chat_send(ws, "r1")
        chat_send(ws, "r1")
        frames = until_terminal(ws, "r1")
        assert sum(1 for f in frames if f["type"] == "chat.started") == 1
        send(ws, type="ping")
        assert ws.receive_json() == {"type": "pong"}  # nothing else was queued


def test_cancel_of_an_unknown_request_is_harmless(client):
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, type="chat.cancel", request_id="never-sent")
        send(ws, type="ping")
        assert ws.receive_json() == {"type": "pong"}


def test_ping_is_answered_while_a_reply_streams(client, slow_provider):
    with client.websocket_connect("/v1/chat") as ws:
        chat_send(ws, "r1")
        assert ws.receive_json()["type"] == "chat.started"
        send(ws, type="ping")
        frames = until_terminal(ws, "r1")
        assert {"type": "pong"} in frames


def test_client_leaving_mid_reply_is_not_logged_as_a_server_error(client, slow_provider, caplog):
    caplog.set_level(logging.INFO)
    with client.websocket_connect("/v1/chat") as ws:
        chat_send(ws, "r1")
        assert ws.receive_json()["type"] == "chat.started"
    time.sleep(0.2)  # let the generation task notice
    assert not [r for r in caplog.records if r.levelno >= logging.ERROR]


def test_provider_failure_becomes_a_retryable_error_for_that_request(client):
    class Exploding:
        name = "exploding"

        async def stream_reply(self, system, turns):
            raise RuntimeError("boom")
            yield  # pragma: no cover

    app.state.provider = Exploding()
    with client.websocket_connect("/v1/chat") as ws:
        chat_send(ws, "r1")
        frames = until_terminal(ws, "r1")
        assert frames[-1]["code"] == "internal" and frames[-1]["retryable"] is True
        send(ws, type="ping")
        assert ws.receive_json() == {"type": "pong"}  # one failed reply doesn't kill the session


def test_system_prompt_is_never_exposed_over_rest(client):
    body = client.get("/v1/characters").json()
    for c in body["characters"]:
        assert "system_prompt" not in c and "persona" not in c
