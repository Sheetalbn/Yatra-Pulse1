"""A small MCP client for Swiggy Food: JSON-RPC 2.0 over Streamable HTTP (stateless JSON mode, one POST per call,
Bearer token on every request), as documented at https://mcp.swiggy.com/builders/docs/reference/protocol/.

Tool names and argument names are never guessed: tools/list gives each tool's inputSchema, and every call is
checked against it (unknown keys are dropped, missing required keys stop the call before it is sent)."""
from __future__ import annotations

import itertools
import json
import time

import httpx

from . import FOOD_URL

PROTOCOL = "2025-06-18"
_ids = itertools.count(1)


class ToolError(Exception):
    def __init__(self, message, *, status=None, payload=None):
        super().__init__(message)
        self.status, self.payload = status, payload


class AuthRequired(ToolError):
    pass


def unwrap(sc):
    """structuredContent → its data. Swiggy wraps results as { success, data } and the cart as data.data."""
    d = sc
    for _ in range(3):
        if isinstance(d, dict) and "data" in d and isinstance(d["data"], (dict, list)) and set(d) <= {"success", "data", "message", "error", "mock"}:
            d = d["data"]
        else:
            break
    return d


def fit_args(schema: dict | None, args: dict, tool: str) -> dict:
    """Keep only the keys the tool declares; refuse when a required one is missing."""
    clean = {k: v for k, v in args.items() if v is not None}
    if not schema:
        return clean
    props = schema.get("properties") or {}
    if props:
        clean = {k: v for k, v in clean.items() if k in props}
    missing = [k for k in schema.get("required", []) if k not in clean]
    if missing:
        raise ToolError(f"{tool}: missing {', '.join(missing)}")
    return clean


class SwiggyMCP:
    kind = "live"

    def __init__(self, token: str, http: httpx.Client | None = None, url: str = FOOD_URL):
        self.token, self.url = token, url
        self.http = http or httpx.Client(timeout=30)
        self._tools: dict | None = None
        self._tools_at = 0.0

    def _rpc(self, method: str, params: dict | None = None):
        body = {"jsonrpc": "2.0", "id": next(_ids), "method": method, **({"params": params} if params is not None else {})}
        r = self.http.post(self.url, json=body, headers={
            "Authorization": f"Bearer {self.token}", "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream", "MCP-Protocol-Version": PROTOCOL})
        if r.status_code == 401:
            raise AuthRequired("Swiggy login expired", status=401)
        if r.status_code == 429:
            raise ToolError("Swiggy is busy. Please try again shortly.", status=429)
        r.raise_for_status()
        text = r.text.strip()
        if text.startswith("event:") or text.startswith("data:"):  # SSE framing, if the server chooses it
            text = next((ln[5:].strip() for ln in text.splitlines() if ln.startswith("data:")), "{}")
        msg = json.loads(text)
        if "error" in msg:
            raise ToolError(msg["error"].get("message", "Swiggy error"), payload=msg["error"])
        return msg.get("result", {})

    def tools(self) -> dict:
        if self._tools is None or time.time() - self._tools_at > 600:
            out, cursor = {}, None
            for _ in range(10):
                res = self._rpc("tools/list", {"cursor": cursor} if cursor else {})
                for t in res.get("tools", []):
                    out[t["name"]] = t.get("inputSchema") or {}
                cursor = res.get("nextCursor")
                if not cursor:
                    break
            self._tools, self._tools_at = out, time.time()
        return self._tools

    def call(self, name: str, args: dict):
        tools = self.tools()
        if name not in tools:
            raise ToolError(f"Swiggy does not offer the tool {name!r}")
        res = self._rpc("tools/call", {"name": name, "arguments": fit_args(tools[name], args, name)})
        sc = res.get("structuredContent")
        if res.get("isError") or (isinstance(sc, dict) and sc.get("success") is False):
            text = " ".join(c.get("text", "") for c in res.get("content", []) if isinstance(c, dict)).strip()
            raise ToolError(text or (sc or {}).get("message") or f"{name} failed", payload=sc)
        return unwrap(sc if sc is not None else {})
