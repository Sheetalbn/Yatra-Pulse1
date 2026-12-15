def compare_prices(request):
    values = request.prices
    if not values:
        return {"item_name": request.item_name, "lowest_price": None, "prices": []}
    return {
        "item_name": request.item_name,
        "lowest_price": min(values),
        "prices": values,
    }
