from fastapi import APIRouter
from backend.app.schemas.pricing import PriceCompareRequest
from backend.app.services.price_comparison import compare_prices

router = APIRouter()

@router.post("/compare")
def compare(request: PriceCompareRequest):
    return compare_prices(request)
