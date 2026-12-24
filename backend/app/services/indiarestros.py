"""IndiaRestros (https://indiarestros.com) for the "Eat" guide. Behind EAT_GUIDE_ENABLED (default off).

IndiaRestros is a free public restaurant API: reads need no key, 120 requests a minute per IP. Their terms
ask us to credit the restaurant's IndiaRestros page and the data source, and not to resell contact details
in bulk, so we keep no phone numbers here and every restaurant carries its source link and date.

What we call (all GET, no key):
  /api/v1/restaurants?city=<city>&limit=<n>
  /api/v1/restaurants/<id>/menu
  /api/v1/dishes?q=<dish>&city=<city>

Rules kept here:
- Only restaurants that have a menu are returned: at least MIN_PRICED_DISHES dishes with a real rupee price.
  Restaurants without a menu are left out (product decision, 24 Dec 2026).
- A price we cannot read stays None ("Not known"); it never becomes 0.
- Answers are cached (6 h by default) so one city costs about 21 calls, well inside 120 a minute.
- Any network or format problem gives an empty, clearly labelled answer, never another city's data.

NOTE: the field names below follow IndiaRestros' published description (permanent IRR- ids, area, cuisines,
cost for two, menus with rupee prices and veg marks, a source and observed date per fact). They have not yet
been checked against a live response from this network; `parse_*` accepts the common variants and drops
anything it cannot read. Check against https://indiarestros.com/openapi.json before turning the flag on.
"""
from __future__ import annotations

import os
import re
from typing import Any, Callable

from backend.app.services.cache import TTLCache

BASE_URL = "https://indiarestros.com/api/v1"
SOURCE_LABEL = "IndiaRestros"
MIN_PRICED_DISHES = 3
CITY = re.compile(r"^[a-z][a-z -]{1,40}$")
RESTAURANT_ID = re.compile(r"^[A-Za-z0-9_-]{1,80}$")

_cache = TTLCache(256)


def enabled() -> bool:
    return os.getenv("EAT_GUIDE_ENABLED", "false").strip().lower() in {"1", "true", "yes", "on"}


def _ttl() -> int:
    try:
        return max(60, int(os.getenv("INDIARESTROS_CACHE_TTL", "21600")))
    except ValueError:
        return 21600


def _base() -> str:
    return os.getenv("INDIARESTROS_BASE_URL", BASE_URL).rstrip("/")


def _default_get(path: str, params: dict) -> Any:
    import httpx

    r = httpx.get(f"{_base()}{path}", params=params, timeout=8.0,
                  headers={"User-Agent": "YatraPulse/1.0 (travel guide; contact via GitHub Sheetalbn/Yatra-Pulse1)",
                           "Accept": "application/json"})
    r.raise_for_status()
    return r.json()


# Tests replace this with a fake; nothing else should.
http_get: Callable[[str, dict], Any] = _default_get


# ---- parsing (defensive: unknown shape → dropped, never guessed) ----------------------------------

def _first(obj: dict, *names):
    for n in names:
        v = obj.get(n) if isinstance(obj, dict) else None
        if v not in (None, "", []):
            return v
    return None


def _items(payload: Any, *names) -> list:
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for n in (*names, "results", "data", "items"):
            v = payload.get(n)
            if isinstance(v, list):
                return v
            if isinstance(v, dict):  # {"data": {"restaurants": [...]}}
                inner = _items(v, *names)
                if inner:
                    return inner
    return []


def _price(v) -> int | None:
    if isinstance(v, dict):
        v = _first(v, "inr", "amount", "value", "price")
    if isinstance(v, str):
        v = re.sub(r"[^\d.]", "", v) or None
    try:
        n = float(v)
    except (TypeError, ValueError):
        return None
    return round(n) if 0 < n < 100000 else None


def _veg(v) -> bool | None:
    if isinstance(v, bool):
        return v
    t = str(v or "").strip().lower().replace("-", "_").replace(" ", "_")
    if t in {"veg", "vegetarian", "true", "v"}:
        return True
    if t in {"non_veg", "nonveg", "non_vegetarian", "egg", "false", "nv"}:
        return False
    return None


def _text(v) -> str:
    if isinstance(v, dict):
        v = _first(v, "value", "name", "text")
    return str(v).strip() if v not in (None, "") else ""


def parse_menu(payload: Any) -> list[dict]:
    """Menu → [{name, price|None, veg|None, category}]. Accepts flat items or sections with items."""
    dishes: list[dict] = []
    seen: set[str] = set()

    def add(item: dict, category: str):
        name = _text(_first(item, "name", "item_name", "dish", "title"))
        if not name or name.lower() in seen:
            return
        seen.add(name.lower())
        dishes.append({
            "name": name[:120],
            "price": _price(_first(item, "price_inr", "price", "rupees", "amount")),
            "veg": _veg(_first(item, "veg", "is_veg", "diet", "veg_mark", "food_type")),
            "category": _text(_first(item, "category", "section")) or category,
        })

    menu = payload.get("menu", payload) if isinstance(payload, dict) else payload
    for entry in _items(menu, "sections", "categories", "items", "dishes", "menu"):
        if not isinstance(entry, dict):
            continue
        inner = _items(entry, "items", "dishes")
        if inner:
            cat = _text(_first(entry, "name", "title", "section", "category"))
            for it in inner:
                if isinstance(it, dict):
                    add(it, cat)
        else:
            add(entry, "")
    return dishes


def _source(obj: dict) -> tuple[str | None, str | None]:
    url = _text(_first(obj, "url", "page_url", "indiarestros_url", "link", "permalink")) or None
    if url and not url.startswith("https://"):
        url = None
    rid = _text(_first(obj, "id", "restaurant_id", "irr_id"))
    if not url and rid:
        url = f"https://indiarestros.com/r/{rid}"
    src = obj.get("source") if isinstance(obj.get("source"), dict) else {}
    as_of = _text(_first(obj, "observed_at", "observed_on", "updated_at", "as_of")) or _text(_first(src, "observed_at", "as_of")) or None
    return url, (as_of[:10] if as_of else None)


def parse_restaurant(obj: dict, city: str) -> dict | None:
    if not isinstance(obj, dict):
        return None
    rid = _text(_first(obj, "id", "restaurant_id", "irr_id"))
    name = _text(_first(obj, "name", "restaurant_name", "title"))
    if not rid or not name or not RESTAURANT_ID.match(rid):
        return None
    cuisines = _first(obj, "cuisines", "cuisine")
    if isinstance(cuisines, str):
        cuisines = [c.strip() for c in cuisines.split(",") if c.strip()]
    loc = obj.get("location") if isinstance(obj.get("location"), dict) else obj
    url, as_of = _source(obj)
    return {
        "id": rid, "name": name[:120], "city": city,
        "area": _text(_first(obj, "area", "locality", "neighbourhood", "neighborhood")) or _text(_first(loc, "area", "locality")) or None,
        "address": _text(_first(obj, "address", "full_address")) or _text(_first(loc, "address")) or None,
        "lat": _first(loc, "lat", "latitude"), "lng": _first(loc, "lng", "lon", "longitude"),
        "cuisines": [_text(c) for c in (cuisines or []) if _text(c)][:6],
        "cost_for_two": _price(_first(obj, "cost_for_two", "cost_for_two_inr", "price_for_two")),
        "source_label": SOURCE_LABEL, "source_url": url, "as_of": as_of,
        "verification": "unverified",
    }


def priced(dishes: list[dict]) -> int:
    return sum(1 for d in dishes if d.get("price") is not None)


# ---- public ------------------------------------------------------------------------------------

def check_city(city: str) -> str:
    c = (city or "").strip().lower()
    if not CITY.match(c):
        raise ValueError("bad city")
    return c


def restaurants_with_menus(city: str, limit: int = 20) -> dict:
    """Restaurants in one city that have a menu, each with its dishes. Never mixes cities."""
    city = check_city(city)
    limit = max(1, min(int(limit), 40))
    key = ("eat", city, limit)
    hit = _cache.get(key)
    if hit is not None:
        return hit
    out = {"city": city, "source_label": SOURCE_LABEL, "source_url": "https://indiarestros.com",
           "items": [], "checked": 0, "left_out_without_menu": 0, "status": "ok"}
    try:
        raw = _items(http_get("/restaurants", {"city": city, "limit": limit}), "restaurants")
    except Exception:  # noqa: BLE001 - network, HTTP or JSON problem: say so, show nothing
        out["status"] = "unavailable"
        return out
    for obj in raw[:limit]:
        r = parse_restaurant(obj, city)
        if not r:
            continue
        out["checked"] += 1
        try:
            dishes = parse_menu(http_get(f"/restaurants/{r['id']}/menu", {}))
        except Exception:  # noqa: BLE001 - this restaurant's menu could not be read: leave it out
            dishes = []
        if priced(dishes) < MIN_PRICED_DISHES:
            out["left_out_without_menu"] += 1
            continue
        out["items"].append({**r, "dishes": dishes})
    _cache.set(key, out, _ttl())
    return out


def dish_search(q: str, city: str) -> dict:
    """Where one dish is served in one city, cheapest first. Unpriced rows are dropped."""
    city = check_city(city)
    q = re.sub(r"\s+", " ", (q or "").strip())[:60]
    if len(q) < 2:
        raise ValueError("bad query")
    key = ("dish", city, q.lower())
    hit = _cache.get(key)
    if hit is not None:
        return hit
    out = {"city": city, "q": q, "source_label": SOURCE_LABEL, "items": [], "status": "ok"}
    try:
        raw = _items(http_get("/dishes", {"q": q, "city": city}), "dishes")
    except Exception:  # noqa: BLE001
        out["status"] = "unavailable"
        return out
    for obj in raw:
        if not isinstance(obj, dict):
            continue
        price = _price(_first(obj, "price_inr", "price", "amount"))
        if isinstance(obj.get("restaurant"), dict):
            rest = obj["restaurant"]
        else:  # flat row: restaurant fields sit beside the dish
            rest = {"id": obj.get("restaurant_id"), "name": obj.get("restaurant_name"),
                    "area": _first(obj, "area", "locality"), "url": _first(obj, "restaurant_url", "url"),
                    "observed_at": obj.get("observed_at")}
        r = parse_restaurant(rest, city)
        name = _text(_first(obj, "dish_name", "item_name", "name"))
        if price is None or not r or not name:
            continue
        out["items"].append({"dish": name[:120], "price": price, "veg": _veg(_first(obj, "veg", "is_veg", "diet")), "restaurant": r})
    out["items"].sort(key=lambda x: (x["price"], x["restaurant"]["name"]))
    _cache.set(key, out, _ttl())
    return out


def clear_cache() -> None:
    _cache.clear()
