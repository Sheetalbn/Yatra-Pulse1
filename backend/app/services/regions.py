"""Region packs (Tamil Nadu item 1), behind REGIONS_ENABLED (default off).

Packs live in the repo-root ``regions/`` folder, one ``<id>/region.json`` per destination,
listed in ``regions/index.json``. Every dataset carries its source, date and verification.

Rules kept here, not in the routes:
- Puducherry is the default region. Asking for it (or for no region) takes the exact
  code path used before region packs existed, so its answers are byte-identical.
- A region that is only planned has no data of its own. It answers with empty lists and
  ``"Not known"``; it never borrows Puducherry's (or any other region's) data.
- An unknown region id is a 404. With the flag off, only Puducherry is accepted.
"""
from __future__ import annotations

import json
import os
import re
from functools import lru_cache
from pathlib import Path

from fastapi import HTTPException

DEFAULT_REGION = "puducherry"
VERIFICATIONS = {"verified", "community", "unverified", "sample", "not_known"}
DATASETS = (
    "places", "facilities", "menus", "benchmarks", "tariffs", "transport",
    "bus_routes", "areas", "accessibility", "barriers", "community", "climate",
)
_ID = re.compile(r"^[a-z][a-z0-9_-]{1,40}$")
NOT_KNOWN = "Not known"


def enabled() -> bool:
    return os.getenv("REGIONS_ENABLED", "false").strip().lower() in {"1", "true", "yes", "on"}


def regions_dir() -> Path:
    env = os.getenv("REGIONS_DIR")
    if env:
        return Path(env)
    return Path(__file__).resolve().parents[3] / "regions"


def _provenance_ok(p: object) -> bool:
    return isinstance(p, dict) and p.get("verification") in VERIFICATIONS and "source" in p and "as_of" in p


def validate_pack(pack: dict) -> list[str]:
    """Light structural checks; the full JSON Schema is regions/schema/region-pack.schema.json."""
    errs: list[str] = []
    for key in ("schema_version", "pack_version", "id", "name", "status", "map", "datasets", "languages"):
        if key not in pack:
            errs.append(f"missing {key}")
    if errs:
        return errs
    if not _ID.match(pack["id"]):
        errs.append("bad id")
    if pack["status"] not in {"live", "planned"}:
        errs.append("bad status")
    m = pack["map"]
    (s, w), (n, e) = m["bounds"]
    lat, lng = m["center"]["lat"], m["center"]["lng"]
    if not (s < lat < n and w < lng < e):
        errs.append("map centre outside bounds")
    if not _provenance_ok(m.get("provenance")):
        errs.append("map without provenance")
    for name in DATASETS:
        ds = pack["datasets"].get(name)
        if not isinstance(ds, dict) or not _provenance_ok(ds.get("provenance")):
            errs.append(f"dataset {name} without provenance")
    if pack["status"] == "planned":
        for name in DATASETS:
            if pack["datasets"][name]["provenance"]["verification"] != "not_known":
                errs.append(f"planned region has data for {name}")
    return errs


@lru_cache(maxsize=1)
def _load() -> tuple[dict, dict]:
    root = regions_dir()
    index = json.loads((root / "index.json").read_text(encoding="utf-8"))
    packs: dict[str, dict] = {}
    for entry in index["regions"]:
        rid = entry["id"]
        if not _ID.match(rid):
            raise ValueError(f"bad region id {rid!r}")
        pack = json.loads((root / rid / "region.json").read_text(encoding="utf-8"))
        errs = validate_pack(pack)
        if pack.get("id") != rid:
            errs.append("id does not match index")
        if errs:
            raise ValueError(f"region pack {rid}: {', '.join(errs)}")
        packs[rid] = pack
    if index.get("default_region") != DEFAULT_REGION or DEFAULT_REGION not in packs:
        raise ValueError("index must default to puducherry")
    return index, packs


def reload() -> None:
    _load.cache_clear()


def index() -> dict:
    return _load()[0]


def get_pack(region_id: str) -> dict | None:
    return _load()[1].get(region_id)


def summary(pack: dict) -> dict:
    return {
        "id": pack["id"],
        "name": pack["name"],
        "status": pack["status"],
        "kind": pack.get("kind"),
        "district": pack.get("district"),
        "state": pack.get("state"),
        "pack_version": pack["pack_version"],
        "map": {k: pack["map"][k] for k in ("center", "zoom", "bounds")},
        "coverage": {name: pack["datasets"][name]["provenance"]["verification"] for name in DATASETS},
    }


def resolve(region: str | None) -> str:
    """The region a request is for. None / puducherry → puducherry (unchanged behaviour).

    Raises 404 for an unknown id, or for any other region while the flag is off.
    """
    if region is None or region == DEFAULT_REGION:
        return DEFAULT_REGION
    if not enabled() or not _ID.match(region) or get_pack(region) is None:
        raise HTTPException(status_code=404, detail="Unknown region")
    return region


def is_planned(region_id: str) -> bool:
    pack = get_pack(region_id)
    return bool(pack) and pack["status"] != "live"


def has_db_data(region_id: str) -> bool:
    """Only Puducherry's places, menus and prices live in this backend's database. Every other region's places are
    bundled with the app (its pack says where), so the API answers "nothing here" for it and never lends it Puducherry's."""
    return region_id == DEFAULT_REGION


def not_known_benchmark(item: str, region_id: str) -> dict:
    """Same keys as a Puducherry benchmark, with nothing filled in: no data, so no range."""
    return {
        "item_name": item, "normalized_item_name": None, "portion": None, "currency": "INR",
        "match_type": None, "sample_count": 0, "sufficient": False, "indicative": True,
        "observed_from": None, "observed_to": None,
        "min_observed_inr": None, "max_observed_inr": None, "median_fair_inr": None,
        "min_fair_inr": None, "max_fair_inr": None, "fair_max_inr": None,
        "note": f"{NOT_KNOWN}: no menus have been surveyed in {get_pack(region_id)['name']} yet.",
        "offers": [], "region": region_id, "verification": "not_known",
    }
