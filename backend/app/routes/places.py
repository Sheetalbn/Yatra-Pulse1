from fastapi import APIRouter
from backend.app.services.menu_store import list_all_places

router = APIRouter()


@router.get("/")
def list_places():
    items = list_all_places()
    return {"count": len(items), "items": items}
