"""Benchmarks for bill lines from the Puducherry menu dataset (plan §5.3).

Only the same dish counts: names are normalised (case, punctuation, order words such as "spicy")
and portions must agree ("Half" ≠ "Full", "6 pcs" ≠ "4 pcs"). The old substring match is gone:
"dosa" no longer borrows the price of "masala dosa".
Each record carries its sample size, median and date so the verdict can say how sure it is.
"""
from collections import defaultdict
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Callable

from backend.app.config import menu_dataset_path
from backend.app.services.normalize import normalize_item_name, portion_of, stats

from .schemas import ReferencePriceRecord

# Kept for callers that import it; the same words are ignored by normalize_item_name.
NOISE_TOKENS = {
    "spicy", "medium", "mild", "regular", "half", "full",
    "veg", "non veg", "non-veg", "extra", "combo",
}


def _key(name: str) -> str:
    """Normalised dish name + portion: the unit of comparison."""
    norm = normalize_item_name(name)
    portion = portion_of(name)
    return f"{norm}|{portion}" if portion else norm


def load_puducherry_benchmarks(
    json_path: str | None = None,
) -> dict[str, ReferencePriceRecord]:
    path = Path(json_path or menu_dataset_path())
    if not path.exists():
        return {}

    records = json.loads(path.read_text(encoding="utf-8"))
    file_date = datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc).date().isoformat()
    prices_by_item: dict[str, list[float]] = defaultdict(list)
    dates_by_item: dict[str, list[str]] = defaultdict(list)
    meta_by_item: dict[str, dict] = {}

    for row in records:
        name = str(row.get("item_name", "")).strip()
        price = row.get("price_inr")
        if not name or not isinstance(price, (int, float)) or price <= 0:
            continue
        key = _key(name)
        if not key or key.lower() in NOISE_TOKENS or len(key) < 3:
            continue

        prices_by_item[key].append(float(price))
        meta = row.get("metadata") or {}
        dates_by_item[key].append(str(meta.get("collected_at") or file_date)[:10])
        if key not in meta_by_item:
            meta_by_item[key] = {
                "display_name": name,
                "source_label": meta.get("source_label", "Puducherry Public Menu"),
                "data_status": meta.get("data_status", "community"),
            }

    benchmarks: dict[str, ReferencePriceRecord] = {}
    for key, prices in prices_by_item.items():
        info = meta_by_item[key]
        s = stats(prices)
        n = s["sample_count"]
        benchmarks[key] = ReferencePriceRecord(
            item_name=info["display_name"],
            min_fair_inr=s["min"],
            max_fair_inr=s["fair_max"],  # min(dearest, 1.5 × median)
            median_inr=s["median"],
            max_observed_inr=s["max"],
            sample_size=n,
            portion=portion_of(info["display_name"]) or None,
            source_label=f"Puducherry menus · {n} price{'s' if n != 1 else ''}",
            data_status=info["data_status"],
            updated_at=max(dates_by_item[key]),
        )
    return benchmarks


def build_reference_lookup(
    json_path: str | None = None,
) -> Callable[[list[str]], dict[str, ReferencePriceRecord]]:
    benchmarks = load_puducherry_benchmarks(json_path or menu_dataset_path())

    def lookup(item_names: list[str]) -> dict[str, ReferencePriceRecord]:
        """Map each given name (lower-cased, as sent) to the record for the same dish and portion."""
        matched: dict[str, ReferencePriceRecord] = {}
        for raw in item_names:
            q = raw.strip().lower()
            if not q or q in NOISE_TOKENS or len(q) < 3:
                continue
            rec = benchmarks.get(_key(raw))
            if rec is not None:
                matched[q] = rec
        return matched

    return lookup
