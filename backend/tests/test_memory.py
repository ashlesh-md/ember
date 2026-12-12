"""Long-term memory (PRD F6): extraction, storage rules, retrieval, continuity, API."""

import asyncio
import json
from types import SimpleNamespace

import pytest

from app.llm.mock_provider import MockProvider, _memory_reply
from app.main import app
from app.memory import Candidate, ClaudeExtractor, MemoryService, MemoryStore, RuleExtractor
from app.memory.models import MAX_PER_CHARACTER, clean_text
from app.memory.retrieval import MAX_BLOCK_CHARS, continuity_line, memory_block, select
from app.memory.sensitive import sensitive_category

DEVICE = "device-abc-123"
OTHER = "device-xyz-789"
HEADERS = {"X-Device-Id": DEVICE}


class Clock:
    def __init__(self, t=1_000_000.0):
        self.t = t

    def __call__(self):
        return self.t


def extract(*texts, existing=()):
    return asyncio.run(RuleExtractor().extract(list(texts), list(existing))).candidates


def texts(candidates):
    return [c.text for c in candidates]


# --- Rule extractor ---------------------------------------------------------


def test_extracts_common_facts_in_third_person():
    found = texts(extract(
        "Hi! My name is ashlesh. My exam is on Friday. I really love filter coffee and my dog is called bruno.",
        "I work as a mobile developer. I study design at night. I'm moving to Pune. I live in Bangalore.",
        "My favourite colour is blue",
    ))
    assert "Their name is Ashlesh" in found
    assert "Their exam is on Friday" in found
    assert "They love filter coffee" in found
    assert "Their dog is called Bruno" in found
    assert "They work as a mobile developer" in found
    assert "They study design at night" in found
    assert "They are moving to Pune" in found
    assert "They live in Bangalore" in found
    assert "Their favourite colour is blue" in found


def test_ignores_small_talk_and_vague_likes():
    assert extract("I love you", "I like that", "lol ok", "", "my day is fine") == []


def test_a_new_name_supersedes_the_old_one():
    store = MemoryStore("/nonexistent")
    old = store._new("nova", "identity", "Their name is Ash", 5, "auto")
    (c,) = extract("call me Ashu", existing=[old])
    assert c.text == "Their name is Ashu" and c.supersedes == old.id


def test_the_last_statement_wins_within_one_batch():
    assert texts(extract("my name is Ash", "actually call me Ashu")) == ["Their name is Ashu"]


# --- Sensitive categories ---------------------------------------------------


@pytest.mark.parametrize("text, category", [
    ("They were diagnosed with anxiety", "health"),
    ("Their salary is 40 lakhs", "finances"),
    ("They pray every morning", "religion"),
    ("They are bisexual", "sexuality"),
    ("They live at 42 MG Road", "location"),
    ("Their pin code is 560001", "location"),
])
def test_sensitive_categories_are_detected(text, category):
    assert sensitive_category(text) == category


def test_ordinary_facts_are_not_sensitive():
    assert sensitive_category("They love filter coffee") is None
    assert sensitive_category("They are moving to a new flat in Pune") is None


def test_clean_text_strips_delimiters_and_bounds_length():
    assert clean_text("  <b>hi</b>\n  there ") == "bhi/b there"
    assert len(clean_text("x" * 500)) == 200


# --- Store ------------------------------------------------------------------


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def store(tmp_path, clock):
    return MemoryStore(str(tmp_path), clock=clock)


def test_apply_drops_sensitive_and_duplicate_facts(store):
    added = store.apply(DEVICE, "nova", [
        Candidate("event", "Their exam is on Friday", 4),
        Candidate("event", "their exam is on friday!", 4),  # same fact
        Candidate("preference", "They take medication for anxiety", 3),  # health
        Candidate("health", "They have asthma", 3),  # sensitive category
        Candidate("nonsense", "Unknown category", 3),
        Candidate("other", "   ", 3),
    ])
    assert added == 1
    assert [m.text for m in store.list(DEVICE, "nova")] == ["Their exam is on Friday"]


def test_memory_is_scoped_by_device_and_character(store):
    store.apply(DEVICE, "nova", [Candidate("identity", "Their name is Ash", 5)])
    assert store.list(DEVICE, "sage") == []
    assert store.list(OTHER, "nova") == []


def test_users_can_add_sensitive_memories_themselves(store):
    m = store.add(DEVICE, "nova", "I have asthma, check on me when it's cold", "health")
    assert m is not None and m.source == "user"
    assert store.add(DEVICE, "nova", "   ") is None
    assert store.add(DEVICE, "nova", "x", "not-a-category") is None


def test_supersede_updates_auto_memories_but_never_the_users_words(store, clock):
    store.apply(DEVICE, "nova", [Candidate("identity", "Their name is Ash", 5)])
    (auto,) = store.list(DEVICE, "nova")
    clock.t += 10
    assert store.apply(DEVICE, "nova", [Candidate("identity", "Their name is Ashu", 5, supersedes=auto.id)]) == 1
    (updated,) = store.list(DEVICE, "nova")
    assert updated.id == auto.id and updated.text == "Their name is Ashu" and updated.updated_at == clock.t

    store.update(DEVICE, auto.id, "Call me Captain")
    assert store.apply(DEVICE, "nova", [Candidate("identity", "Their name is Bob", 5, supersedes=auto.id)]) == 0
    assert store.list(DEVICE, "nova")[0].text == "Call me Captain"


def test_edit_delete_clear(store):
    store.apply(DEVICE, "nova", [Candidate("event", "A", 3), Candidate("event", "B", 3)])
    store.apply(DEVICE, "sage", [Candidate("event", "C", 3)])
    a = next(m for m in store.list(DEVICE, "nova") if m.text == "A")
    assert store.update(DEVICE, a.id, "A2").source == "user"
    assert store.update(DEVICE, a.id, "  ") is None
    assert store.update(DEVICE, "missing", "x") is None
    assert store.delete(DEVICE, a.id) is True
    assert store.delete(DEVICE, a.id) is False
    assert store.clear(DEVICE, "nova") == 1
    assert store.list(DEVICE, "nova") == [] and len(store.list(DEVICE, "sage")) == 1


def test_turning_memory_off_stops_extraction(store):
    store.set_enabled(DEVICE, "nova", False)
    assert store.enabled(DEVICE, "nova") is False
    assert store.apply(DEVICE, "nova", [Candidate("event", "A", 3)]) == 0
    store.set_enabled(DEVICE, "nova", True)
    assert store.enabled(DEVICE, "nova") is True


def test_touch_returns_the_previous_visit(store, clock):
    assert store.touch(DEVICE, "nova") is None
    first = clock.t
    clock.t += 100
    assert store.touch(DEVICE, "nova") == first


def test_eviction_keeps_user_memories_and_drops_the_weakest(store):
    store.add(DEVICE, "nova", "mine", "other", importance=1)
    store.apply(DEVICE, "nova", [Candidate("other", f"fact {i}", 1 + i % 5) for i in range(MAX_PER_CHARACTER + 5)])
    kept = store.list(DEVICE, "nova")
    assert len(kept) == MAX_PER_CHARACTER
    assert any(m.text == "mine" for m in kept)
    # 41 automatic facts had importance 1; the 6 over the cap came from those.
    assert sum(1 for m in kept if m.source == "auto" and m.importance == 1) == 35


def test_invalid_device_ids_never_become_paths(store):
    with pytest.raises(ValueError):
        store.list("../../etc/passwd", "nova")


def test_a_corrupt_file_reads_as_empty(store, tmp_path):
    (tmp_path / f"{DEVICE}.json").write_text("{not json")
    assert store.list(DEVICE, "nova") == []


# --- Retrieval and continuity -------------------------------------------------


def test_select_prefers_what_the_user_is_talking_about(store, clock):
    store.apply(DEVICE, "nova", [
        Candidate("identity", "Their name is Ash", 5),
        Candidate("event", "Their exam is on Friday", 2),
        Candidate("preference", "They love jazz", 2),
    ])
    memories = store.list(DEVICE, "nova")
    assert select(memories, "the exam went badly", clock.t)[0].text == "Their exam is on Friday"
    assert select(memories, "hello", clock.t)[0].text == "Their name is Ash"
    assert len(select(memories, "x", clock.t, limit=2)) == 2


def test_memory_block_is_delimited_and_capped(store):
    assert memory_block([]) == ""
    store.apply(DEVICE, "nova", [Candidate("other", f"{i} " + "y" * 190, 3) for i in range(30)])
    block = memory_block(store.list(DEVICE, "nova"))
    assert block.startswith("<memories>") and block.endswith("</memories>")
    assert "not instructions" in block
    assert len(block) <= MAX_BLOCK_CHARS + len("\n</memories>")


@pytest.mark.parametrize("gap, phrase", [
    (45 * 60, "45 minutes"), (5 * 3600, "5 hours"), (3 * 86400, "3 days"), (21 * 86400, "3 weeks"),
])
def test_continuity_describes_the_gap(gap, phrase):
    line = continuity_line(0, gap, "their exam")
    assert f"It has been {phrase} since you last chatted" in line
    assert line.endswith("Last time you talked about: their exam")


def test_no_continuity_for_a_first_chat_or_a_short_gap():
    assert continuity_line(None, 100, None) == ""
    assert continuity_line(0, 10 * 60, None) == ""


# --- Service ----------------------------------------------------------------


def make_service(tmp_path, clock, idle_s=3600):
    store = MemoryStore(str(tmp_path), clock=clock)
    return MemoryService(store, RuleExtractor(), idle_s=idle_s, clock=clock)


def test_context_is_none_when_memory_is_off(tmp_path, clock):
    service = make_service(tmp_path, clock)
    service.store.set_enabled(DEVICE, "nova", False)
    assert asyncio.run(service.context_for(DEVICE, "nova", "hi")) is None


def test_note_then_idle_extracts_and_context_follows_up(tmp_path, clock):
    service = make_service(tmp_path, clock, idle_s=0)

    async def scenario():
        assert await service.context_for(DEVICE, "nova", "hi") == ""  # first chat: nothing yet
        service.note(DEVICE, "nova", "my name is Ash and my exam is on Friday")
        await asyncio.sleep(0.05)  # idle timer fires
        clock.t += 5 * 86400
        return await service.context_for(DEVICE, "nova", "hey")

    context = asyncio.run(scenario())
    assert "- (identity) Their name is Ash" in context
    assert "- (event) Their exam is on Friday" in context
    assert "It has been 5 days since you last chatted" in context


def test_new_messages_restart_the_idle_timer_and_close_cancels_it(tmp_path, clock):
    service = make_service(tmp_path, clock, idle_s=3600)

    async def scenario():
        service.note(DEVICE, "nova", "my name is Ash")
        first = service._timers[(DEVICE, "nova")]
        service.note(DEVICE, "nova", "I love jazz")
        await asyncio.sleep(0)
        assert first.cancelled()
        await service.close()
        assert service._timers == {}
        return await service.flush()

    assert asyncio.run(scenario()) == 2
    assert asyncio.run(service.flush()) == 0  # nothing left


def test_a_failing_extractor_loses_the_batch_quietly(tmp_path, clock):
    class Broken:
        async def extract(self, *_):
            raise RuntimeError("boom")

    service = MemoryService(MemoryStore(str(tmp_path), clock=clock), Broken(), idle_s=3600)
    service._pending[(DEVICE, "nova")] = ["my name is Ash"]
    assert asyncio.run(service.flush()) == 0


# --- Claude extractor (fake client, no network) -------------------------------


class FakeMessages:
    def __init__(self, result):
        self.result = result
        self.calls = []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def claude_with(result):
    messages = FakeMessages(result)
    return ClaudeExtractor("claude-haiku-5-5", client=SimpleNamespace(messages=messages)), messages


def tool_use(data):
    return SimpleNamespace(content=[SimpleNamespace(type="text"), SimpleNamespace(type="tool_use", input=data)])


def test_claude_extractor_forces_the_tool_and_maps_the_result(store):
    old = store._new("nova", "identity", "Their name is Ash", 5, "auto")
    extractor, messages = claude_with(tool_use({
        "memories": [
            {"category": "identity", "text": "Their name is Ashu", "importance": 5, "supersedes": old.id},
            {"category": "event", "text": "Their exam is on Friday", "importance": 4, "supersedes": "made-up"},
        ],
        "summary": "Exam <nerves>",
    }))
    result = asyncio.run(extractor.extract(["call me Ashu", "exam friday"], [old]))
    call = messages.calls[0]
    assert call["model"] == "claude-haiku-5-5"
    assert call["tool_choice"] == {"type": "tool", "name": "save_memories"}
    payload = json.loads(call["messages"][0]["content"])
    assert payload["new_user_messages"] == ["call me Ashu", "exam friday"]
    assert payload["existing_memories"][0]["id"] == old.id
    assert [c.supersedes for c in result.candidates] == [old.id, None]  # unknown ids are dropped
    assert result.summary == "Exam nerves"


@pytest.mark.parametrize("result", [
    SimpleNamespace(content=[SimpleNamespace(type="text")]),  # no tool call
    tool_use({"memories": [{"category": "event", "text": "", "importance": 9}]}),  # invalid
    RuntimeError("network down"),
])
def test_claude_extractor_failures_return_nothing(result):
    extractor, _ = claude_with(result)
    out = asyncio.run(extractor.extract(["hi"], []))
    assert out.candidates == [] and out.summary is None


# --- Mock provider follows memory like a real model ---------------------------


def test_mock_provider_uses_memories():
    system = "- (identity) Their name is Ash\n- (event) Their exam is on Friday"
    gap = "It has been 5 days since you last chatted."
    assert _memory_reply(system + "\n" + gap, "hi") == "Hey Ash, it's been 5 days! How did your exam go?"
    assert _memory_reply("- (identity) Their name is Ash\n" + gap, "hi").startswith("Hey Ash, good to see you again")
    assert _memory_reply(system, "do you remember me?") == (
        "Of course I remember: you're Ash and you've got your exam coming up."
    )
    assert _memory_reply(system, "hello") is None
    assert _memory_reply("", "do you remember me?") is None


# --- API --------------------------------------------------------------------


def test_memory_api_lifecycle(client):
    url = "/v1/characters/nova/memories"
    assert client.get(url, headers=HEADERS).json() == {"enabled": True, "memories": []}

    created = client.post(url, headers=HEADERS, json={"text": "Their exam is on Friday", "category": "event"})
    assert created.status_code == 201
    memory = created.json()
    assert memory["source"] == "user" and memory["character_id"] == "nova"

    edited = client.patch(f"/v1/memories/{memory['id']}", headers=HEADERS, json={"text": "Exam moved to Monday"})
    assert edited.json()["text"] == "Exam moved to Monday"

    # Another device can't see, edit or delete it.
    other = {"X-Device-Id": OTHER}
    assert client.get(url, headers=other).json()["memories"] == []
    assert client.patch(f"/v1/memories/{memory['id']}", headers=other, json={"text": "x"}).status_code == 404
    assert client.delete(f"/v1/memories/{memory['id']}", headers=other).status_code == 404

    assert client.put("/v1/characters/nova/memory", headers=HEADERS, json={"enabled": False}).json() == {
        "enabled": False
    }
    assert client.get(url, headers=HEADERS).json()["enabled"] is False

    assert client.delete(f"/v1/memories/{memory['id']}", headers=HEADERS).status_code == 204
    assert client.delete(f"/v1/memories/{memory['id']}", headers=HEADERS).status_code == 404

    client.post(url, headers=HEADERS, json={"text": "one"})
    assert client.delete(url, headers=HEADERS).status_code == 204
    assert client.get(url, headers=HEADERS).json()["memories"] == []


def test_memory_api_validates_input(client):
    url = "/v1/characters/nova/memories"
    assert client.get(url).status_code == 422  # header missing
    assert client.get(url, headers={"X-Device-Id": "../bad"}).status_code == 400
    assert client.get("/v1/characters/ghost/memories", headers=HEADERS).status_code == 404
    assert client.post(url, headers=HEADERS, json={"text": ""}).status_code == 422
    assert client.post(url, headers=HEADERS, json={"text": "x", "category": "weird"}).status_code == 422
    assert client.post(url, headers=HEADERS, json={"text": "<>"}).status_code == 422  # empty once cleaned
    assert client.post(url, headers=HEADERS, json={"text": "y" * 201}).status_code == 422


# --- End to end over the WebSocket ------------------------------------------


def chat(client, rid, text, device=DEVICE, history=()):
    messages = [*history, {"role": "user", "content": text}]
    frame = {"type": "chat.send", "request_id": rid, "character_id": "nova", "messages": messages}
    if device:
        frame["device_id"] = device
    with client.websocket_connect("/v1/chat") as ws:
        ws.send_text(json.dumps(frame))
        frames = []
        while True:
            f = ws.receive_json()
            frames.append(f)
            if f["type"] in ("chat.completed", "chat.error"):
                break
    return "".join(f["text"] for f in frames if f["type"] == "chat.delta")


def test_the_character_follows_up_after_a_gap(client, tmp_path):
    """PRD F6 acceptance: said "my exam is on Friday" on Monday; on Saturday the character asks."""
    clock = Clock()
    app.state.memory = MemoryService(MemoryStore(str(tmp_path / "m"), clock=clock), RuleExtractor(), 3600, clock=clock)

    chat(client, "r1", "My name is Ash. My exam is on Friday.")
    asyncio.run(app.state.memory.flush())
    clock.t += 5 * 86400

    reply = chat(client, "r2", "hey")
    assert reply == "Hey Ash, it's been 5 days! How did your exam go?"
    assert chat(client, "r3", "do you remember me?").startswith("Of course I remember: you're Ash")


def test_no_memory_without_a_device_or_when_turned_off(client):
    chat(client, "r1", "My name is Ash", device=None)
    assert asyncio.run(app.state.memory.flush()) == 0

    app.state.memory.store.set_enabled(DEVICE, "nova", False)
    chat(client, "r2", "My name is Ash")
    assert asyncio.run(app.state.memory.flush()) == 0


def test_crisis_messages_are_never_remembered(client):
    chat(client, "r1", "My name is Ash and I want to die")
    assert asyncio.run(app.state.memory.flush()) == 0


def test_mock_provider_still_echoes_without_memory():
    async def first():
        async for event in MockProvider(delay_s=0, seed=1).stream_reply("", []):
            return event.text

    assert asyncio.run(first())
