"""Eat guide: IndiaRestros restaurants with menus, behind EAT_GUIDE_ENABLED (default off).

The fake API below follows IndiaRestros' published description (IRR- ids, menus with rupee prices and veg
marks). It is test data only; nothing here is shown to users.
"""
import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services import indiarestros as ir

client = TestClient(app)

FAKE = {
    ("/restaurants", "chennai"): {"restaurants": [
        {"id": "IRR-A1", "name": "Test Mess", "locality": "Mylapore", "cuisines": "South Indian, Chettinad",
         "cost_for_two": 300, "url": "https://indiarestros.com/r/IRR-A1", "observed_at": "2026-12-01T10:00:00Z",
         "phone": "+91 00000 00000"},
        {"id": "IRR-B2", "name": "No Menu Cafe", "locality": "T Nagar"},
        {"id": "IRR-C3", "name": "Two Prices Only", "locality": "Adyar"},
        {"name": "No id"},
    ]},
    ("/restaurants", "ooty"): {"data": {"restaurants": [
        {"id": "IRR-O1", "name": "Hill Kitchen", "area": "Charing Cross", "cuisine": ["North Indian"]},
    ]}},
}
MENUS = {
    "IRR-A1": {"menu": {"sections": [
        {"name": "Tiffin", "items": [{"name": "Masala Dosa", "price": 90, "veg": True},
                                     {"name": "Ghee Pongal", "price": "₹ 80", "is_veg": "veg"}]},
        {"name": "Meals", "items": [{"name": "Chettinad Chicken", "price": {"inr": 240}, "diet": "non_veg"},
                                    {"name": "Seasonal special", "price": None}]},
    ]}},
    "IRR-B2": {"menu": []},
    "IRR-C3": {"items": [{"name": "Tea", "price": 20}, {"name": "Coffee", "price": 25}, {"name": "Snack"}]},
    "IRR-O1": {"items": [{"name": "Paneer Butter Masala", "price": 260, "veg": True},
                         {"name": "Butter Naan", "price": 60, "veg": True},
                         {"name": "Masala Chai", "price": 30, "veg": True}]},
}
DISHES = {("dosa", "chennai"): {"results": [
    {"dish_name": "Masala Dosa", "price": 90, "veg": True, "restaurant": {"id": "IRR-A1", "name": "Test Mess", "locality": "Mylapore"}},
    {"dish_name": "Plain Dosa", "price": 60, "restaurant_id": "IRR-Z9", "restaurant_name": "Corner Hotel"},
    {"dish_name": "Rava Dosa", "price": None, "restaurant_id": "IRR-Z8", "restaurant_name": "No Price"},
]}}


@pytest.fixture
def fake(monkeypatch):
    calls = []

    def get(path, params):
        calls.append((path, dict(params)))
        if path == "/restaurants":
            return FAKE[(path, params["city"])]
        if path.startswith("/restaurants/") and path.endswith("/menu"):
            return MENUS[path.split("/")[2]]
        if path == "/dishes":
            return DISHES[(params["q"], params["city"])]
        raise AssertionError(path)

    monkeypatch.setattr(ir, "http_get", get)
    monkeypatch.setenv("EAT_GUIDE_ENABLED", "true")
    ir.clear_cache()
    yield calls
    ir.clear_cache()


def test_flag_off_hides_routes():
    assert client.get("/api/eat/restaurants", params={"city": "chennai"}).status_code == 404
    assert client.get("/api/eat/dishes", params={"q": "dosa", "city": "chennai"}).status_code == 404


def test_only_restaurants_with_menus_are_kept(fake):
    body = client.get("/api/eat/restaurants", params={"city": "chennai"}).json()
    assert [r["name"] for r in body["items"]] == ["Test Mess"]
    assert body["checked"] == 3 and body["left_out_without_menu"] == 2


def test_prices_veg_and_unknown_price(fake):
    r = client.get("/api/eat/restaurants", params={"city": "chennai"}).json()["items"][0]
    by = {d["name"]: d for d in r["dishes"]}
    assert by["Masala Dosa"]["price"] == 90 and by["Masala Dosa"]["veg"] is True
    assert by["Ghee Pongal"]["price"] == 80 and by["Ghee Pongal"]["veg"] is True
    assert by["Chettinad Chicken"]["price"] == 240 and by["Chettinad Chicken"]["veg"] is False
    assert by["Seasonal special"]["price"] is None  # never 0
    assert by["Masala Dosa"]["category"] == "Tiffin"


def test_source_credit_and_no_phone_numbers(fake):
    r = client.get("/api/eat/restaurants", params={"city": "chennai"}).json()["items"][0]
    assert r["source_label"] == "IndiaRestros" and r["source_url"] == "https://indiarestros.com/r/IRR-A1"
    assert r["as_of"] == "2026-12-01" and r["verification"] == "unverified"
    assert "phone" not in r and r["cuisines"] == ["South Indian", "Chettinad"] and r["area"] == "Mylapore"


def test_nested_shape_and_cities_never_mix(fake):
    ooty = client.get("/api/eat/restaurants", params={"city": "ooty"}).json()
    assert [r["name"] for r in ooty["items"]] == ["Hill Kitchen"]
    assert all(r["city"] == "ooty" for r in ooty["items"])


def test_cached_answer_makes_no_new_calls(fake):
    client.get("/api/eat/restaurants", params={"city": "chennai"})
    n = len(fake)
    client.get("/api/eat/restaurants", params={"city": "chennai"})
    assert len(fake) == n


def test_network_failure_is_labelled_empty(monkeypatch):
    monkeypatch.setenv("EAT_GUIDE_ENABLED", "true")
    ir.clear_cache()

    def down(path, params):
        raise OSError("blocked")

    monkeypatch.setattr(ir, "http_get", down)
    body = client.get("/api/eat/restaurants", params={"city": "chennai"}).json()
    assert body["status"] == "unavailable" and body["items"] == []
    ir.clear_cache()


def test_dish_search_drops_unpriced_and_sorts(fake):
    body = client.get("/api/eat/dishes", params={"q": "dosa", "city": "chennai"}).json()
    assert [(x["dish"], x["price"]) for x in body["items"]] == [("Plain Dosa", 60), ("Masala Dosa", 90)]
    assert body["items"][0]["restaurant"]["name"] == "Corner Hotel"


def test_bad_input_is_rejected(fake):
    assert client.get("/api/eat/restaurants", params={"city": "../etc"}).status_code == 422
    assert client.get("/api/eat/restaurants", params={"city": "chennai", "limit": 500}).status_code == 422
    assert client.get("/api/eat/dishes", params={"q": "d", "city": "chennai"}).status_code == 422
