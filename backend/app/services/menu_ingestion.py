def normalize_menu_item(raw_item: dict) -> dict:
    """Normalize a scraped or submitted menu item."""
    return {
        "name": str(raw_item.get("name", "")).strip(),
        "price": raw_item.get("price"),
        "description": str(raw_item.get("description", "")).strip(),
    }
