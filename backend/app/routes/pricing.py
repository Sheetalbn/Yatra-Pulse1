from fastapi import APIRouter, Query, Response
from backend.app.schemas.pricing import PriceCompareRequest
from backend.app.services import cache
from backend.app.services.menu_store import benchmark_item
from backend.app.services.price_comparison import compare_prices

router = APIRouter()


@router.post("/compare")
def compare(request: PriceCompareRequest):
    return compare_prices(request)


@router.get("/benchmark")
def benchmark(response: Response, item: str = Query(..., min_length=2, description="Dish name to benchmark against Puducherry menus")):
    if cache.enabled():
        # Browsers and proxies may reuse the answer for 5 minutes; menus change at most daily.
        response.headers["Cache-Control"] = "public, max-age=300"
    return benchmark_item(item)
