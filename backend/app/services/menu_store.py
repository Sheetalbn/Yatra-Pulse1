import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path

from backend.app.config import menu_dataset_path
from backend.app.services import cache
from backend.app.services.normalize import (
    MIN_SAMPLES, family_match, normalize_item_name, portion_of, stats,
)

_REPO_ROOT = Path(__file__).resolve().parents[3]
_DEFAULT_DATASET = _REPO_ROOT / "puducherry_city_menus.json"

_CACHE: dict = {"mtime": None, "rows": []}


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


def load_menu_rows(dataset_path: Path = _DEFAULT_DATASET) -> list[dict]:
    if os.getenv("MENU_DATASET_PATH"):
        path = Path(menu_dataset_path())
    else:
        path = Path("puducherry_city_menus.json") if Path("puducherry_city_menus.json").exists() else dataset_path
    if not path.exists():
        return []
    mtime = path.stat().st_mtime
    if _CACHE["mtime"] != (str(path), mtime):
        with path.open("r", encoding="utf-8") as f:
            _CACHE["rows"] = json.load(f)
        _CACHE["mtime"] = (str(path), mtime)
        _CACHE["file_date"] = datetime.fromtimestamp(mtime, tz=timezone.utc).date().isoformat()
    return _CACHE["rows"]


def list_all_places() -> list[dict]:
    places: dict[str, dict] = {}
    for row in load_menu_rows():
        shop_name = str(row.get("shop_name", "")).strip()
        zone = str(row.get("zone", "Puducherry")).strip()
        if not shop_name:
            continue
        place_id = _slugify(f"{zone}_{shop_name}")
        if place_id not in places:
            places[place_id] = {
                "place_id": place_id,
                "shop_name": shop_name,
                "zone": zone,
                "city": row.get("city", "Puducherry"),
                "address": row.get("address", ""),
                "lat": row.get("lat"),
                "lng": row.get("lng"),
                "rating": row.get("rating"),
                "cost_for_two": row.get("cost_for_two"),
                "cuisines": row.get("cuisines", []),
                "item_count": 0,
            }
        places[place_id]["item_count"] += 1
    return list(places.values())


def get_menu_for_place(place_id: str) -> list[dict]:
    target = _slugify(place_id)
    if not target:
        return []
    items = []
    for row in load_menu_rows():
        shop_name = str(row.get("shop_name", "")).strip()
        zone = str(row.get("zone", "Puducherry")).strip()
        slug = _slugify(f"{zone}_{shop_name}")
        shop_slug = _slugify(shop_name)
        if target in {slug, shop_slug} or target in slug:
            items.append({
                "name": row.get("item_name", ""),
                "price": row.get("price_inr"),
                "category": row.get("category", "General"),
                "is_veg": row.get("is_veg"),
                "shop_name": shop_name,
                "zone": zone,
            })
    return items


def _observed_at(row: dict) -> str:
    meta = row.get("metadata") or {}
    return str(meta.get("collected_at") or row.get("observed_at") or _CACHE.get("file_date") or "")[:10]


def dataset_version() -> tuple:
    """(path, modification time) of the menu file in use: part of every cache key."""
    load_menu_rows()
    return _CACHE["mtime"]


def benchmark_item(item_query: str, portion: str | None = None) -> dict:
    """Cached wrapper (BENCHMARK_CACHE_ENABLED): same answer as _benchmark_item, computed once per
    dish, portion and menu-file version."""
    if not cache.enabled():
        return _benchmark_item(item_query, portion)
    p = portion if portion is not None else portion_of(item_query)
    key = (dataset_version(), normalize_item_name(item_query), p)
    found = cache.benchmarks.get(key)
    if found is None:
        found = _benchmark_item(item_query, portion)
        cache.benchmarks.set(key, found)
    found["item_name"] = item_query
    return found


def _benchmark_item(item_query: str, portion: str | None = None) -> dict:
    """Price range for one dish from the menus (plan §5.3).

    Same dish first: rows whose normalised name equals the query's. Only when those are fewer than
    MIN_SAMPLES are similar dishes used (every query word appears in the name), and then the result is
    labelled match_type="family" and always indicative. Portions must agree ("Half" vs "Full",
    "6 pcs" vs "4 pcs"); a query without a portion only compares rows without one or with the
    commonest portion. Below MIN_SAMPLES there is no fair range, only the observed prices.
    """
    q_norm = normalize_item_name(item_query)
    q_portion = portion if portion is not None else portion_of(item_query)
    rows = [r for r in load_menu_rows() if isinstance(r.get("price_inr"), (int, float)) and r.get("price_inr") > 0]

    def same_portion(r):
        return portion_of(str(r.get("item_name", ""))) == q_portion

    exact = [r for r in rows if normalize_item_name(str(r.get("item_name", ""))) == q_norm and same_portion(r)]
    matches, match_type = exact, "exact"
    if len(exact) < MIN_SAMPLES:
        family = [r for r in rows if family_match(item_query, str(r.get("item_name", ""))) and same_portion(r)]
        if len(family) > len(exact):
            matches, match_type = family, "family"

    s = stats([float(r["price_inr"]) for r in matches])
    dates = sorted(d for d in (_observed_at(r) for r in matches) if d)
    base = {
        "item_name": item_query,
        "normalized_item_name": q_norm,
        "portion": q_portion or None,
        "currency": "INR",
        "match_type": match_type if matches else None,
        "sample_count": s["sample_count"],
        "sufficient": s["sufficient"],
        "indicative": s["indicative"] or match_type == "family",
        "observed_from": dates[0] if dates else None,
        "observed_to": dates[-1] if dates else None,
        "min_observed_inr": s["min"],
        "max_observed_inr": s["max"],
        "median_fair_inr": s["median"],
        # A fair range only with enough comparable prices; otherwise null (no verdict possible).
        "min_fair_inr": s["min"] if s["sufficient"] else None,
        "max_fair_inr": s["max"] if s["sufficient"] else None,
        "fair_max_inr": s["fair_max"] if s["sufficient"] else None,
        "note": None if s["sufficient"] else f"Only {s['sample_count']} comparable price(s); at least {MIN_SAMPLES} are needed for a fair range.",
        "offers": [
            {"shop_name": r.get("shop_name"), "zone": r.get("zone"), "item_name": r.get("item_name"), "price_inr": r.get("price_inr"), "observed_at": _observed_at(r) or None}
            for r in sorted(matches, key=lambda x: x["price_inr"])[:10]
        ],
    }
    return base
