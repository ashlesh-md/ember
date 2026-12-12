"""Catalog from a data file, validated at start-up, with ETag revalidation (PRD F9, TR-32)."""

import json

import pytest
from pydantic import ValidationError

from app.characters import Catalog, Character, catalog, get_character, use_catalog


def entry(**over):
    base = dict(
        id="ivy", name="Ivy", tagline="t", avatar_emoji="🌿", accent_color="#33AA66",
        greeting="Hi", tags=["Calm", "nature"], added_at="2026-12-01", persona="You are Ivy.",
    )
    return {**base, **over}


def test_default_catalog_is_valid_and_hides_personas(client):
    body = client.get("/v1/characters").json()["characters"]
    assert len(body) == len(catalog().characters) >= 8
    assert all("persona" not in c for c in body)
    assert all(len(c["added_at"]) == 10 for c in body)  # ISO date
    assert {"mira", "kabir", "juno", "pixel"} <= {c["id"] for c in body}


def test_etag_lets_the_app_skip_unchanged_catalogs(client):
    first = client.get("/v1/characters")
    etag = first.headers["etag"]
    assert first.headers["cache-control"] == "no-cache"

    same = client.get("/v1/characters", headers={"If-None-Match": etag})
    assert same.status_code == 304 and same.content == b""
    assert same.headers["etag"] == etag

    stale = client.get("/v1/characters", headers={"If-None-Match": '"old"'})
    assert stale.status_code == 200 and stale.json()["characters"]


def test_etag_changes_with_what_clients_see_but_not_with_personas():
    a = Catalog([Character(**entry())])
    assert Catalog([Character(**entry(persona="Different hidden prompt"))]).etag == a.etag
    assert Catalog([Character(**entry(tagline="New tagline"))]).etag != a.etag


def test_tags_are_normalised():
    assert Character(**entry(tags=[" Calm ", "nature", ""])).tags == ["calm", "nature"]


@pytest.mark.parametrize("bad", [
    {"accent_color": "green"},
    {"id": "Has Spaces"},
    {"tags": ["calm", "Calm"]},
    {"added_at": "someday"},
    {"persona": ""},
    {"name": ""},
])
def test_invalid_entries_are_rejected(bad):
    with pytest.raises(ValidationError):
        Character(**entry(**bad))


def test_a_catalog_needs_unique_ids():
    with pytest.raises(ValueError):
        Catalog([Character(**entry()), Character(**entry())])
    with pytest.raises(ValueError):
        Catalog([])


def test_loads_from_a_path_and_can_be_swapped(tmp_path, client):
    path = tmp_path / "catalog.json"
    path.write_text(json.dumps({"characters": [entry()]}))
    original = catalog()
    try:
        use_catalog(Catalog.load(str(path)))
        assert [c["id"] for c in client.get("/v1/characters").json()["characters"]] == ["ivy"]
        assert get_character("ivy").name == "Ivy"
        assert get_character("nova") is None
    finally:
        use_catalog(original)
