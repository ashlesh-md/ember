import pytest

from app.chat.history import InvalidHistory, build_turns
from app.chat.protocol import WireTurn


def t(role, content):
    return WireTurn(role=role, content=content)


def test_drops_leading_greeting_and_merges_same_role():
    turns = build_turns([t("assistant", "hi!"), t("user", "a"), t("user", "b")], window=10, max_chars=100)
    assert [(x.role, x.content) for x in turns] == [("user", "a\n\nb")]


def test_window_and_truncation():
    msgs = [t("user", "x" * 50), t("assistant", "ok"), t("user", "y" * 50)]
    turns = build_turns(msgs, window=1, max_chars=10)
    assert [(x.role, x.content) for x in turns] == [("user", "y" * 10)]


def test_must_end_with_user():
    with pytest.raises(InvalidHistory):
        build_turns([t("user", "a"), t("assistant", "b")], window=10, max_chars=100)


def test_blank_only_is_invalid():
    with pytest.raises(InvalidHistory):
        build_turns([t("user", "   ")], window=10, max_chars=100)
