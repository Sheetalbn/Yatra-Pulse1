from fastapi import APIRouter, Query

from backend.app.services import regions
from backend.app.services.menu_store import list_all_places

router = APIRouter()


@router.get("/")
def list_places(region: str | None = Query(None, description="Region pack id; default puducherry")):
    if not regions.has_db_data(regions.resolve(region)):
        return {"count": 0, "items": [], "region": region, "verification": "not_known"}
    items = list_all_places()
    return {"count": len(items), "items": items}
