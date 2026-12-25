"""Swiggy ordering (SWIGGY_MODE). Mock mode end to end through the routes, and the live client against a fake
Swiggy server built from the published tool docs (no real Swiggy calls, no real orders)."""
import json
import secrets
import time

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services import llm
from backend.app.services.swiggy import oauth, service as svc
from backend.app.services.swiggy.mcp import SwiggyMCP, ToolError, fit_args
from backend.app.services.swiggy.store import MemoryStore, set_store

client = TestClient(app)


@pytest.fixture
def mock_mode(monkeypatch):
    monkeypatch.setenv("SWIGGY_MODE", "mock")
    monkeypatch.setattr(llm, "PROVIDER", "none")  # rules only: deterministic
    set_store(MemoryStore())
    svc._mocks.clear()
    sid = secrets.token_urlsafe(32)
    yield {"X-Swiggy-Session": sid}
    set_store(None)


def test_off_by_default(monkeypatch):
    monkeypatch.delenv("SWIGGY_MODE", raising=False)
    assert client.get("/api/swiggy/status").status_code == 404


def test_rules_read_dish_budget_and_veg():
    w = svc.parse_rules("Find chicken biryani under ₹250")
    assert (w.dish, w.max_price, w.veg_only) == ("chicken biryani", 250, False)
    w = svc.parse_rules("pure veg dosa below 120 please")
    assert (w.dish, w.max_price, w.veg_only) == ("dosa", 120, True)
    assert svc.parse_rules("non-veg biryani").veg_only is False


def test_status_is_labelled_demo(mock_mode):
    s = client.get("/api/swiggy/status", headers=mock_mode).json()
    assert s["mode"] == "mock" and "not real orders" in s["label"]


def test_bad_session_header_refused(mock_mode):
    assert client.get("/api/swiggy/addresses", headers={"X-Swiggy-Session": "short"}).status_code == 400


def full_flow(h, query="Find chicken biryani under ₹250"):
    addr = client.get("/api/swiggy/addresses", headers=h).json()["addresses"][0]
    res = client.post("/api/swiggy/search", headers=h, json={"query": query, "address_id": addr["id"]}).json()
    return addr, res


def test_search_uses_only_swiggy_items_and_the_budget(mock_mode):
    addr, res = full_flow(mock_mode)
    assert res["wish"]["max_price"] == 250 and res["items"]
    assert all(i["price"] <= 250 for i in res["items"])
    assert {i["name"] for i in res["items"]} <= {"Chicken Biryani", "Chicken Dum Biryani"}
    assert res["mock"] is True and all("(demo)" in i["restaurant_name"] for i in res["items"])
    first = res["items"][0]
    assert str(first["price"]) in res["reasons"][first["menu_item_id"]]


def test_cart_switch_restaurant_asks_first(mock_mode):
    addr, res = full_flow(mock_mode)
    a, b = res["items"][0], next(i for i in res["items"] if i["restaurant_id"] != res["items"][0]["restaurant_id"])
    c1 = client.post("/api/swiggy/cart", headers=mock_mode, json={"address_id": addr["id"], "restaurant_id": a["restaurant_id"], "items": [{"menu_item_id": a["menu_item_id"], "quantity": 2}]}).json()
    assert c1["item_count"] == 2 and c1["pricing"]["to_pay"] > c1["pricing"]["item_total"]
    c2 = client.post("/api/swiggy/cart", headers=mock_mode, json={"address_id": addr["id"], "restaurant_id": b["restaurant_id"], "items": [{"menu_item_id": b["menu_item_id"], "quantity": 1}]}).json()
    assert c2.get("needs_replace") is True
    c3 = client.post("/api/swiggy/cart", headers=mock_mode, json={"address_id": addr["id"], "restaurant_id": b["restaurant_id"], "items": [{"menu_item_id": b["menu_item_id"], "quantity": 1}], "replace_ok": True}).json()
    assert c3["restaurant"]["id"] == b["restaurant_id"] and c3["item_count"] == 1


def _cart(h):
    addr, res = full_flow(h)
    a = res["items"][0]
    cart = client.post("/api/swiggy/cart", headers=h, json={"address_id": addr["id"], "restaurant_id": a["restaurant_id"], "items": [{"menu_item_id": a["menu_item_id"], "quantity": 1}]}).json()
    return addr, cart


def _checkout(h, addr, cart, **kw):
    body = {"idempotency_key": kw.pop("key", "k-" + secrets.token_hex(6)), "address_id": addr["id"], "address_label": addr["address"],
            "payment_method": "Cash", "cart_fingerprint": cart["fingerprint"], "confirmed": True, **kw}
    return client.post("/api/swiggy/checkout", headers=h, json=body)


def test_checkout_needs_explicit_confirmation(mock_mode):
    addr, cart = _cart(mock_mode)
    r = _checkout(mock_mode, addr, cart, confirmed=False)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "not_confirmed"


def test_checkout_refuses_when_price_changed(mock_mode):
    addr, cart = _cart(mock_mode)
    r = _checkout(mock_mode, addr, {**cart, "fingerprint": "stale"})
    assert r.status_code == 409 and r.json()["detail"]["code"] == "changed" and r.json()["detail"]["cart"]["pricing"]["to_pay"]


def test_order_once_then_duplicate_returns_same_order_and_tracks(mock_mode, monkeypatch):
    addr, cart = _cart(mock_mode)
    o1 = _checkout(mock_mode, addr, cart, key="same-key-123").json()
    assert o1["order_id"].startswith("MOCK-") and o1["mock"] is True and o1["status"] == "CONFIRMED"
    assert o1["to_pay"] == cart["pricing"]["to_pay"]
    o2 = _checkout(mock_mode, addr, cart, key="same-key-123").json()
    assert o2["duplicate"] is True and o2["order_id"] == o1["order_id"]
    assert len(client.get("/api/swiggy/orders", headers=mock_mode).json()["orders"]) == 1
    t = client.get(f"/api/swiggy/orders/{o1['order_id']}", headers=mock_mode).json()
    assert t["status"] in {"CONFIRMED", "PREPARING"}
    from backend.app.services.swiggy import mock as m
    monkeypatch.setattr(m, "STEP_SECONDS", 0.001)
    time.sleep(0.01)
    assert client.get(f"/api/swiggy/orders/{o1['order_id']}", headers=mock_mode).json()["status"] == "DELIVERED"


def test_sessions_are_isolated(mock_mode):
    addr, cart = _cart(mock_mode)
    o = _checkout(mock_mode, addr, cart).json()
    other = {"X-Swiggy-Session": secrets.token_urlsafe(32)}
    assert client.get("/api/swiggy/orders", headers=other).json()["orders"] == []
    assert client.get(f"/api/swiggy/orders/{o['order_id']}", headers=other).status_code == 409


# ---------------- live client against a fake server shaped like the docs ----------------

class FakeSwiggy:
    """Answers JSON-RPC like https://mcp.swiggy.com/food: tools/list with schemas, tools/call with structuredContent."""
    def __init__(self):
        self.calls, self.paid = [], False
        self.cart = None

    def schemas(self):
        return {
            "search_menu": {"type": "object", "properties": {"query": {}, "addressId": {}, "vegFilter": {}, "offset": {}}, "required": ["query"]},
            "update_food_cart": {"type": "object", "properties": {"restaurantId": {}, "cartItems": {"type": "array", "items": {"type": "object", "properties": {"menuItemId": {}, "qty": {}}}}, "addressId": {}}, "required": ["restaurantId", "cartItems"]},
            "get_food_cart": {"type": "object", "properties": {"addressId": {}}, "required": ["addressId"]},
            "place_food_order": {"type": "object", "properties": {"addressId": {}, "paymentMethod": {}, "intentApp": {}}, "required": ["addressId"]},
            "check_payment_status": {"type": "object", "properties": {"orderId": {}, "paasId": {}}, "required": ["orderId"]},
            "confirm_order": {"type": "object", "properties": {"orderId": {}, "cartId": {}}, "required": ["orderId"]},
            "track_food_order": {"type": "object", "properties": {"orderId": {}}},
        }

    def handler(self, req: httpx.Request):
        assert req.headers["authorization"] == "Bearer tok"
        msg = json.loads(req.content)
        if msg["method"] == "tools/list":
            return httpx.Response(200, json={"jsonrpc": "2.0", "id": msg["id"], "result": {"tools": [{"name": k, "inputSchema": v} for k, v in self.schemas().items()]}})
        name, args = msg["params"]["name"], msg["params"]["arguments"]
        self.calls.append((name, args))
        data = {
            "search_menu": lambda: {"items": [{"name": "Chicken Biryani", "price": 240, "menu_item_id": "i1", "restaurant_id": "r1", "restaurant_name": "Real Place", "inStock": True},
                                              {"name": "Chicken Biryani Family", "price": 520, "menu_item_id": "i2", "restaurant_id": "r1", "restaurant_name": "Real Place", "inStock": True},
                                              {"name": "Chicken Biryani", "price": 199, "menu_item_id": "i3", "restaurant_id": "r2", "restaurant_name": "Shut", "inStock": False}], "hasMore": False},
            "update_food_cart": lambda: setattr(self, "cart", args) or {"data": {"cart_id": "c1"}},
            "get_food_cart": lambda: {"data": {"cart_id": "c1", "item_count": 1 if self.cart else 0, "restaurant": {"id": "r1", "name": "Real Place"},
                                               "items": [{"menu_item_id": "i1", "quantity": 1, "final_price": 240}] if self.cart else [],
                                               "pricing": {"item_total": 240, "delivery_charge": 30, "taxes_and_charges": 14, "to_pay": 284}}},
            "place_food_order": lambda: {"orderId": "SW-9", "status": "PENDING_PAYMENT", "normalizedStatus": "pending", "upiIntentUrl": "upi://pay?x", "paasId": "p1", "cartId": "c1", "pollingIntervalInMs": 3000},
            "check_payment_status": lambda: {"status": "SUCCESS" if self.paid else "PENDING"},
            "confirm_order": lambda: {"orderId": "SW-9", "status": "CONFIRMED"},
            "track_food_order": lambda: {"orders": [{"orderId": "SW-9", "orderStatus": "OUT_FOR_DELIVERY", "etaText": "12 mins", "progressPercentage": 70}]},
        }[name]()
        return httpx.Response(200, json={"jsonrpc": "2.0", "id": msg["id"], "result": {"structuredContent": {"success": True, "data": data}, "content": [{"type": "text", "text": "summary"}]}})


@pytest.fixture
def live(monkeypatch):
    monkeypatch.setattr(llm, "PROVIDER", "none")
    fake = FakeSwiggy()
    gw = SwiggyMCP("tok", http=httpx.Client(transport=httpx.MockTransport(fake.handler)))
    return fake, gw


def test_live_args_follow_the_server_schema(live):
    fake, gw = live
    res = svc.search(gw, "chicken biryani under 300", {"addressId": "a1"})
    assert [i["menu_item_id"] for i in res["items"]] == ["i1"]  # over budget and out of stock dropped
    assert fake.calls[0] == ("search_menu", {"query": "chicken biryani", "addressId": "a1"})  # vegFilter/offset unset, unknown keys dropped
    svc.update_cart(gw, address_id="a1", restaurant_id="r1", restaurant_name="Real Place", items=[{"menu_item_id": "i1", "quantity": 1}])
    upd = next(a for n, a in fake.calls if n == "update_food_cart")
    assert upd["cartItems"] == [{"menuItemId": "i1", "qty": 1}]  # key names taken from the live schema
    assert "restaurantName" not in upd


def test_live_upi_pending_is_not_an_order_until_paid_and_confirmed(live):
    fake, gw = live
    store = MemoryStore()
    svc.update_cart(gw, address_id="a1", restaurant_id="r1", restaurant_name="Real Place", items=[{"menu_item_id": "i1", "quantity": 1}])
    cart = svc.view_cart(gw, "a1")
    o = svc.checkout(gw, store, "s" * 32, key="k1", address_id="a1", address_label="Home", payment_method="UPI", intent_app="gpay",
                     fingerprint=cart["fingerprint"], confirmed=True)
    assert o["status"] == "PENDING_PAYMENT" and o["payment"]["upiIntentUrl"].startswith("upi://") and o["to_pay"] == 284
    assert svc.refresh_status(gw, store, "s" * 32, "SW-9")["status"] == "PENDING_PAYMENT"
    assert not any(n == "confirm_order" for n, _ in fake.calls)
    fake.paid = True
    assert svc.refresh_status(gw, store, "s" * 32, "SW-9")["status"] == "CONFIRMED"
    assert ("check_payment_status", {"orderId": "SW-9", "paasId": "p1"}) in fake.calls
    assert svc.refresh_status(gw, store, "s" * 32, "SW-9")["eta"] == "12 mins"
    assert sum(1 for n, _ in fake.calls if n == "place_food_order") == 1


def test_live_timeout_is_never_retried(live, monkeypatch):
    fake, gw = live
    store = MemoryStore()
    svc.update_cart(gw, address_id="a1", restaurant_id="r1", restaurant_name="X", items=[{"menu_item_id": "i1", "quantity": 1}])
    cart = svc.view_cart(gw, "a1")
    real = gw.call

    def flaky(name, args):
        if name == "place_food_order":
            raise httpx.ReadTimeout("timed out")
        if name == "get_food_orders":
            return {"orders": []}
        return real(name, args)
    monkeypatch.setattr(gw, "call", flaky)
    o = svc.checkout(gw, store, "s" * 32, key="k2", address_id="a1", address_label="Home", payment_method="Cash", intent_app=None, fingerprint=cart["fingerprint"], confirmed=True)
    assert o["status"] == "UNKNOWN" and "Check your Swiggy app" in o["error"]
    again = svc.checkout(gw, store, "s" * 32, key="k2", address_id="a1", address_label="Home", payment_method="Cash", intent_app=None, fingerprint=cart["fingerprint"], confirmed=True)
    assert again["duplicate"] is True


def test_live_401_means_login_again():
    gw = SwiggyMCP("tok", http=httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(401, json={"error": "invalid_token"}))))
    with pytest.raises(ToolError):
        gw.call("search_menu", {"query": "x"})


def test_fit_args_refuses_missing_required():
    with pytest.raises(ToolError):
        fit_args({"properties": {"addressId": {}}, "required": ["addressId"]}, {"paymentMethod": "Cash"}, "place_food_order")


def test_oauth_pkce_and_state(monkeypatch):
    v, c = oauth.pkce_pair()
    import base64, hashlib
    assert c == base64.urlsafe_b64encode(hashlib.sha256(v.encode()).digest()).rstrip(b"=").decode() and 43 <= len(v) <= 128
    meta = {"authorization_endpoint": "https://mcp.swiggy.com/auth/authorize", "token_endpoint": "https://mcp.swiggy.com/auth/token", "registration_endpoint": "https://mcp.swiggy.com/auth/register"}
    monkeypatch.setattr(oauth, "_meta", meta)
    seen = {}

    def h(req):
        seen.setdefault(req.url.path, json.loads(req.content or b"{}"))
        if req.url.path.endswith("/register"):
            return httpx.Response(201, json={"client_id": "swiggy-mcp"})
        return httpx.Response(200, json={"access_token": "A", "refresh_token": "R", "expires_in": 432000})
    http = httpx.Client(transport=httpx.MockTransport(h))
    store, sid = MemoryStore(), "x" * 40
    url = oauth.authorize_url(store, sid, http)
    assert "code_challenge_method=S256" in url and "scope=mcp%3Atools" in url and "client_id=swiggy-mcp" in url
    state = store._s[sid]["pkce"]["state"]
    with pytest.raises(oauth.OAuthError):
        oauth.exchange(store, sid, "code", "wrong-state", http)
    oauth.authorize_url(store, sid, http)
    state = store._s[sid]["pkce"]["state"]
    assert store.sid_for_state(state) == sid
    oauth.exchange(store, sid, "code", state, http)
    assert seen["/auth/token"]["code_verifier"] and seen["/auth/token"]["grant_type"] == "authorization_code"
    assert oauth.access_token(store, sid) == "A"


def test_mongo_store_blocks_duplicate_orders_and_keeps_tokens_server_side():
    mongomock = pytest.importorskip("mongomock")
    from backend.app.services.swiggy.store import Duplicate, MongoStore
    st = MongoStore(mongomock.MongoClient().db)
    st.reserve_order("k1", {"sid": "s1", "order_id": None, "status": "PLACING"})
    with pytest.raises(Duplicate):
        st.reserve_order("k1", {"sid": "s1", "status": "PLACING"})
    st.update_order("k1", order_id="SW-1", status="CONFIRMED")
    assert st.find_order("s1", "SW-1")["status"] == "CONFIRMED" and st.find_order("s2", "SW-1") is None
    assert [o["order_id"] for o in st.orders("s1")] == ["SW-1"]
    st.save_pkce("s1", {"state": "abc", "verifier": "v", "client_id": "c", "at": 0})
    assert st.sid_for_state("abc") == "s1" and st.pop_pkce("s1")["verifier"] == "v" and st.pop_pkce("s1") is None
    st.save_tokens("s1", {"access_token": "A", "refresh_token": "R", "expires_at": 1})
    assert st.get_tokens("s1")["access_token"] == "A"
    st.delete_tokens("s1")
    assert st.get_tokens("s1") is None
