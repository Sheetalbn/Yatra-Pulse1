from fastapi import APIRouter

router = APIRouter()

@router.get("/{place_id}")
def get_menu(place_id: str):
    return {"place_id": place_id, "items": []}
