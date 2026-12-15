from backend.app.schemas.pricing import PriceCompareRequest
from backend.app.services.price_comparison import compare_prices

def test_compare_prices_returns_lowest():
    request = PriceCompareRequest(item_name="Coffee", prices=[120, 90, 100])
    result = compare_prices(request)
    assert result["lowest_price"] == 90
