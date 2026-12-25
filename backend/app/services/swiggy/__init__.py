"""Swiggy Food ordering through the official Swiggy MCP server (https://mcp.swiggy.com/builders/).

SWIGGY_MODE (default "off"):
  off   the routes answer 404
  mock  a built-in demo server with invented restaurants. Every answer says mock=true, order ids start with
        "MOCK-", and the app labels it "Demo mode: not a real order". Nothing reaches Swiggy.
  live  the real Swiggy Food MCP server (OAuth 2.1 + PKCE login per user). Real money, real orders.
"""
import os

MCP_BASE = os.getenv("SWIGGY_MCP_BASE", "https://mcp.swiggy.com")
FOOD_URL = f"{MCP_BASE}/food"
REDIRECT_URI = os.getenv("SWIGGY_REDIRECT_URI", "http://localhost:8000/api/swiggy/callback")
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")


def mode() -> str:
    m = os.getenv("SWIGGY_MODE", "off").strip().lower()
    return m if m in {"off", "mock", "live"} else "off"
