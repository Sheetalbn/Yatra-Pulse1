"""Tamil Nadu item 1: region packs behind REGIONS_ENABLED (default off)."""
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.services import regions

ROOT = Path(__file__).resolve().parents[1] / "regions"
PLANNED = []   # every region is surveyed now (places only outside Puducherry)
PIPELINE = ["chennai", "thanjavur", "coimbatore", "yercaud", "courtallam"]   # built by frontend/scripts/region_pipeline.py
ALL = ["puducherry", "mahabalipuram", "madurai", "rameswaram", "kanyakumari", "ooty", "kodaikanal", *PIPELINE]
client = TestClient(app)


@pytest.fixture
def on(monkeypatch):
    monkeypatch.setenv("REGIONS_ENABLED", "true")
    yield


# ---- packs -------------------------------------------------------------------------

def test_index_lists_twelve_packs_with_puducherry_default():
    idx = regions.index()
    ids = [r["id"] for r in idx["regions"]]
    assert idx["default_region"] == "puducherry"
    assert sorted(ids) == sorted(ALL)
    assert len(ids) == 12


def test_every_pack_matches_json_schema():
    jsonschema = pytest.importorskip("jsonschema")
    schema = json.loads((ROOT / "schema" / "region-pack.schema.json").read_text(encoding="utf-8"))
    for rid in ALL:
        pack = json.loads((ROOT / rid / "region.json").read_text(encoding="utf-8"))
        jsonschema.validate(pack, schema)


def test_only_puducherry_is_live_and_planned_packs_hold_no_data():
    for rid in PLANNED:
        pack = regions.get_pack(rid)
        assert pack["status"] == "planned"
        assert pack["transport"] is None and pack["booking"] is None
        for name in regions.DATASETS:
            assert pack["datasets"][name]["provenance"]["verification"] == "not_known", (rid, name)
    assert regions.get_pack("puducherry")["status"] == "live"


import pytest


@pytest.mark.parametrize("rid", ["mahabalipuram", "madurai", "rameswaram", "kanyakumari", "ooty", "kodaikanal", *PIPELINE])
def test_places_only_regions_are_live(rid):
    pack = regions.get_pack(rid)
    assert pack["status"] == "live" and pack["datasets"]["places"]["status"] == "available"
    assert pack["datasets"]["places"]["provenance"]["source"]
    for name in regions.DATASETS:
        if name != "places":
            assert pack["datasets"][name]["provenance"]["verification"] == "not_known", name
    assert pack["transport"]["status"] == "not_known"


def test_every_record_has_source_date_and_verification():
    for rid in ALL:
        pack = regions.get_pack(rid)
        blocks = [pack["map"]["provenance"]] + [d["provenance"] for d in pack["datasets"].values()]
        for p in blocks:
            assert p["as_of"] and p["verification"] in regions.VERIFICATIONS
            # A source is required whenever there is data; "not_known" records have none by definition.
            assert p["source"] or p["verification"] == "not_known", (rid, p)


def test_map_centres_come_from_wikidata_and_sit_inside_bounds():
    for rid in ALL[1:]:
        m = regions.get_pack(rid)["map"]
        assert "wikidata.org" in (m["provenance"]["source_url"] or "")
        (s, w), (n, e) = m["bounds"]
        assert s < m["center"]["lat"] < n and w < m["center"]["lng"] < e


def test_validator_rejects_a_planned_pack_that_borrows_data():
    pack = json.loads(json.dumps(regions.get_pack("chennai")))   # made into a planned pack with no data, then given some
    pack["status"], pack["transport"] = "planned", None
    for d in pack["datasets"].values():
        d.update(status="not_known"); d["provenance"].update(verification="not_known", source=None, source_url=None, licence=None)
    assert not [e for e in regions.validate_pack(pack) if "planned region has data" in e]
    pack["datasets"]["menus"]["provenance"]["verification"] = "unverified"
    assert "planned region has data for menus" in regions.validate_pack(pack)


def test_adding_a_region_needs_only_a_folder(tmp_path, monkeypatch):
    """A new region is data, not code: copy the folder, list it, and it loads."""
    import shutil
    shutil.copytree(ROOT, tmp_path / "regions")
    idx = json.loads((tmp_path / "regions/index.json").read_text(encoding="utf-8"))
    pack = json.loads((tmp_path / "regions/yercaud/region.json").read_text(encoding="utf-8"))
    pack["id"], pack["name"] = "testville", "Testville"
    (tmp_path / "regions/testville").mkdir()
    (tmp_path / "regions/testville/region.json").write_text(json.dumps(pack), encoding="utf-8")
    idx["regions"].append({**idx["regions"][-1], "id": "testville", "name": "Testville"})
    (tmp_path / "regions/index.json").write_text(json.dumps(idx), encoding="utf-8")
    monkeypatch.setenv("REGIONS_DIR", str(tmp_path / "regions"))
    monkeypatch.setenv("REGIONS_ENABLED", "true")
    regions.reload()
    try:
        assert regions.get_pack("testville")["name"] == "Testville"
        assert client.get("/api/places/", params={"region": "testville"}).json()["count"] == 0
    finally:
        monkeypatch.delenv("REGIONS_DIR")
        regions.reload()


# ---- flag off: nothing changes ----------------------------------------------------

def test_flag_off_hides_region_routes():
    assert client.get("/api/regions/").status_code == 404
    assert client.get("/api/regions/puducherry").status_code == 404


def test_flag_off_rejects_other_regions_but_accepts_puducherry():
    assert client.get("/api/places/", params={"region": "chennai"}).status_code == 404
    assert client.get("/api/places/", params={"region": "puducherry"}).status_code == 200


@pytest.mark.parametrize("flag", ["false", "true"])
def test_puducherry_answers_are_byte_identical(monkeypatch, flag):
    monkeypatch.setenv("REGIONS_ENABLED", flag)
    for path, params in [("/api/places/", {}), ("/api/pricing/benchmark", {"item": "biryani"}),
                         ("/api/menus/" + _some_place_id(), {})]:
        plain = client.get(path, params=params)
        explicit = client.get(path, params={**params, "region": "puducherry"})
        assert plain.status_code == 200
        assert plain.content == explicit.content, path


def _some_place_id() -> str:
    items = client.get("/api/places/").json()["items"]
    return str(items[0].get("place_id") or items[0].get("id"))


# ---- flag on ------------------------------------------------------------------------

def test_list_regions(on):
    r = client.get("/api/regions/")
    assert r.status_code == 200
    body = r.json()
    assert body["count"] == 12 and body["default_region"] == "puducherry"
    chennai = next(i for i in body["items"] if i["id"] == "chennai")
    assert chennai["status"] == "live" and chennai["coverage"]["places"] != "not_known"
    assert {v for k, v in chennai["coverage"].items() if k != "places"} == {"not_known"}


def test_get_region_and_unknown(on):
    assert client.get("/api/regions/madurai").json()["name"] == "Madurai"
    assert client.get("/api/regions/atlantis").status_code == 404
    assert client.get("/api/places/", params={"region": "atlantis"}).status_code == 404
    assert client.get("/api/places/", params={"region": "../etc"}).status_code == 404


def test_other_regions_never_fall_back_to_puducherry(on):
    for rid in ALL[1:]:   # their places are bundled with the app; the API never lends them Puducherry's database
        places = client.get("/api/places/", params={"region": rid}).json()
        assert places["count"] == 0 and places["items"] == [] and places["verification"] == "not_known", rid

    pid = _some_place_id()
    menu = client.get(f"/api/menus/{pid}", params={"region": "chennai"}).json()
    assert menu["count"] == 0 and menu["items"] == []

    pdy = client.get("/api/pricing/benchmark", params={"item": "biryani"}).json()
    b = client.get("/api/pricing/benchmark", params={"item": "biryani", "region": "chennai"}).json()
    assert pdy["sample_count"] > 0  # Puducherry has data for this dish …
    assert b["sample_count"] == 0 and b["offers"] == []  # … Chennai does not borrow it
    assert b["median_fair_inr"] is None and b["fair_max_inr"] is None
    assert b["note"].startswith("Not known")
    assert set(pdy) <= set(b)  # same keys the app already reads


def test_scan_pay_planned_region_uses_no_references(on, monkeypatch):
    import scan_pay.router as sp
    seen = {}

    def fake(image_bytes, mime_type, reference_lookup, is_peak_or_premium):
        seen["refs"] = reference_lookup(["biryani"])
        raise ValueError("stop")

    monkeypatch.setattr(sp, "process_scan_and_pay", fake)
    files = {"file": ("b.jpg", b"\xff\xd8\xff", "image/jpeg")}
    r = client.post("/api/scan-pay/analyze", files=files, data={"region": "chennai"})
    assert r.status_code == 400 and seen["refs"] == {}
    r = client.post("/api/scan-pay/analyze", files=files, data={"region": "atlantis"})
    assert r.status_code == 404
