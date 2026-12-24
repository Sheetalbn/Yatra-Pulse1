"""Eat guide: IndiaRestros restaurants with menus, behind EAT_GUIDE_ENABLED (default off).

The fake API serves REAL IndiaRestros answers recorded on 24 Dec 2026 (tests/fixtures/indiarestros_live.json,
trimmed, contact details removed). A few hand-made rows check edge cases the live sample did not contain.
"""
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services import indiarestros as ir

client = TestClient(app)
LIVE = json.loads((Path(__file__).parent / "fixtures" / "indiarestros_live.json").read_text(encoding="utf-8"))
RIDS = list(LIVE["restaurants"])


class NotFound(Exception):
    pass


@pytest.fixture
def fake(monkeypatch):
    calls = []

    def get(path, params):
        calls.append((path, dict(params)))
        assert path != "/restaurants", "robots.txt disallows /api/v1/restaurants?"
        if path == "/dishes":
            key = params["q"] if params["city"] == "puducherry" else f"{params['city']}_{params['q']}"
            return LIVE["dishes"].get(key, {"results": [], "count": 0})
        parts = path.split("/")
        if len(parts) == 3 and parts[2] in LIVE["restaurants"]:
            return LIVE["restaurants"][parts[2]]
        if len(parts) == 4 and parts[3] == "menu" and parts[2] in LIVE["menus"]:
            return LIVE["menus"][parts[2]]
        raise NotFound(path)

    monkeypatch.setattr(ir, "http_get", get)
    monkeypatch.setenv("EAT_GUIDE_ENABLED", "true")
    ir.clear_cache()
    yield calls
    ir.clear_cache()


def _first_items(limit=4):
    return client.get("/api/eat/restaurants", params={"city": "puducherry", "limit": limit}).json()


def test_flag_off_hides_routes():
    assert client.get("/api/eat/restaurants", params={"city": "puducherry"}).status_code == 404
    assert client.get("/api/eat/dishes", params={"q": "dosa", "city": "puducherry"}).status_code == 404


def test_live_answers_give_restaurants_with_menus(fake):
    body = _first_items()
    names = [r["name"] for r in body["items"]]
    assert names and set(r["id"] for r in body["items"]) <= set(RIDS)
    assert "Adyar Ananda Bhavan" in names
    assert all(r["city"] == "puducherry" for r in body["items"])


def test_never_calls_the_disallowed_list_path(fake):
    _first_items()
    assert not any(p == "/restaurants" for p, _ in fake)
    assert all(p.startswith(("/dishes", "/restaurants/")) for p, _ in fake)


def test_real_fields_are_read(fake):
    r = next(x for x in _first_items()["items"] if x["id"] == "IRR-A61MX0P3MD")
    assert r["area"] == "White Town" and r["address"].startswith("# 11, Jawaharlal Nehru St")
    assert r["cost_for_two"] == 450 and r["cuisines"][:2] == ["South Indian", "Indian"]
    assert abs(r["lat"] - 11.935316) < 1e-6 and abs(r["lng"] - 79.83314) < 1e-6
    assert r["source_url"] == "https://indiarestros.com/r/adyar-ananda-bhavan-white-town-a61mx0p3md"
    assert r["as_of"] == "2026-10-30" and r["verification"] == "unverified"


def test_menu_prices_veg_and_credit(fake):
    r = next(x for x in _first_items()["items"] if x["id"] == "IRR-A61MX0P3MD")
    raw = LIVE["menus"]["IRR-A61MX0P3MD"]["sections"][0]
    d = {x["name"]: x for x in r["dishes"]}[raw["items"][0]["name"]]
    assert d["price"] == raw["items"][0]["price"] and d["category"] == raw["name"]
    assert d["veg"] is raw["items"][0]["veg"]
    src = r["menu_source"]
    assert src["label"] == "Zomato" and src["as_of"] == "2026-10-14" and src["url"].startswith("https://www.zomato.com/")
    assert src["via"] == "IndiaRestros" and src["via_url"].startswith("https://indiarestros.com/r/")


def test_no_contact_details_pass_through(fake):
    text = json.dumps(_first_items())
    assert "+91" not in text and "phones" not in text and "whatsapp" not in text.lower()


def test_unreadable_restaurant_marks_partial_not_invented(fake):
    body = _first_items(limit=40)
    assert body["status"] == "partial"  # most ids in the sample have no recorded detail
    assert {r["id"] for r in body["items"]} <= set(RIDS)


def test_unknown_price_stays_none():
    menu = {"source": "zomato", "updated": "2026-10-01T00:00:00Z", "sections": [{"name": "Tiffin", "items": [
        {"name": "Masala Dosa", "price": 90, "veg": True}, {"name": "Seasonal special", "price": None},
        {"name": "Ghee Pongal", "price": "₹ 80", "veg": "veg"}, {"name": "Chicken 65", "price": {"v": 240}, "veg": False}]}]}
    by = {d["name"]: d for d in ir.parse_menu(menu)}
    assert by["Seasonal special"]["price"] is None  # never 0
    assert by["Ghee Pongal"]["price"] == 80 and by["Chicken 65"]["price"] == 240 and by["Chicken 65"]["veg"] is False


def test_cities_never_mix(fake):
    assert ir.parse_restaurant(LIVE["restaurants"][RIDS[0]], "ooty") is None
    body = client.get("/api/eat/dishes", params={"q": "dosa", "city": "ooty"}).json()
    assert body["items"] and all(x["restaurant"]["city"] == "ooty" for x in body["items"])


def test_cached_answer_makes_no_new_calls(fake):
    _first_items()
    n = len(fake)
    _first_items()
    assert len(fake) == n


def test_network_failure_is_labelled_empty(monkeypatch):
    monkeypatch.setenv("EAT_GUIDE_ENABLED", "true")
    ir.clear_cache()

    def down(path, params):
        raise OSError("blocked")

    monkeypatch.setattr(ir, "http_get", down)
    body = client.get("/api/eat/restaurants", params={"city": "puducherry"}).json()
    assert body["status"] == "unavailable" and body["items"] == []
    ir.clear_cache()


def test_dish_search_reads_real_rows_and_sorts(fake):
    body = client.get("/api/eat/dishes", params={"q": "dosa", "city": "puducherry"}).json()
    prices = [x["price"] for x in body["items"]]
    assert prices and prices == sorted(prices)
    first = body["items"][0]["restaurant"]
    assert first["id"].startswith("IRR-") and first["source_url"].startswith("https://indiarestros.com/r/")


def test_rate_guard_stops_before_their_limit(monkeypatch):
    ir.clear_cache()
    for _ in range(ir.CALLS_PER_MINUTE):
        ir._spend()
    with pytest.raises(ir.RateGuard):
        ir._spend()
    ir.clear_cache()


def test_default_client_refuses_disallowed_path():
    with pytest.raises(ValueError):
        ir._default_get("/restaurants", {"city": "puducherry"})


def test_bad_input_is_rejected(fake):
    assert client.get("/api/eat/restaurants", params={"city": "../etc"}).status_code == 422
    assert client.get("/api/eat/restaurants", params={"city": "puducherry", "limit": 500}).status_code == 422
    assert client.get("/api/eat/dishes", params={"q": "d", "city": "puducherry"}).status_code == 422


def test_order_links_keep_only_app_pages_and_services():
    obj = {"id": "IRR-T1", "name": "T", "city_slug": "puducherry",
           "sources": [{"src": "google", "url": "https://www.google.com/maps?cid=1"},
                       {"src": "zomato", "url": "https://www.zomato.com/puducherry/t-white-town"},
                       {"src": "swiggy", "url": "https://www.swiggy.com/restaurants/pondicherry/white-town/t-314654/dineout"},
                       {"src": "magicpin", "url": "http://magicpin.in/x"},
                       {"src": "swiggy", "url": "https://swiggy.com.evil.example/x"}],
           "service": {"dine_in": True, "takeaway": None, "delivery": True}}
    o = ir.parse_restaurant(obj, "puducherry")["order"]
    assert o["links"] == {"zomato": "https://www.zomato.com/puducherry/t-white-town",
                          "swiggy_dineout": "https://www.swiggy.com/restaurants/pondicherry/white-town/t-314654/dineout",
                          "swiggy": "https://www.swiggy.com/restaurants/pondicherry/white-town/t-314654/dineout"}
    assert o["service"] == {"delivery": True, "takeaway": None, "dine_in": True}
