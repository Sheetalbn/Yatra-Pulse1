"""Demo stand-in for the Swiggy Food MCP server (SWIGGY_MODE=mock). For local development and tests only.

Restaurants, dishes and prices here are INVENTED and named "(demo)". Every answer carries mock=true and every
order id starts with "MOCK-", so the app can never show a demo order as a real one. Shapes follow the published
tool docs (search_menu, update_food_cart, get_food_cart, place_food_order, track_food_order), so the same code
path works against the real server."""
from __future__ import annotations

import itertools
import time

from .mcp import ToolError, fit_args

R = [
    {"id": "demo-r1", "name": "Biryani Point (demo)", "area": "Demo Street", "rating": 4.3},
    {"id": "demo-r2", "name": "Coastal Kitchen (demo)", "area": "Demo Beach Road", "rating": 4.1},
    {"id": "demo-r3", "name": "Green Leaf Tiffin (demo)", "area": "Demo Market", "rating": 4.5},
]
D = [
    ("demo-i1", "demo-r1", "Chicken Biryani", 229, False, True), ("demo-i2", "demo-r1", "Mutton Biryani", 329, False, False),
    ("demo-i3", "demo-r1", "Veg Biryani", 179, True, False), ("demo-i4", "demo-r2", "Chicken Dum Biryani", 249, False, True),
    ("demo-i5", "demo-r2", "Fish Curry Meals", 199, False, False), ("demo-i6", "demo-r2", "Prawn Biryani", 299, False, False),
    ("demo-i7", "demo-r3", "Masala Dosa", 89, True, True), ("demo-i8", "demo-r3", "Paneer Biryani", 199, True, False),
    ("demo-i9", "demo-r3", "Filter Coffee", 40, True, False),
]
ADDR = [{"id": "demo-addr-1", "name": "Hotel (demo address)", "address": "12 Demo Street, Puducherry 605001", "lat": 11.9338, "lng": 79.8342}]
STEPS = ["CONFIRMED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
STEP_SECONDS = 20  # demo orders move one step every 20 s
_n = itertools.count(1001)

S = lambda props, req=(): {"type": "object", "properties": props, "required": list(req)}  # noqa: E731
LOC = {"addressId": {"type": "string"}, "latitude": {"type": "number"}, "longitude": {"type": "number"}}
SCHEMAS = {
    "get_addresses": S({}),
    "search_menu": S({"query": {"type": "string"}, **LOC, "restaurantIdOfAddedItem": {"type": "string"}, "vegFilter": {"type": "integer"}, "offset": {"type": "number"}}, ["query"]),
    "get_restaurant_menu": S({"restaurantId": {"type": "string"}, **LOC, "page": {"type": "number"}}, ["restaurantId"]),
    "update_food_cart": S({"restaurantId": {"type": "string"}, "restaurantName": {"type": "string"}, **LOC, "cutleryOptIn": {"type": "boolean"},
                           "cartItems": {"type": "array", "items": {"type": "object", "properties": {"menu_item_id": {"type": "string"}, "quantity": {"type": "integer"}, "variants": {"type": "array"}, "addons": {"type": "array"}}, "required": ["menu_item_id", "quantity"]}}},
                          ["restaurantId", "cartItems"]),
    "get_food_cart": S({"addressId": {"type": "string"}, "restaurantName": {"type": "string"}}, ["addressId"]),
    "flush_food_cart": S({}),
    "get_payment_options": S({"addressId": {"type": "string"}}),
    "place_food_order": S({"addressId": {"type": "string"}, "paymentMethod": {"type": "string"}, "intentApp": {"type": "string"}, "noteToRestaurant": {"type": "string"}}, ["addressId"]),
    "check_payment_status": S({"orderId": {"type": "string"}}, ["orderId"]),
    "confirm_order": S({"orderId": {"type": "string"}}, ["orderId"]),
    "track_food_order": S({"orderId": {"type": "string"}}),
    "get_food_orders": S({"activeOnly": {"type": "boolean"}}),
}


def _item(d):
    iid, rid, name, price, veg, best = d
    r = next(x for x in R if x["id"] == rid)
    return {"name": name, "price": price, "isVeg": veg, "menu_item_id": iid, "inStock": True, "restaurant_id": rid,
            "restaurant_name": r["name"], "rating": r["rating"], "isBestseller": best, "hasVariants": False, "hasAddons": False, "priceModel": "additive"}


class MockSwiggy:
    kind = "mock"

    def __init__(self):
        self.cart = None  # {restaurant, items: {id: qty}}
        self.orders = {}

    def tools(self):
        return SCHEMAS

    def call(self, name, args):
        if name not in SCHEMAS:
            raise ToolError(f"Swiggy does not offer the tool {name!r}")
        a = fit_args(SCHEMAS[name], args, name)
        return {**getattr(self, name)(**a), "mock": True}

    # discover
    def get_addresses(self):
        return {"addresses": ADDR}

    def search_menu(self, query, vegFilter=0, restaurantIdOfAddedItem=None, offset=0, **_):
        words = [w for w in query.lower().split() if len(w) > 2]
        hits = [_item(d) for d in D if all(w.rstrip("s") in d[2].lower() for w in words) or query.lower() in d[2].lower()]
        if vegFilter == 1:
            hits = [h for h in hits if h["isVeg"]]
        if restaurantIdOfAddedItem:
            hits = [h for h in hits if h["restaurant_id"] == restaurantIdOfAddedItem]
        return {"items": hits[int(offset):int(offset) + 10], "query": query, "totalItems": len(hits), "hasMore": len(hits) > int(offset) + 10}

    def get_restaurant_menu(self, restaurantId, **_):
        r = next((x for x in R if x["id"] == restaurantId), None)
        if not r:
            raise ToolError("Restaurant not found")
        return {"restaurant": r, "categories": [{"name": "Recommended", "items": [_item(d) for d in D if d[1] == restaurantId]}]}

    # cart
    def _cart_view(self):
        if not self.cart:
            return {"cart_id": None, "item_count": 0, "items": [], "pricing": None, "restaurant": None}
        items, total = [], 0
        for iid, qty in self.cart["items"].items():
            d = next(x for x in D if x[0] == iid)
            items.append({"menu_item_id": iid, "name": d[2], "quantity": qty, "is_veg": d[4], "final_price": d[3] * qty, "total": d[3] * qty, "in_stock": True})
            total += d[3] * qty
        delivery, taxes = 35, round(total * 0.05)
        r = next(x for x in R if x["id"] == self.cart["restaurant"])
        return {"cart_id": self.cart["id"], "item_count": sum(self.cart["items"].values()), "restaurant": {"id": r["id"], "name": r["name"], "area": r["area"], "deliverySubtitle": "30-35 mins (demo)"},
                "items": items, "pricing": {"item_total": total, "delivery_charge": delivery, "delivery_charge_strikeoff": None, "taxes_and_charges": taxes, "to_pay": total + delivery + taxes},
                "offers": {"coupon_applied": None, "coupon_discount": 0, "free_delivery_applied": False}}

    def update_food_cart(self, restaurantId, cartItems, **_):
        if not any(x["id"] == restaurantId for x in R):
            raise ToolError("Restaurant not found")
        if not self.cart or self.cart["restaurant"] != restaurantId:  # a different restaurant replaces the cart
            self.cart = {"id": f"demo-cart-{next(_n)}", "restaurant": restaurantId, "items": {}}
        for it in cartItems:
            d = next((x for x in D if x[0] == it["menu_item_id"] and x[1] == restaurantId), None)
            if not d:
                raise ToolError(f"Item {it['menu_item_id']} is not on this restaurant's menu")
            q = int(it["quantity"])
            if q <= 0:
                self.cart["items"].pop(d[0], None)
            else:
                self.cart["items"][d[0]] = q
        if not self.cart["items"]:
            self.cart = None
        return self._cart_view()

    def get_food_cart(self, addressId, **_):
        return {**self._cart_view(), "addressId": addressId, "availablePaymentMethods": ["Cash"],
                "paymentOptions": {"allMethods": [{"id": "cash", "groupName": "Cash", "displayName": "Cash on delivery (demo)", "kind": "intent", "enabled": True}]}}

    def flush_food_cart(self):
        self.cart = None
        return {"result": "cleared"}

    def get_payment_options(self, addressId=None):
        return {"allMethods": [{"id": "cash", "groupName": "Cash", "displayName": "Cash on delivery (demo)", "kind": "intent", "enabled": True}]}

    # order
    def place_food_order(self, addressId, paymentMethod="Cash", **_):
        view = self._cart_view()
        if not view["cart_id"]:
            raise ToolError("Your cart is empty")
        oid = f"MOCK-{next(_n)}"
        self.orders[oid] = {"placed": time.time(), "total": view["pricing"]["to_pay"], "restaurant": view["restaurant"]["name"]}
        self.cart = None
        return {"orderId": oid, "status": "CONFIRMED", "normalizedStatus": "success", "totalAmount": view["pricing"]["to_pay"],
                "estimatedDelivery": "30-35 mins (demo)", "items": view["items"], "paymentMethod": paymentMethod}

    def check_payment_status(self, orderId):
        return {"status": "SUCCESS", "terminal": True}

    def confirm_order(self, orderId):
        return {"orderId": orderId, "status": "CONFIRMED"}

    def track_food_order(self, orderId=None):
        out = []
        for oid, o in self.orders.items():
            if orderId and oid != orderId:
                continue
            step = min(len(STEPS) - 1, int((time.time() - o["placed"]) // STEP_SECONDS))
            out.append({"orderId": oid, "title": o["restaurant"], "orderStatus": STEPS[step], "subtitle": f"Demo order, step {step + 1} of {len(STEPS)}",
                        "etaText": None if step == len(STEPS) - 1 else f"{(len(STEPS) - 1 - step) * 10} mins (demo)", "progressPercentage": round(100 * step / (len(STEPS) - 1))})
        if orderId and not out:
            raise ToolError("Order not found")
        return {"orders": out}

    def get_food_orders(self, activeOnly=False):
        return {"orders": [{"orderId": k} for k in self.orders]}
