from fastapi import APIRouter, Query
from backend.app.schemas.pricing import PriceCompareRequest
from backend.app.services.menu_store import benchmark_item
from backend.app.services.price_comparison import compare_prices

router = APIRouter()


@router.post("/compare")
def compare(request: PriceCompareRequest):
    return compare_prices(request)


@router.get("/benchmark")
def benchmark(item: str = Query(..., min_length=2, description="Dish name to benchmark against Puducherry menus")):
    return benchmark_item(item)
