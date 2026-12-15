from collections import defaultdict
import json
from pathlib import Path
from typing import Callable

from .schemas import ReferencePriceRecord

NOISE_TOKENS = {
    "spicy", "medium", "mild", "regular", "half", "full",
    "veg", "non veg", "non-veg", "extra", "combo",
}


def load_puducherry_benchmarks(
    json_path: str = "puducherry_city_menus.json",
) -> dict[str, ReferencePriceRecord]:
    path = Path(json_path)
    if not path.exists():
        return {}

    records = json.loads(path.read_text(encoding="utf-8"))
    prices_by_item: dict[str, list[float]] = defaultdict(list)
    meta_by_item: dict[str, dict] = {}

    for row in records:
        name = str(row.get("item_name", "")).strip()
        price = row.get("price_inr")
        if not name or price is None:
            continue
        key = name.lower()
        if key in NOISE_TOKENS or len(key) < 3:
            continue

        prices_by_item[key].append(float(price))
        if key not in meta_by_item:
            meta = row.get("metadata", {})
            meta_by_item[key] = {
                "display_name": name,
                "source_label": meta.get("source_label", "Puducherry Public Menu"),
                "data_status": meta.get("data_status", "community"),
            }

    benchmarks: dict[str, ReferencePriceRecord] = {}
    for key, prices in prices_by_item.items():
        info = meta_by_item[key]
        benchmarks[key] = ReferencePriceRecord(
            item_name=info["display_name"],
            min_fair_inr=min(prices),
            max_fair_inr=max(prices),
            source_label=info["source_label"],
            data_status=info["data_status"],
        )
    return benchmarks


def build_reference_lookup(
    json_path: str = "puducherry_city_menus.json",
) -> Callable[[list[str]], dict[str, ReferencePriceRecord]]:
    benchmarks = load_puducherry_benchmarks(json_path)

    def lookup(item_names: list[str]) -> dict[str, ReferencePriceRecord]:
        matched: dict[str, ReferencePriceRecord] = {}
        for raw in item_names:
            q = raw.strip().lower()
            if not q or q in NOISE_TOKENS or len(q) < 3:
                continue
            if q in benchmarks:
                matched[q] = benchmarks[q]
                continue
            if len(q) >= 6:
                for bench_key, rec in benchmarks.items():
                    if len(bench_key) >= 6 and (q in bench_key or bench_key in q):
                        matched[q] = rec
                        break
        return matched

    return lookup
