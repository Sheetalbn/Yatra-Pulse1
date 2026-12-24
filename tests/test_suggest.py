"""Trip suggestion reasons: AI rewords facts only, behind SUGGEST_AI_ENABLED (default off)."""
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.routes import suggest
from backend.app.services import llm

client = TestClient(app)
BODY = {
    "items": [
        {"id": "serenity-beach", "name": "Serenity Beach", "facts": ["You saved 2 beaches", "A sunrise spot, and you start early"]},
        {"id": "ousteri-lake", "name": "Ousteri Lake", "facts": ["Dry, mild weather forecast (27°C)"]},
    ],
    "context": {"destination": "Puducherry", "from": "Chennai", "part_of_day": "early morning", "weather": {"temp_c": 27, "rain_chance": 10}},
}


def fake(reasons):
    def _f(task, system, data, schema, version):
        assert task == "suggest_reasons"
        assert [p["id"] for p in data["places"]] == ["serenity-beach", "ousteri-lake"]
        return schema.model_validate({"reasons": reasons})
    return _f


def test_off_by_default(monkeypatch):
    monkeypatch.delenv("SUGGEST_AI_ENABLED", raising=False)
    assert client.post("/api/suggest/reasons", json=BODY).status_code == 404


def test_no_model_falls_back_to_rules(monkeypatch):
    monkeypatch.setenv("SUGGEST_AI_ENABLED", "1")
    def boom(*a, **k):
        raise llm.LLMUnavailable("no model configured")
    monkeypatch.setattr(llm, "complete_json", boom)
    r = client.post("/api/suggest/reasons", json=BODY).json()
    assert r["method"] == "rules" and r["reasons"] == []


def test_model_lines_are_checked(monkeypatch):
    monkeypatch.setenv("SUGGEST_AI_ENABLED", "1")
    monkeypatch.setattr(llm, "complete_json", fake([
        {"id": "serenity-beach", "text": "You love beaches, and starting early means you catch the sunrise here."},
        {"id": "ousteri-lake", "text": "Opens at 6 AM and costs 50 rupees."},           # invented numbers → dropped
        {"id": "made-up", "text": "A place we never sent."},                           # unknown id → dropped
    ]))
    r = client.post("/api/suggest/reasons", json=BODY).json()
    assert r["method"] == "model"
    assert [x["id"] for x in r["reasons"]] == ["serenity-beach"]


def test_all_lines_rejected_means_rules(monkeypatch):
    monkeypatch.setenv("SUGGEST_AI_ENABLED", "1")
    monkeypatch.setattr(llm, "complete_json", fake([{"id": "ousteri-lake", "text": "x" * 300}]))
    assert client.post("/api/suggest/reasons", json=BODY).json()["method"] == "rules"


def test_input_limits(monkeypatch):
    monkeypatch.setenv("SUGGEST_AI_ENABLED", "1")
    too_many = {**BODY, "items": BODY["items"] * 5}
    assert client.post("/api/suggest/reasons", json=too_many).status_code == 422
    assert suggest.MAX_LEN == 180
