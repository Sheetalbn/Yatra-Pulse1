"""IndiaRestros (https://indiarestros.com) for the "Eat" guide. Behind EAT_GUIDE_ENABLED (default off).

IndiaRestros is a free public restaurant API: reads need no key, 120 requests a minute per IP. Their terms
ask us to credit the restaurant's IndiaRestros page and the data source, and not to resell contact details
in bulk, so we keep no phone numbers here and every restaurant carries its source link and date.

What we call (all GET, no key). Checked against live answers on 24 Dec 2026 (API v1.2.0), recorded in
tests/fixtures/indiarestros_live.json:
  /api/v1/dishes?q=<staple>&city=<city>&limit=50     to find restaurants that have menus
  /api/v1/restaurants/<id>                           name, area, address, cuisines, cost for two, menu size
  /api/v1/restaurants/<id>/menu                      sections with rupee prices and veg marks, source and date
We never call /api/v1/restaurants?... : IndiaRestros' robots.txt disallows that path for every client.

Rules kept here:
- Only restaurants that have a menu are returned: at least MIN_PRICED_DISHES dishes with a real rupee price.
  Restaurants without a menu are left out (product decision, 24 Dec 2026).
- A price we cannot read stays None ("Not known"); it never becomes 0.
- Answers are cached (6 h by default); one city costs at most about 50 calls, and a local guard stops at
  CALLS_PER_MINUTE (below their 120) so a burst never hits their limit.
- Every restaurant carries its IndiaRestros page and the menu's own source and date (their attribution rule).
- Any network or format problem gives an empty, clearly labelled answer, never another city's data.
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

CALLS_PER_MINUTE = 100
STAPLES = ("meals", "dosa", "biryani", "parotta", "coffee", "fried rice", "pizza", "idli")
SITE = "https://indiarestros.com"

_cache = TTLCache(256)
_calls: list[float] = []


class RateGuard(Exception):
    """We stopped ourselves before reaching IndiaRestros' limit."""


def _spend() -> None:
    import time
    now = time.monotonic()
    _calls[:] = [t for t in _calls if now - t < 60]
    if len(_calls) >= CALLS_PER_MINUTE:
        raise RateGuard()
    _calls.append(now)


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

    if path == "/restaurants":  # robots.txt: Disallow /api/v1/restaurants?
        raise ValueError("path not allowed")
    _spend()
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
        v = _first(v, "v", "inr", "amount", "value", "price")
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
        v = _first(v, "v", "value", "name", "text")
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
    url = _text(_first(obj, "url", "restaurant_url", "page_url", "indiarestros_url", "link", "permalink")) or None
    path = _text(_first(obj, "path", "r_path"))
    if not url and path.startswith("/r/"):
        url = SITE + path
    if url and not url.startswith(SITE + "/"):
        url = None
    rid = _text(_first(obj, "id", "restaurant_id", "irr_id"))
    if not url and rid:
        url = f"https://indiarestros.com/r/{rid}"
    src = obj.get("source") if isinstance(obj.get("source"), dict) else {}
    as_of = _text(_first(obj, "observed_at", "observed_on", "updated", "updated_at", "as_of")) or _text(_first(src, "observed_at", "as_of")) or None
    return url, (as_of[:10] if as_of else None)


def _slug(v) -> str:
    return re.sub(r"[^a-z]+", "-", str(v or "").lower()).strip("-")


def parse_restaurant(obj: dict, city: str) -> dict | None:
    if not isinstance(obj, dict):
        return None
    rid = _text(_first(obj, "id", "rid", "restaurant_id", "irr_id"))
    name = _text(_first(obj, "name", "r_name", "restaurant_name", "title"))
    if not rid or not name or not RESTAURANT_ID.match(rid):
        return None
    addr0 = obj.get("address") if isinstance(obj.get("address"), dict) else {}
    own_city = _first(obj, "city_slug", "city") or addr0.get("city")
    if own_city and _slug(own_city) != _slug(city):  # never mix cities
        return None
    cuisines = _first(obj, "cuisine_labels", "cuisines", "cuisine")
    if isinstance(cuisines, str):
        cuisines = [c.strip() for c in cuisines.split(",") if c.strip()]
    addr = obj.get("address") if isinstance(obj.get("address"), dict) else {}
    loc = obj.get("location") if isinstance(obj.get("location"), dict) else obj
    lat, lng = _first(loc, "lat", "latitude"), _first(loc, "lng", "lon", "longitude")
    geo = obj.get("geo") if isinstance(obj.get("geo"), dict) else {}
    if (lat is None or lng is None) and isinstance(geo.get("coordinates"), list) and len(geo["coordinates"]) == 2:
        lng, lat = geo["coordinates"]
    url, as_of = _source(obj)
    address = _text(addr.get("street")) if addr else _text(_first(obj, "address", "full_address")) or _text(_first(loc, "address"))
    return {
        "id": rid, "name": name[:120], "city": city,
        "area": _text(_first(obj, "area", "locality", "neighbourhood", "neighborhood")) or _text(addr.get("locality")) or _text(_first(loc, "area", "locality")) or None,
        "address": address[:200] or None,
        "lat": lat, "lng": lng,
        "cuisines": [_text(c).replace("-", " ").title() if "-" in _text(c) else _text(c) for c in (cuisines or []) if _text(c)][:6],
        "cost_for_two": _price(_first(obj, "cost_for_two", "cost_for_two_inr", "price_for_two")),
        "source_label": SOURCE_LABEL, "source_url": url, "as_of": as_of,
        "verification": "unverified",
        "order": order_info(obj),
    }


ORDER_APPS = {"zomato": "zomato.com", "swiggy": "swiggy.com", "magicpin": "magicpin.in", "eatsure": "eatsure.com"}


def order_info(obj: dict) -> dict:
    """The restaurant's own pages on food apps (from its listing sources) and the services it offers.
    Only https links on each app's own domain are kept; a service the listing doesn't state stays None."""
    from urllib.parse import urlparse

    links: dict[str, str] = {}
    for src in obj.get("sources") or []:
        if not isinstance(src, dict):
            continue
        app, url = _text(src.get("src")).lower(), _text(src.get("url"))
        host = ORDER_APPS.get(app)
        try:
            u = urlparse(url)
        except ValueError:
            continue
        if not host or u.scheme != "https" or not (u.hostname == host or (u.hostname or "").endswith("." + host)):
            continue
        if app == "swiggy" and u.path.rstrip("/").endswith("/dineout"):
            links.setdefault("swiggy_dineout", url)
            continue
        links.setdefault(app, url)
    if "swiggy" not in links and "swiggy_dineout" in links:
        links["swiggy"] = links["swiggy_dineout"]
    svc = obj.get("service") if isinstance(obj.get("service"), dict) else {}
    service = {k: (svc.get(k) if isinstance(svc.get(k), bool) else None) for k in ("delivery", "takeaway", "dine_in")}
    return {"links": links, "service": service}


def menu_source(payload: Any) -> dict | None:
    """The menu's own origin, as IndiaRestros reports it (for example Zomato, with its page and date)."""
    if not isinstance(payload, dict):
        return None
    label = _text(payload.get("source"))
    if not label:
        return None
    url = _text(payload.get("source_url")) or None
    if url and not url.startswith("https://"):
        url = None
    when = _text(payload.get("updated"))[:10] or None
    page = _text(payload.get("url")) or None
    return {"label": label.title() if label.islower() else label, "url": url, "as_of": when,
            "via": SOURCE_LABEL, "via_url": page if page and page.startswith(SITE + "/") else None}


def menu_size(detail: Any) -> int | None:
    m = detail.get("menu") if isinstance(detail, dict) else None
    try:
        return int(m.get("items")) if isinstance(m, dict) and m.get("items") is not None else None
    except (TypeError, ValueError):
        return None


def priced(dishes: list[dict]) -> int:
    return sum(1 for d in dishes if d.get("price") is not None)


# ---- public ------------------------------------------------------------------------------------

def check_city(city: str) -> str:
    c = (city or "").strip().lower()
    if not CITY.match(c):
        raise ValueError("bad city")
    return c


def _dish_rows(payload: Any) -> list[dict]:
    return [r for r in _items(payload, "dishes") if isinstance(r, dict)]


def _row_restaurant(row: dict) -> dict:
    if isinstance(row.get("restaurant"), dict):
        return row["restaurant"]
    return {"id": _first(row, "rid", "restaurant_id"), "name": _first(row, "r_name", "restaurant_name"),
            "locality": _first(row, "locality", "area"), "city": row.get("city"),
            "url": _first(row, "restaurant_url"), "path": row.get("r_path"), "observed_at": row.get("observed_at")}


def restaurants_with_menus(city: str, limit: int = 20) -> dict:
    """Restaurants in one city that have a menu, each with its dishes. Never mixes cities."""
    city = check_city(city)
    limit = max(1, min(int(limit), 40))
    key = ("eat", city, limit)
    hit = _cache.get(key)
    if hit is not None:
        return hit
    out = {"city": city, "source_label": SOURCE_LABEL, "source_url": SITE,
           "items": [], "checked": 0, "left_out_without_menu": 0, "status": "ok"}
    ids: list[str] = []
    reached = False
    for staple in STAPLES:
        if len(ids) >= limit:
            break
        try:
            rows = _dish_rows(http_get("/dishes", {"q": staple, "city": city, "limit": 50}))
            reached = True
        except Exception:  # noqa: BLE001 - try the next staple; all failing means "unavailable"
            continue
        for row in rows:
            r = parse_restaurant(_row_restaurant(row), city)
            if r and r["id"] not in ids:
                ids.append(r["id"])
    if not reached:
        out["status"] = "unavailable"
        return out
    for rid in ids[:limit]:
        try:
            detail = http_get(f"/restaurants/{rid}", {})
        except Exception:  # noqa: BLE001
            out["status"] = "partial"
            continue
        r = parse_restaurant(detail, city)
        if not r:
            continue
        out["checked"] += 1
        size = menu_size(detail)
        dishes, src = [], None
        if size is None or size >= MIN_PRICED_DISHES:
            try:
                payload = http_get(f"/restaurants/{rid}/menu", {})
                dishes, src = parse_menu(payload), menu_source(payload)
            except Exception:  # noqa: BLE001 - this restaurant's menu could not be read: leave it out
                out["status"] = "partial"
        if priced(dishes) < MIN_PRICED_DISHES:
            out["left_out_without_menu"] += 1
            continue
        out["items"].append({**r, "dishes": dishes, "menu_source": src})
    if out["items"] or out["status"] == "ok":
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
        raw = _dish_rows(http_get("/dishes", {"q": q, "city": city, "limit": 50}))
    except Exception:  # noqa: BLE001
        out["status"] = "unavailable"
        return out
    for obj in raw:
        price = _price(_first(obj, "price_inr", "price", "amount"))
        r = parse_restaurant(_row_restaurant(obj), city)
        name = _text(_first(obj, "dish_name", "item_name", "name"))
        if price is None or not r or not name:
            continue
        out["items"].append({"dish": name[:120], "price": price, "veg": _veg(_first(obj, "veg", "is_veg", "diet")), "restaurant": r})
    out["items"].sort(key=lambda x: (x["price"], x["restaurant"]["name"]))
    _cache.set(key, out, _ttl())
    return out


def clear_cache() -> None:
    _cache.clear()
    _calls.clear()
