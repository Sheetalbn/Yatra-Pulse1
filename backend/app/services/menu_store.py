import json
import re
from pathlib import Path
from statistics import median

_REPO_ROOT = Path(__file__).resolve().parents[3]
_DEFAULT_DATASET = _REPO_ROOT / "puducherry_city_menus.json"

_CACHE: dict = {"mtime": None, "rows": []}


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")


def load_menu_rows(dataset_path: Path = _DEFAULT_DATASET) -> list[dict]:
    path = Path("puducherry_city_menus.json") if Path("puducherry_city_menus.json").exists() else dataset_path
    if not path.exists():
        return []
    mtime = path.stat().st_mtime
    if _CACHE["mtime"] != mtime:
        with path.open("r", encoding="utf-8") as f:
            _CACHE["rows"] = json.load(f)
        _CACHE["mtime"] = mtime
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


def benchmark_item(item_query: str) -> dict:
    q = item_query.strip().lower()
    matches = [
        row for row in load_menu_rows()
        if q and q in str(row.get("item_name", "")).lower() and isinstance(row.get("price_inr"), (int, float))
    ]
    prices = sorted(float(r["price_inr"]) for r in matches)
    if not prices:
        return {"item_name": item_query, "sample_count": 0, "min_fair_inr": None, "median_fair_inr": None, "max_fair_inr": None, "offers": []}
    return {
        "item_name": item_query,
        "sample_count": len(prices),
        "min_fair_inr": prices[0],
        "median_fair_inr": float(median(prices)),
        "max_fair_inr": prices[-1],
        "offers": [
            {"shop_name": r.get("shop_name"), "zone": r.get("zone"), "item_name": r.get("item_name"), "price_inr": r.get("price_inr")}
            for r in sorted(matches, key=lambda x: x["price_inr"])[:10]
        ],
    }
