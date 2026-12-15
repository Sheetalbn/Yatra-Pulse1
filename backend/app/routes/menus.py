from fastapi import APIRouter
from backend.app.services.menu_store import get_menu_for_place

router = APIRouter()


@router.get("/{place_id}")
def get_menu(place_id: str):
    items = get_menu_for_place(place_id)
    return {"place_id": place_id, "count": len(items), "items": items}
