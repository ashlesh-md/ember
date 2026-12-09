import json


def send(ws, **frame):
    ws.send_text(json.dumps(frame))


def collect_until_terminal(ws):
    frames = []
    while True:
        f = ws.receive_json()
        frames.append(f)
        if f["type"] in ("chat.completed", "chat.error"):
            return frames


def test_streams_reply_in_order(client):
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, type="chat.send", request_id="r1", character_id="nova",
             messages=[{"role": "assistant", "content": "hello"}, {"role": "user", "content": "hi Nova"}])
        frames = collect_until_terminal(ws)

    assert frames[0] == {"type": "chat.started", "request_id": "r1"}
    deltas = [f for f in frames if f["type"] == "chat.delta"]
    assert deltas, "expected at least one delta"
    assert [d["seq"] for d in deltas] == list(range(len(deltas)))
    text = "".join(d["text"] for d in deltas)
    assert text.startswith('"hi Nova", hmm.')
    assert frames[-1]["type"] == "chat.completed"
    assert frames[-1]["stop_reason"] == "end_turn"


def test_ping_pong(client):
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, type="ping")
        assert ws.receive_json() == {"type": "pong"}


def test_malformed_frame(client):
    with client.websocket_connect("/v1/chat") as ws:
        ws.send_text("not json")
        f = ws.receive_json()
        assert f["type"] == "chat.error" and f["code"] == "bad_frame"


def test_unknown_character(client):
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, type="chat.send", request_id="r1", character_id="ghost",
             messages=[{"role": "user", "content": "hi"}])
        f = ws.receive_json()
        assert f["code"] == "unknown_character" and f["request_id"] == "r1"


def test_rate_limit(client):
    with client.websocket_connect("/v1/chat") as ws:
        codes = []
        for i in range(8):
            send(ws, type="chat.send", request_id=f"r{i}", character_id="sage",
                 messages=[{"role": "user", "content": "hi"}])
            codes.append(collect_until_terminal(ws)[-1].get("code"))
        assert "rate_limited" in codes


def test_cancel_mid_stream(client):
    from app.llm.mock_provider import MockProvider
    from app.main import app

    app.state.provider = MockProvider(delay_s=0.05, seed=1)
    with client.websocket_connect("/v1/chat") as ws:
        send(ws, type="chat.send", request_id="r1", character_id="rex",
             messages=[{"role": "user", "content": "pitch"}])
        assert ws.receive_json()["type"] == "chat.started"
        assert ws.receive_json()["type"] == "chat.delta"
        send(ws, type="chat.cancel", request_id="r1")
        frames = collect_until_terminal(ws)
        assert frames[-1] == {"type": "chat.completed", "request_id": "r1",
                              "stop_reason": "cancelled", "output_tokens": 0}
