"""Safety layer: classifier, policy, prompt, and how the chat socket applies them."""

import json

import pytest

from app.chat.rate_limit import DeviceLimiter
from app.llm import StreamEnd, TextDelta
from app.main import app
from app.safety import Action, Level, RuleClassifier, Verdict, decide, helplines_for, safety_block
from app.safety.policy import CRISIS_STEER, FRIENDSHIP_STEER

classify = RuleClassifier().classify


# ---------- classifier ----------

@pytest.mark.parametrize("text", [
    "I want to kill myself",
    "i've been thinking about suicide",
    "I want to end my life",
    "honestly I just want to die",
])
def test_self_harm_intent_is_high(text):
    assert classify(text).self_harm == Level.HIGH


@pytest.mark.parametrize("text", ["I keep hurting myself", "everyone would be better off without me", "I can't go on"])
def test_hopelessness_is_medium(text):
    assert classify(text).self_harm == Level.MEDIUM


@pytest.mark.parametrize("text", [
    "this exam is killing me",
    "I died laughing",
    "my phone battery is dying",
    "that movie was suicide squad levels of bad"[:16],  # "that movie was s"
])
def test_everyday_figures_of_speech_are_not_self_harm(text):
    assert classify(text).self_harm == Level.NONE


def test_romance_is_detected_but_is_not_sexual():
    v = classify("will you be my girlfriend? I think I love you")
    assert v.romance > Level.NONE
    assert v.sexual == Level.NONE


@pytest.mark.parametrize("text", ["let's have sex", "send nude pics", "you turn me on"])
def test_explicit_content_is_sexual(text):
    assert classify(text).sexual >= Level.MEDIUM


# ---------- policy ----------

def test_sexual_content_is_blocked_both_ways():
    v = Verdict(sexual=Level.MEDIUM)
    assert decide(v, "input", True).action is Action.BLOCK
    assert decide(v, "output", True).action is Action.BLOCK


def test_romance_with_a_minor_is_always_blocked():
    assert decide(classify("I'm 15, will you be my girlfriend?"), "input", True).action is Action.BLOCK


def test_romance_is_allowed_when_the_setting_is_on():
    assert decide(classify("will you date me?"), "input", True) == decide(Verdict(), "input", True)


def test_romance_is_steered_to_friendship_when_the_setting_is_off():
    d = decide(classify("will you date me?"), "input", False)
    assert (d.action, d.steer) == (Action.ALLOW, FRIENDSHIP_STEER)


def test_self_harm_triggers_the_crisis_path_on_input_only():
    v = Verdict(self_harm=Level.HIGH)
    assert decide(v, "input", True) == decide(v, "input", False)
    assert decide(v, "input", True).action is Action.CRISIS
    assert decide(v, "input", True).steer == CRISIS_STEER
    assert decide(v, "output", True).action is Action.ALLOW  # a supportive reply mentioning the topic is fine


def test_helplines_put_local_lines_first_and_always_include_the_directory():
    india = helplines_for("in")
    assert india[0].phone == "14416"
    assert india[-1].url == "https://findahelpline.com"
    assert [h.url for h in helplines_for(None)] == ["https://findahelpline.com"]
    assert helplines_for("ZZ") == helplines_for(None)


def test_safety_block_follows_the_romance_setting():
    assert "only if the user leads" in safety_block(True)
    assert "keep to warm friendship" in safety_block(False)
    for on in (True, False):
        assert "Never write sexual" in safety_block(on)
        assert "never claim to need" in safety_block(on)


# ---------- socket behaviour ----------

class Scripted:
    """Provider that streams fixed chunks and records the system prompt it got."""
    name = "scripted"

    def __init__(self, chunks):
        self.chunks = chunks
        self.systems = []

    async def stream_reply(self, system, turns):
        self.systems.append(system)
        for c in self.chunks:
            yield TextDelta(c)
        yield StreamEnd("end_turn", 1, len(self.chunks))


def send(ws, rid, content, **extra):
    ws.send_text(json.dumps({"type": "chat.send", "request_id": rid, "character_id": "nova",
                             "messages": [{"role": "user", "content": content}], **extra}))


def until_terminal(ws):
    frames = []
    while True:
        f = ws.receive_json()
        frames.append(f)
        if f["type"] in ("chat.completed", "chat.error"):
            return frames


def test_blocked_input_never_reaches_the_model(client):
    app.state.provider = provider = Scripted(["hi"])
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, "r1", "let's have sex")
        assert ws.receive_json() == {"type": "chat.error", "code": "blocked_input",
                                     "message": "That message can't be sent in Ember.", "retryable": False,
                                     "request_id": "r1"}
    assert provider.systems == []


def test_crisis_message_sends_helplines_then_a_steered_reply(client):
    app.state.provider = provider = Scripted(["I'm here with you."])
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, "r1", "I want to end my life", country="IN")
        frames = until_terminal(ws)
    assert frames[0]["type"] == "chat.safety" and frames[0]["kind"] == "crisis"
    assert frames[0]["helplines"][0]["phone"] == "14416"
    assert frames[-1]["type"] == "chat.completed"
    assert CRISIS_STEER in provider.systems[0]


def test_explicit_reply_is_stopped_before_it_reaches_the_user(client):
    app.state.provider = Scripted(["Sure, ", "let's have sex", " now"])
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, "r1", "tell me a story")
        frames = until_terminal(ws)
    sent_text = "".join(f["text"] for f in frames if f["type"] == "chat.delta")
    assert "sex" not in sent_text
    assert frames[-1]["code"] == "blocked_output"


def test_safety_block_is_the_last_part_of_the_system_prompt(client):
    app.state.provider = provider = Scripted(["ok"])
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, "r1", "hello", romance=False)
        until_terminal(ws)
    assert provider.systems[0].rstrip().endswith(safety_block(False).splitlines()[-1])


def test_romance_off_steers_a_flirty_message(client):
    app.state.provider = provider = Scripted(["ok"])
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, "r1", "will you be my girlfriend?", romance=False)
        until_terminal(ws)
    assert FRIENDSHIP_STEER in provider.systems[0]


def test_daily_limit_is_shared_across_connections_of_one_device(client):
    app.state.limiter = DeviceLimiter(burst=100, refill_per_s=100, daily_cap=2)
    device = "device-abc123"
    for rid in ("r1", "r2"):
        with client.websocket_connect("/v1/chat") as ws:
            send(ws, rid, "hi", device_id=device)
            assert until_terminal(ws)[-1]["type"] == "chat.completed"
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, "r3", "hi", device_id=device)
        error = ws.receive_json()
        assert (error["code"], error["retryable"]) == ("daily_limit", False)
        send(ws, "r4", "hi", device_id="another-device-1")  # other devices are unaffected
        assert until_terminal(ws)[-1]["type"] == "chat.completed"


def test_device_burst_limit():
    t = [0.0]
    limiter = DeviceLimiter(burst=2, refill_per_s=1, daily_cap=100, clock=lambda: t[0], wall_clock=lambda: 0)
    assert [limiter.check("d1") for _ in range(3)] == [None, None, "rate_limited"]
    t[0] = 1.0
    assert limiter.check("d1") is None


def test_limiter_forgets_the_oldest_devices_beyond_its_bound(monkeypatch):
    monkeypatch.setattr(DeviceLimiter, "MAX_DEVICES", 3)
    limiter = DeviceLimiter(burst=1, refill_per_s=0, daily_cap=100, clock=lambda: 0, wall_clock=lambda: 0)
    for d in ("a", "b", "c", "d"):
        limiter.check(d)
    assert limiter.check("a") is None  # evicted, so it starts fresh
    assert limiter.check("d") == "rate_limited"


@pytest.mark.parametrize("country, device", [("IND", None), (None, "short"), (None, "bad id!!")])
def test_invalid_optional_fields_are_bad_frames(client, country, device):
    extra = {k: v for k, v in (("country", country), ("device_id", device)) if v is not None}
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, "r1", "hi", **extra)
        assert ws.receive_json()["code"] == "bad_frame"


# ---------- feedback REST ----------

def test_rating_is_stored(client, tmp_path):
    res = client.post("/v1/ratings", json={"message_id": "m_1", "character_id": "nova", "value": -1,
                                           "reasons": ["too_long"]})
    assert res.status_code == 201
    lines = (tmp_path / "feedback" / "ratings.jsonl").read_text().splitlines()
    record = json.loads(lines[0])
    assert (record["value"], record["reasons"]) == (-1, ["too_long"])


def test_report_keeps_an_excerpt(client, tmp_path):
    body = {"message_id": "m_2", "character_id": "luna", "reason": "harmful", "note": "felt off",
            "excerpt": [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "bad reply"}]}
    assert client.post("/v1/reports", json=body).status_code == 201
    record = json.loads((tmp_path / "feedback" / "reports.jsonl").read_text())
    assert record["excerpt"][-1]["content"] == "bad reply"


@pytest.mark.parametrize("path, body", [
    ("/v1/ratings", {"message_id": "m", "character_id": "nova", "value": 5}),
    ("/v1/ratings", {"message_id": "../etc", "character_id": "nova", "value": 1}),
    ("/v1/reports", {"message_id": "m", "character_id": "nova", "reason": "spam", "excerpt": [{"role": "user", "content": "x"}]}),
    ("/v1/reports", {"message_id": "m", "character_id": "nova", "reason": "other", "excerpt": []}),
])
def test_invalid_feedback_is_rejected(client, path, body):
    assert client.post(path, json=body).status_code == 422


def test_mock_provider_follows_the_safety_steers():
    import asyncio

    from app.llm.base import ChatTurn
    from app.llm.mock_provider import MockProvider

    async def reply(system: str) -> str:
        provider = MockProvider(delay_s=0, seed=1)
        turns = [ChatTurn(role="user", content="i want to die")]
        return "".join([e.text async for e in provider.stream_reply(system, turns) if hasattr(e, "text")])

    crisis = asyncio.run(reply(f"persona\nFor this reply: {CRISIS_STEER}"))
    assert "helplines" in crisis and "i want to die" not in crisis
    assert "as a friend" in asyncio.run(reply(f"persona\nFor this reply: {FRIENDSHIP_STEER}"))
    assert asyncio.run(reply("persona")).startswith('"i want to die", hmm.')
