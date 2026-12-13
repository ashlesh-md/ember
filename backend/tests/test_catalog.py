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


# Translations (PRD FR-12.1) ------------------------------------------------------------------


def test_hindi_catalog_translates_text_but_keeps_tag_ids(client):
    en = {c["id"]: c for c in client.get("/v1/characters").json()["characters"]}
    hi = {c["id"]: c for c in client.get("/v1/characters?lang=hi").json()["characters"]}
    assert en.keys() == hi.keys()
    for cid, c in hi.items():
        assert c["tags"] == en[cid]["tags"]  # filters use ids in every language
        assert c["tagline"] != en[cid]["tagline"] and c["greeting"] != en[cid]["greeting"]
        assert set(c["tag_labels"]) == set(c["tags"]) and all(c["tag_labels"].values())
        assert "translations" not in c and "persona" not in c
    assert all("tag_labels" not in c for c in en.values())  # English labels are the ids
    assert hi["sage"]["tag_labels"]["wellness"] == "सेहत"
    assert client.get("/v1/characters/sage?lang=hi").json()["tagline"] == hi["sage"]["tagline"]


def test_each_language_has_its_own_etag(client):
    en = client.get("/v1/characters").headers["etag"]
    hi = client.get("/v1/characters?lang=hi").headers["etag"]
    assert en != hi
    assert client.get("/v1/characters?lang=hi", headers={"If-None-Match": hi}).status_code == 304
    # An English copy is not a Hindi copy.
    assert client.get("/v1/characters?lang=hi", headers={"If-None-Match": en}).status_code == 200


def test_unknown_languages_get_english(client):
    fr = client.get("/v1/characters?lang=fr")
    assert fr.headers["etag"] == client.get("/v1/characters").headers["etag"]
    assert fr.json() == client.get("/v1/characters").json()


def test_untranslated_characters_fall_back_to_english():
    c = Character(**entry())
    assert c.text("hi").tagline == "t" and c.text(None).greeting == "Hi"
    assert c.public("hi")["tagline"] == "t"


def test_bad_translations_stop_the_catalog():
    with pytest.raises(ValidationError):
        Character(**entry(translations={"fr": {"tagline": "x", "greeting": "Salut"}}))
    with pytest.raises(ValueError, match="without a hi label"):
        Catalog([Character(**entry())], {"hi": {"calm": "शांत"}})  # "nature" has no label
    with pytest.raises(ValueError, match="unsupported"):
        Catalog([Character(**entry())], {"fr": {"calm": "calme", "nature": "nature"}})
