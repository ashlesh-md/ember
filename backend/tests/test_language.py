"""Characters reply in the user's language (PRD FR-12.1, TRD TR-33)."""

import asyncio
import json
import re

from app.characters import get_character
from app.chat.language import HINDI_STEER, language_block
from app.llm import StreamEnd, TextDelta
from app.llm.mock_provider import MockProvider
from app.main import app
from app.safety import safety_block
from app.safety.policy import CRISIS_STEER

DEVANAGARI = re.compile(r"[ऀ-ॿ]")


class Scripted:
    name = "scripted"

    def __init__(self):
        self.systems = []

    async def stream_reply(self, system, turns):
        self.systems.append(system)
        yield TextDelta("ok")
        yield StreamEnd(stop_reason="end_turn", input_tokens=0, output_tokens=1)


def send(ws, rid, content, **extra):
    ws.send_text(json.dumps({"type": "chat.send", "request_id": rid, "character_id": "nova",
                             "messages": [{"role": "user", "content": content}], **extra}))


def until_terminal(ws):
    frames = []
    while True:
        frame = ws.receive_json()
        frames.append(frame)
        if frame["type"] in ("chat.completed", "chat.error"):
            return frames


def test_english_needs_no_instruction():
    assert language_block(None) == ""
    assert language_block("en") == ""
    assert language_block("hi") == HINDI_STEER


def test_hindi_is_asked_for_before_the_safety_rules(client):
    app.state.provider = provider = Scripted()
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, "r1", "hello", lang="hi", romance=False)
        until_terminal(ws)
    system = provider.systems[0]
    assert HINDI_STEER in system
    # Safety still comes last, so nothing before it can override it.
    assert system.index(HINDI_STEER) < system.index(safety_block(False).splitlines()[0])
    assert system.rstrip().endswith(safety_block(False).splitlines()[-1])


def test_english_and_older_clients_get_no_language_line(client):
    app.state.provider = provider = Scripted()
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, "r1", "hello")
        until_terminal(ws)
        send(ws, "r2", "hello", lang="en")
        until_terminal(ws)
    assert all("Language:" not in s for s in provider.systems)


def test_an_unknown_language_is_rejected(client):
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, "r1", "hello", lang="fr")
        frame = ws.receive_json()
    assert frame["type"] == "chat.error"


def test_the_demo_model_replies_in_hindi(client):
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, "r1", "namaste", lang="hi")
        frames = until_terminal(ws)
    text = "".join(f["text"] for f in frames if f["type"] == "chat.delta")
    assert DEVANAGARI.search(text)
    assert frames[-1]["type"] == "chat.completed"


def _reply(system, content="hi"):
    async def run():
        from app.llm.base import ChatTurn
        parts = []
        async for event in MockProvider(delay_s=0, seed=1).stream_reply(system, [ChatTurn(role="user", content=content)]):
            if isinstance(event, TextDelta):
                parts.append(event.text)
        return "".join(parts)
    return asyncio.run(run())


def test_the_demo_model_keeps_crisis_and_memory_replies_in_hindi():
    assert DEVANAGARI.search(_reply(f"persona\n\n{HINDI_STEER}\n\nFor this reply: {CRISIS_STEER}"))
    remembered = f"{HINDI_STEER}\n- (identity) Their name is Asha\n- (event) Their demo day is on Friday"
    hindi = _reply(remembered, "do you remember my name?")
    assert "Asha" in hindi and DEVANAGARI.search(hindi)
    assert "Asha" in _reply(remembered.replace(HINDI_STEER, ""), "do you remember my name?")


def test_the_prompt_quotes_the_greeting_the_user_saw(client):
    app.state.provider = provider = Scripted()
    nova = get_character("nova")
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, "r1", "hello", lang="hi")
        until_terminal(ws)
        send(ws, "r2", "hello")
        until_terminal(ws)
    hindi, english = provider.systems
    assert repr(nova.text("hi").greeting) in hindi and repr(nova.greeting) not in hindi
    assert repr(nova.greeting) in english
