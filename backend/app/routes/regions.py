from fastapi import APIRouter, HTTPException

from backend.app.services import regions

router = APIRouter()


def _require_enabled() -> None:
    if not regions.enabled():
        raise HTTPException(status_code=404, detail="Not Found")


@router.get("/")
def list_regions():
    _require_enabled()
    idx = regions.index()
    items = [regions.summary(regions.get_pack(r["id"])) for r in idx["regions"]]
    return {"schema_version": idx["schema_version"], "updated_at": idx["updated_at"],
            "default_region": idx["default_region"], "count": len(items), "items": items}


@router.get("/{region_id}")
def get_region(region_id: str):
    _require_enabled()
    pack = regions.get_pack(region_id)
    if pack is None:
        raise HTTPException(status_code=404, detail="Unknown region")
    return pack
