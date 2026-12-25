from fastapi import APIRouter, Query, Response
from backend.app.schemas.pricing import PriceCompareRequest
from backend.app.services import cache, regions
from backend.app.services.menu_store import benchmark_item
from backend.app.services.price_comparison import compare_prices

router = APIRouter()


@router.post("/compare")
def compare(request: PriceCompareRequest):
    return compare_prices(request)


@router.get("/benchmark")
def benchmark(response: Response, item: str = Query(..., min_length=2, description="Dish name to benchmark against Puducherry menus"),
              region: str | None = Query(None, description="Region pack id; default puducherry")):
    rid = regions.resolve(region)
    if not regions.has_db_data(rid):
        # No menus surveyed there: never fall back to another region's prices.
        return regions.not_known_benchmark(item, rid)
    if cache.enabled():
        # Browsers and proxies may reuse the answer for 5 minutes; menus change at most daily.
        response.headers["Cache-Control"] = "public, max-age=300"
    return benchmark_item(item)
