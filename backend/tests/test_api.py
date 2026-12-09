def test_health(client):
    assert client.get("/health").json() == {"status": "ok", "provider": "mock"}


def test_characters_hide_persona(client):
    chars = client.get("/v1/characters").json()["characters"]
    assert {c["id"] for c in chars} >= {"nova", "sage"}
    assert all("persona" not in c for c in chars)


def test_unknown_character_404(client):
    assert client.get("/v1/characters/nobody").status_code == 404
