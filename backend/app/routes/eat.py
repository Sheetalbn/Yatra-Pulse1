from fastapi import APIRouter, HTTPException, Query

from backend.app.services import indiarestros as ir

router = APIRouter()


def _on():
    if not ir.enabled():
        raise HTTPException(status_code=404, detail="Not Found")


@router.get("/restaurants")
def restaurants(city: str = Query(..., max_length=40), limit: int = Query(20, ge=1, le=40)):
    """Restaurants in one city that have a menu (IndiaRestros). Restaurants without menus are left out."""
    _on()
    try:
        return ir.restaurants_with_menus(city, limit)
    except ValueError:
        raise HTTPException(status_code=422, detail="Unknown city") from None


@router.get("/dishes")
def dishes(q: str = Query(..., min_length=2, max_length=60), city: str = Query(..., max_length=40)):
    """Where one dish is served in one city, cheapest first."""
    _on()
    try:
        return ir.dish_search(q, city)
    except ValueError:
        raise HTTPException(status_code=422, detail="Bad query") from None
