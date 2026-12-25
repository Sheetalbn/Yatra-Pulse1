"""Swiggy Food ordering routes (SWIGGY_MODE: off | mock | live; default off → 404).

The browser sends an opaque session id (X-Swiggy-Session: 32+ url-safe characters it generated). Swiggy tokens
are stored server-side against it (MongoDB, or memory) and are never sent to the browser.
"""
from __future__ import annotations

import re
import uuid
from typing import List, Optional

from fastapi import APIRouter, Header, HTTPException, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field

from backend.app.services import swiggy
from backend.app.services.swiggy import oauth
from backend.app.services.swiggy import service as svc
from backend.app.services.swiggy.mcp import AuthRequired, ToolError
from backend.app.services.swiggy.store import get_store

router = APIRouter()
SID = re.compile(r"^[A-Za-z0-9_-]{32,128}$")


def _on():
    if swiggy.mode() == "off":
        raise HTTPException(404, "Not found")


def _sid(x_swiggy_session: Optional[str]) -> str:
    if not x_swiggy_session or not SID.match(x_swiggy_session):
        raise HTTPException(400, "Missing or malformed X-Swiggy-Session")
    return x_swiggy_session


def _gw(sid: str):
    store = get_store()
    token = oauth.access_token(store, sid) if swiggy.mode() == "live" else None
    try:
        return svc.gateway(sid, token)
    except AuthRequired as e:
        raise HTTPException(401, str(e)) from e


def _run(fn):
    try:
        return fn()
    except AuthRequired as e:
        raise HTTPException(401, "Your Swiggy login has expired. Please connect again.") from e
    except svc.CheckoutRefused as e:
        raise HTTPException(409, {"code": e.code, "message": str(e), "cart": e.cart}) from e
    except ToolError as e:
        raise HTTPException(429 if e.status == 429 else 502, str(e)) from e


@router.get("/status")
def status(x_swiggy_session: Optional[str] = Header(None)):
    _on()
    store = get_store()
    connected = swiggy.mode() == "mock" or bool(x_swiggy_session and SID.match(x_swiggy_session) and store.get_tokens(x_swiggy_session))
    return {"mode": swiggy.mode(), "connected": connected, "storage": store.kind,
            "label": "Demo mode: invented restaurants, not real orders" if swiggy.mode() == "mock" else "Swiggy (real orders)"}


@router.get("/connect")
def connect(x_swiggy_session: Optional[str] = Header(None)):
    _on()
    if swiggy.mode() != "live":
        raise HTTPException(400, "Login is only needed in live mode")
    return {"authorize_url": oauth.authorize_url(get_store(), _sid(x_swiggy_session))}


@router.get("/callback")
def callback(code: str = Query(..., max_length=2000), state: str = Query(..., max_length=200)):
    _on()
    store = get_store()
    sid = store.sid_for_state(state)
    ok = "connected"
    try:
        if not sid:
            raise oauth.OAuthError("unknown state")
        oauth.exchange(store, sid, code, state)
    except Exception:  # noqa: BLE001 - never echo token errors to the browser
        ok = "failed"
    return RedirectResponse(f"{swiggy.FRONTEND_URL}/?swiggy={ok}#eat", status_code=302)


@router.post("/disconnect")
def disconnect(x_swiggy_session: Optional[str] = Header(None)):
    _on()
    get_store().delete_tokens(_sid(x_swiggy_session))
    return {"connected": False}


@router.get("/addresses")
def addresses(x_swiggy_session: Optional[str] = Header(None)):
    _on()
    gw = _gw(_sid(x_swiggy_session))
    return _run(lambda: gw.call("get_addresses", {}))


class SearchIn(BaseModel):
    query: str = Field(..., min_length=2, max_length=200)
    address_id: Optional[str] = Field(None, max_length=120)
    lat: Optional[float] = None
    lng: Optional[float] = None


@router.post("/search")
def search(body: SearchIn, x_swiggy_session: Optional[str] = Header(None)):
    _on()
    gw = _gw(_sid(x_swiggy_session))
    where = svc.loc(body.address_id, body.lat, body.lng)
    if not where:
        raise HTTPException(422, "Choose a delivery address first")
    return _run(lambda: svc.search(gw, body.query, where))


@router.get("/menu")
def menu(restaurant_id: str = Query(..., max_length=120), address_id: Optional[str] = Query(None, max_length=120),
         x_swiggy_session: Optional[str] = Header(None)):
    _on()
    gw = _gw(_sid(x_swiggy_session))
    return _run(lambda: gw.call("get_restaurant_menu", {"restaurantId": restaurant_id, **svc.loc(address_id)}))


class CartItem(BaseModel):
    menu_item_id: str = Field(..., max_length=120)
    quantity: int = Field(..., ge=0, le=20)
    variants: Optional[list] = None
    variantsV2: Optional[list] = None
    addons: Optional[list] = None


class CartIn(BaseModel):
    address_id: str = Field(..., max_length=120)
    restaurant_id: str = Field(..., max_length=120)
    restaurant_name: Optional[str] = Field(None, max_length=160)
    items: List[CartItem] = Field(..., min_length=1, max_length=30)
    replace_ok: bool = False


@router.get("/cart")
def get_cart(address_id: str = Query(..., max_length=120), x_swiggy_session: Optional[str] = Header(None)):
    _on()
    gw = _gw(_sid(x_swiggy_session))
    return _run(lambda: svc.view_cart(gw, address_id))


@router.post("/cart")
def post_cart(body: CartIn, x_swiggy_session: Optional[str] = Header(None)):
    _on()
    gw = _gw(_sid(x_swiggy_session))
    return _run(lambda: svc.update_cart(gw, address_id=body.address_id, restaurant_id=body.restaurant_id, restaurant_name=body.restaurant_name,
                                        items=[i.model_dump(exclude_none=True) for i in body.items], replace_ok=body.replace_ok))


@router.get("/payment-options")
def payment_options(address_id: str = Query(..., max_length=120), x_swiggy_session: Optional[str] = Header(None)):
    _on()
    gw = _gw(_sid(x_swiggy_session))
    return _run(lambda: gw.call("get_payment_options", {"addressId": address_id}))


class CheckoutIn(BaseModel):
    idempotency_key: str = Field(..., min_length=8, max_length=80)
    address_id: str = Field(..., max_length=120)
    address_label: str = Field(..., max_length=300)
    payment_method: str = Field(..., max_length=40)
    intent_app: Optional[str] = Field(None, max_length=80)
    cart_fingerprint: str = Field(..., max_length=64)
    confirmed: bool
    note_to_restaurant: Optional[str] = Field(None, max_length=200)


@router.post("/checkout")
def checkout(body: CheckoutIn, x_swiggy_session: Optional[str] = Header(None)):
    _on()
    sid = _sid(x_swiggy_session)
    gw = _gw(sid)
    key = f"{sid[:16]}:{body.idempotency_key}"
    return _run(lambda: svc.checkout(gw, get_store(), sid, key=key, address_id=body.address_id, address_label=body.address_label,
                                     payment_method=body.payment_method, intent_app=body.intent_app, fingerprint=body.cart_fingerprint,
                                     confirmed=body.confirmed, note=body.note_to_restaurant))


@router.get("/orders")
def orders(x_swiggy_session: Optional[str] = Header(None)):
    _on()
    return {"orders": get_store().orders(_sid(x_swiggy_session))}


@router.get("/orders/{order_id}")
def order_status(order_id: str, x_swiggy_session: Optional[str] = Header(None)):
    _on()
    sid = _sid(x_swiggy_session)
    gw = _gw(sid)
    return _run(lambda: svc.refresh_status(gw, get_store(), sid, order_id))


def new_key() -> str:  # for tests
    return uuid.uuid4().hex
