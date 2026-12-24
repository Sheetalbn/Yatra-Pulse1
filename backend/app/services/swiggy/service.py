"""Ordering flow on top of the Swiggy Food tools:
search (AI reads the request, Swiggy supplies every dish and price) → menu → cart → price check → explicit
confirmation → place_food_order (once per idempotency key) → UPI payment check → tracking.

Rules kept here, from Swiggy's tool docs:
- Prices, restaurants and stock come only from Swiggy's answers. The AI never adds one.
- Show `to_pay` from the cart as the total; never add up the parts ourselves.
- A cart holds one restaurant. Switching asks the user first (the old cart is replaced).
- place_food_order runs only after an explicit yes, only if the cart still matches what the user saw, and never
  twice: a repeat with the same key returns the stored order; a timeout is checked with get_food_orders, not retried.
- PENDING_PAYMENT (UPI) is not an order. It becomes one only after check_payment_status says SUCCESS and
  confirm_order succeeds.
"""
from __future__ import annotations

import hashlib
import json
import re
from typing import List, Optional

from pydantic import BaseModel, Field

from backend.app.services import llm

from . import mode
from .mcp import AuthRequired, SwiggyMCP, ToolError
from .mock import MockSwiggy
from .store import Duplicate

_mocks: dict[str, MockSwiggy] = {}


def gateway(sid: str, token: Optional[str]):
    if mode() == "mock":
        return _mocks.setdefault(sid, MockSwiggy())
    if not token:
        raise AuthRequired("Connect your Swiggy account first", status=401)
    return SwiggyMCP(token)


def loc(address_id=None, lat=None, lng=None) -> dict:
    return {"addressId": address_id} if address_id else ({"latitude": lat, "longitude": lng} if lat is not None and lng is not None else {})


# ---------------- AI-assisted search ----------------

class Wish(BaseModel):
    dish: str = Field(..., min_length=2, max_length=60)
    max_price: Optional[int] = Field(None, ge=1, le=20000)
    veg_only: bool = False
    note: Optional[str] = Field(None, max_length=80)


PARSE_PROMPT = ("Read a food order request from a traveller in India. Return the dish to search for (short, as a menu would "
                "name it), the most they want to pay per dish in rupees if they said one, and veg_only if they asked for veg. "
                "Do not invent restaurants, prices or dishes.")
WORDS_ONLY = re.compile(r"\b(find|get|order|me|some|a|an|the|please|under|below|within|less|than|upto|up|to|for|near|around|rs|inr|cheap|best|good|veg|vegetarian|pure)\b")


def parse_rules(text: str) -> Wish:
    t = text.lower()
    m = re.search(r"(?:under|below|within|less than|upto|up to|max|<)\s*(?:rs\.?|inr|₹)?\s*(\d{2,5})", t) or re.search(r"₹\s*(\d{2,5})", t)
    price = int(m.group(1)) if m else None
    veg = bool(re.search(r"\b(veg|vegetarian|pure veg)\b", t)) and not re.search(r"\bnon[- ]?veg\b", t)
    dish = re.sub(r"(?:rs\.?|inr|₹)?\s*\d{2,5}", " ", t)
    dish = re.sub(r"\bnon[- ]?veg\b", " ", dish)
    dish = re.sub(r"\s+", " ", WORDS_ONLY.sub(" ", re.sub(r"[^\w\s₹]", " ", dish))).strip()
    return Wish(dish=(dish or t.strip())[:60] or "meals", max_price=price, veg_only=veg)


def understand(text: str) -> tuple[Wish, str]:
    """→ (wish, 'ai' | 'rules'). The rule reading is the fallback and also bounds the AI: a budget the user did not
    write is dropped."""
    rules = parse_rules(text)
    try:
        w = llm.complete_json("swiggy-parse", PARSE_PROMPT, {"request": text[:200]}, Wish, "swiggy-parse-v1")
        if w.max_price and str(w.max_price) not in text.replace(",", ""):
            w.max_price = rules.max_price
        return w, "ai"
    except llm.LLMUnavailable:
        return rules, "rules"


def search(gw, text: str, where: dict, limit: int = 8) -> dict:
    wish, how = understand(text)
    items, offset = [], 0
    for _ in range(3):
        page = gw.call("search_menu", {"query": wish.dish, **where, "vegFilter": 1 if wish.veg_only else None, "offset": offset or None})
        items += page.get("items", [])
        if not page.get("hasMore") or page.get("nextOffset") is None:
            break
        offset = page["nextOffset"]
    seen, picks = set(), []
    for it in items:
        price = it.get("price")
        if it.get("inStock") is False or not isinstance(price, (int, float)) or not it.get("menu_item_id") or not it.get("restaurant_id"):
            continue
        if wish.max_price and price > wish.max_price:
            continue
        key = (it["restaurant_id"], it["menu_item_id"])
        if key not in seen:
            seen.add(key)
            picks.append(it)
    picks.sort(key=lambda it: (not it.get("isBestseller"), -(it.get("rating") or 0), it["price"]))
    picks = picks[:limit]
    return {"wish": wish.model_dump(), "understood_by": how, "items": picks, "reasons": reasons(picks, wish), "searched": len(items),
            "mock": bool(getattr(gw, "kind", "") == "mock")}


class Reason(BaseModel):
    id: str
    text: str


class Reasons(BaseModel):
    reasons: List[Reason]


def _facts(it: dict, wish: Wish) -> list[str]:
    f = [f"₹{int(it['price'])} at {it.get('restaurant_name', 'this restaurant')}"]
    if it.get("rating"):
        f.append(f"Rated {it['rating']}")
    if it.get("isBestseller"):
        f.append("A bestseller there")
    if wish.max_price:
        f.append(f"Within your ₹{wish.max_price} budget")
    if it.get("isVeg") is True:
        f.append("Veg")
    return f


def reasons(items: list, wish: Wish) -> dict:
    """One line per dish: the facts as text, or AI wording of those facts (numbers must all be in the facts)."""
    facts = {it["menu_item_id"]: _facts(it, wish) for it in items}
    out = {k: " · ".join(v) for k, v in facts.items()}
    if not items:
        return out
    try:
        r = llm.complete_json("swiggy-reasons", "For each dish write one short friendly line (max 110 characters) using only the given facts. "
                              "Do not add prices, ratings, times or claims that are not in the facts.",
                              {"dishes": [{"id": k, "name": next(i["name"] for i in items if i["menu_item_id"] == k), "facts": v} for k, v in facts.items()]},
                              Reasons, "swiggy-reasons-v1")
        for x in r.reasons:
            if x.id in facts and 0 < len(x.text) <= 120 and all(n in " ".join(facts[x.id]) for n in re.findall(r"\d+(?:\.\d+)?", x.text)):
                out[x.id] = x.text.strip()
    except llm.LLMUnavailable:
        pass
    return out


# ---------------- cart ----------------

def cart_fingerprint(cart: dict) -> str:
    """What the user agreed to: same cart, same items and quantities, same amount to pay."""
    items = sorted((str(i.get("menu_item_id")), int(i.get("quantity") or 0), i.get("final_price")) for i in cart.get("items") or [])
    raw = json.dumps([cart.get("cart_id"), (cart.get("pricing") or {}).get("to_pay"), items], sort_keys=True, default=str)
    return hashlib.sha256(raw.encode()).hexdigest()[:24]


def cart_items_payload(gw, items: list[dict]) -> list[dict]:
    """Shape cart items with the key names the live update_food_cart schema declares."""
    schema = (gw.tools().get("update_food_cart") or {}).get("properties", {}).get("cartItems", {}).get("items", {}) or {}
    props = schema.get("properties") or {}
    id_key = next((k for k in ("menu_item_id", "menuItemId", "itemId", "item_id", "id") if k in props), "menu_item_id")
    qty_key = next((k for k in props if "quant" in k.lower() or k.lower() in {"qty", "count"}), "quantity")
    out = []
    for it in items:
        row = {id_key: it["menu_item_id"], qty_key: int(it["quantity"])}
        for k in ("variants", "variantsV2", "addons"):
            if it.get(k) and (not props or k in props):
                row[k] = it[k]
        out.append(row)
    return out


def view_cart(gw, address_id: str, restaurant_name: Optional[str] = None) -> dict:
    cart = gw.call("get_food_cart", {"addressId": address_id, "restaurantName": restaurant_name})
    return {**cart, "fingerprint": cart_fingerprint(cart)}


def update_cart(gw, *, address_id, restaurant_id, restaurant_name, items, replace_ok=False) -> dict:
    current = gw.call("get_food_cart", {"addressId": address_id})
    cur_r = (current.get("restaurant") or {}).get("id")
    if current.get("item_count") and cur_r and str(cur_r) != str(restaurant_id) and not replace_ok:
        return {"needs_replace": True, "current_restaurant": (current.get("restaurant") or {}).get("name"), "fingerprint": cart_fingerprint(current)}
    gw.call("update_food_cart", {"restaurantId": restaurant_id, "restaurantName": restaurant_name, "addressId": address_id,
                                 "cartItems": cart_items_payload(gw, items)})
    return view_cart(gw, address_id, restaurant_name)


# ---------------- checkout ----------------

class CheckoutRefused(Exception):
    def __init__(self, message, *, code, cart=None):
        super().__init__(message)
        self.code, self.cart = code, cart


def checkout(gw, store, sid, *, key, address_id, address_label, payment_method, intent_app, fingerprint, confirmed, note=None) -> dict:
    existing = store.get_order(key)
    if existing:  # the same click arriving twice, or a retry: never a second order
        return {**existing, "duplicate": True}
    if confirmed is not True:
        raise CheckoutRefused("Please confirm the order first.", code="not_confirmed")
    cart = view_cart(gw, address_id)
    if not cart.get("item_count"):
        raise CheckoutRefused("Your cart is empty.", code="empty")
    if cart["fingerprint"] != fingerprint:
        raise CheckoutRefused("The cart or price changed since you checked it. Please review the new total.", code="changed", cart=cart)
    is_mock = getattr(gw, "kind", "") == "mock"
    doc = {"sid": sid, "mock": is_mock, "status": "PLACING", "restaurant": (cart.get("restaurant") or {}).get("name"),
           "items": [{"name": i.get("name"), "quantity": i.get("quantity")} for i in cart.get("items", [])],
           "to_pay": (cart.get("pricing") or {}).get("to_pay"), "address": address_label, "payment_method": payment_method,
           "address_id": address_id, "events": []}
    try:
        store.reserve_order(key, doc)
    except Duplicate:
        return {**store.get_order(key), "duplicate": True}
    try:
        res = gw.call("place_food_order", {"addressId": address_id, "paymentMethod": payment_method, "intentApp": intent_app, "noteToRestaurant": note})
    except ToolError as e:  # Swiggy answered with a clear refusal: nothing was placed
        store.update_order(key, status="FAILED", error=str(e)[:200])
        raise CheckoutRefused(str(e), code="swiggy_error") from e
    except Exception:  # timeout / network: do NOT retry; look for the order instead
        found = None
        try:
            found = (gw.call("get_food_orders", {"activeOnly": True}).get("orders") or [None])[0]
        except Exception:  # noqa: BLE001
            pass
        store.update_order(key, status="UNKNOWN", order_id=(found or {}).get("orderId"),
                           error="No clear answer from Swiggy. Check your Swiggy app before ordering again.")
        return store.get_order(key)
    pending = res.get("status") == "PENDING_PAYMENT"
    store.update_order(key, order_id=res.get("orderId"), status="PENDING_PAYMENT" if pending else (res.get("status") or "CONFIRMED"),
                       normalized=res.get("normalizedStatus"), eta=res.get("estimatedDelivery"),
                       payment={k: res.get(k) for k in ("upiIntentUrl", "bridgeUrl", "isQrFlow", "pollingIntervalInMs", "maxTimeToPollForInMs", "paasId", "transactionId", "cartId", "lat", "lng") if res.get(k) is not None} or None,
                       to_pay=res.get("totalAmount", doc["to_pay"]))
    return store.get_order(key)


def refresh_status(gw, store, sid, order_id) -> dict:
    o = store.find_order(sid, order_id)
    if not o:
        raise CheckoutRefused("Order not found.", code="not_found")
    key = o["idempotency_key"]
    if o["status"] == "PENDING_PAYMENT":
        p = o.get("payment") or {}
        args = {"orderId": order_id, "addressId": o.get("address_id"), **{k: p.get(k) for k in ("paasId", "transactionId", "cartId", "lat", "lng")}}
        st = gw.call("check_payment_status", args)
        state = str(st.get("status") or st.get("paymentStatus") or "").upper()
        if state in {"SUCCESS", "PAID", "COMPLETED"}:
            gw.call("confirm_order", args)
            store.update_order(key, status="CONFIRMED")
        elif state in {"FAILED", "FAILURE", "CANCELLED", "EXPIRED"} or st.get("terminal") is True:
            store.update_order(key, status="PAYMENT_FAILED", error=st.get("message") or "Payment did not go through. No order was placed.")
        return store.find_order(sid, order_id)
    if o["status"] in {"FAILED", "PAYMENT_FAILED", "UNKNOWN", "PLACING"}:
        return o
    t = gw.call("track_food_order", {"orderId": order_id})
    row = next((x for x in t.get("orders", []) if str(x.get("orderId")) == str(order_id)), None)
    if row:
        store.update_order(key, status=row.get("orderStatus") or o["status"], eta=row.get("etaText"), progress=row.get("progressPercentage"),
                           tracking={k: row.get(k) for k in ("title", "subtitle", "pollingDuration") if row.get(k) is not None})
    return store.find_order(sid, order_id)
