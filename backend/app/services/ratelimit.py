"""Rate limiting (improvement 1; plan §3.3).

Two layers:
  • limit(name, max_calls, per_seconds): a FastAPI dependency on single routes (menu upload,
    corrections, access summary). Always on, as in v1.24.
  • RateLimitMiddleware: a limit on EVERY endpoint, stricter tiers for bill scan and summaries.
    Behind the flag RATE_LIMITS_ENABLED (default off).

Counters live in Redis when REDIS_URL is set and reachable (shared by every worker and server),
otherwise in this process's memory. If Redis fails mid-run, the limiter falls back to memory and
tries Redis again after 30 seconds, so a Redis outage never takes the API down.

Clients are identified by IP address (there are no backend user accounts yet). Behind a proxy
(Render, Nginx), set TRUST_PROXY_HEADERS=1 so the first X-Forwarded-For address is used; never
set it when the server is reachable directly, or anyone could fake their address.

Every 429 answer has a Retry-After header (seconds) and a JSON body
{"detail": "...", "retry_after": N, "limit": "..."} that the app shows as a friendly countdown.
"""
from __future__ import annotations

from collections import defaultdict, deque
from dataclasses import dataclass
import logging
import math
import os
import threading
import time

from fastapi import HTTPException, Request
from starlette.responses import JSONResponse

log = logging.getLogger("yatra.ratelimit")

FRIENDLY = "Lots of requests right now. Please wait a moment and try again."
EXPOSED_HEADERS = ["Retry-After", "X-RateLimit-Limit", "X-RateLimit-Remaining"]


def _flag(name: str) -> bool:
    return os.getenv(name, "").strip().lower() in {"1", "true", "yes", "on"}


@dataclass
class Decision:
    allowed: bool
    remaining: int
    retry_after: int  # seconds until a call is allowed again (0 when allowed)


# ------------------------------------------------------------------ backends

class MemoryBackend:
    """Sliding window per key, in this process only."""
    name = "memory"

    def __init__(self):
        self._hits: dict[str, deque] = defaultdict(deque)
        self._lock = threading.Lock()

    def hit(self, key: str, max_calls: int, per_seconds: int) -> Decision:
        now = time.monotonic()
        with self._lock:
            q = self._hits[key]
            while q and now - q[0] >= per_seconds:
                q.popleft()
            if len(q) >= max_calls:
                return Decision(False, 0, max(1, math.ceil(per_seconds - (now - q[0]))))
            q.append(now)
            return Decision(True, max_calls - len(q), 0)

    def reset(self):
        with self._lock:
            self._hits.clear()


class RedisBackend:
    """Fixed window per key in Redis: INCR + EXPIRE in one round trip, shared by all workers."""
    name = "redis"

    def __init__(self, client):
        self.r = client

    def hit(self, key: str, max_calls: int, per_seconds: int) -> Decision:
        now = time.time()
        window = int(now // per_seconds)
        k = f"rl:{key}:{per_seconds}:{window}"
        pipe = self.r.pipeline()
        pipe.incr(k)
        pipe.expire(k, per_seconds + 1)
        count = int(pipe.execute()[0])
        if count > max_calls:
            return Decision(False, 0, max(1, math.ceil((window + 1) * per_seconds - now)))
        return Decision(True, max_calls - count, 0)

    def reset(self):
        for k in self.r.scan_iter("rl:*"):
            self.r.delete(k)


_memory = MemoryBackend()
_redis: RedisBackend | None = None
_redis_retry_at = 0.0
_state_lock = threading.Lock()


def _connect_redis() -> RedisBackend | None:
    url = os.getenv("REDIS_URL", "").strip()
    if not url:
        return None
    try:
        import redis  # optional dependency
        client = redis.Redis.from_url(url, socket_timeout=0.5, socket_connect_timeout=0.5)
        client.ping()
        return RedisBackend(client)
    except Exception as e:  # not installed, wrong URL, down
        log.warning("rate limiter: Redis unavailable (%s); using memory", type(e).__name__)
        return None


def use_redis_client(client) -> None:
    """Tests and app start-up can hand in a ready Redis client (e.g. fakeredis)."""
    global _redis, _redis_retry_at
    with _state_lock:
        _redis = RedisBackend(client) if client is not None else None
        _redis_retry_at = float("inf") if client is None else 0.0


def backend_name() -> str:
    return _redis.name if _redis else _memory.name


def hit(key: str, max_calls: int, per_seconds: int) -> Decision:
    """Count one call. Redis when available, memory otherwise (and after any Redis error)."""
    global _redis, _redis_retry_at
    if _redis is None and time.monotonic() >= _redis_retry_at:
        with _state_lock:
            if _redis is None and time.monotonic() >= _redis_retry_at:
                _redis = _connect_redis()
                _redis_retry_at = time.monotonic() + 30
    if _redis is not None:
        try:
            return _redis.hit(key, max_calls, per_seconds)
        except Exception as e:
            log.warning("rate limiter: Redis error (%s); falling back to memory for 30 s", type(e).__name__)
            with _state_lock:
                _redis = None
                _redis_retry_at = time.monotonic() + 30
    return _memory.hit(key, max_calls, per_seconds)


def reset() -> None:
    _memory.reset()
    if _redis is not None:
        try:
            _redis.reset()
        except Exception:
            pass


# ------------------------------------------------------------- client identity

def client_key(request: Request) -> str:
    if _flag("TRUST_PROXY_HEADERS"):
        fwd = request.headers.get("x-forwarded-for", "")
        first = fwd.split(",")[0].strip()
        if first:
            return first[:64]
    return request.client.host if request.client else "unknown"


def too_many(decision: Decision, max_calls: int, per_seconds: int) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content={"detail": FRIENDLY, "retry_after": decision.retry_after, "limit": f"{max_calls} per {_span(per_seconds)}"},
        headers={"Retry-After": str(decision.retry_after), "X-RateLimit-Limit": str(max_calls), "X-RateLimit-Remaining": "0"},
    )


def _span(seconds: int) -> str:
    return {60: "minute", 3600: "hour", 86400: "day"}.get(seconds, f"{seconds} seconds")


# --------------------------------------------------- per-route dependency (v1.24)

def limit(name: str, max_calls: int, per_seconds: int):
    """Dependency for one route. Always on (kept from v1.24), now with Retry-After and shared storage."""
    def dependency(request: Request):
        d = hit(f"{name}:{client_key(request)}", max_calls, per_seconds)
        if not d.allowed:
            raise HTTPException(status_code=429, detail=FRIENDLY,
                                headers={"Retry-After": str(d.retry_after), "X-RateLimit-Limit": str(max_calls), "X-RateLimit-Remaining": "0"})
    return dependency


# ----------------------------------------------------------- global middleware

def parse_rules(raw: str) -> list[tuple[int, int]]:
    """'3/60,10/3600' → [(3, 60), (10, 3600)]. Raises ValueError on anything else."""
    out = []
    for part in raw.split(","):
        n, s = (int(x) for x in part.strip().split("/"))
        if n <= 0 or s <= 0:
            raise ValueError(part)
        out.append((n, s))
    if not out:
        raise ValueError(raw)
    return out


def _rules(env_name: str, default: str) -> list[tuple[int, int]]:
    """Rules from the environment; a bad value is logged and the default used."""
    raw = os.getenv(env_name)
    if raw:
        try:
            return parse_rules(raw)
        except ValueError:
            log.warning("rate limiter: ignoring bad %s=%r", env_name, raw)
    return parse_rules(default)


def tiers() -> list[tuple[str, str, list[tuple[int, int]]]]:
    """(name, path prefix, rules), most specific first. Read at call time so settings can change in tests."""
    return [
        ("scan", "/api/scan-pay/analyze", _rules("RATE_LIMIT_SCAN", "3/60,10/3600")),
        ("summary", "/api/access/summary", _rules("RATE_LIMIT_SUMMARY", "10/60,30/3600")),
        ("ingest", "/api/menus/ingest", _rules("RATE_LIMIT_INGEST", "10/3600")),
        ("default", "/", _rules("RATE_LIMIT_DEFAULT", "120/60")),
    ]


EXEMPT = ("/health", "/health/limits", "/api/scan-pay/health", "/docs", "/redoc", "/openapi.json")


class RateLimitMiddleware:
    """Plain ASGI middleware: limits every HTTP request by client. Exempt: health checks, API docs
    and CORS preflight (OPTIONS). Install it inside CORSMiddleware so 429 answers carry CORS headers."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        request = Request(scope)
        path = request.url.path
        if request.method == "OPTIONS" or path in EXEMPT or path.startswith("/docs"):
            return await self.app(scope, receive, send)
        who = client_key(request)
        tier, rules = next((n, r) for n, prefix, r in tiers() if path.startswith(prefix))
        remaining = None
        for max_calls, per in rules:
            d = hit(f"mw:{tier}:{per}:{who}", max_calls, per)
            if not d.allowed:
                return await too_many(d, max_calls, per)(scope, receive, send)
            remaining = d.remaining if remaining is None else min(remaining, d.remaining)

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                names = {k.lower() for k, _ in headers}
                if b"x-ratelimit-limit" not in names:
                    headers.append((b"x-ratelimit-limit", str(rules[0][0]).encode()))
                    headers.append((b"x-ratelimit-remaining", str(remaining).encode()))
                message = {**message, "headers": headers}
            await send(message)

        return await self.app(scope, receive, send_with_headers)


def enabled() -> bool:
    return _flag("RATE_LIMITS_ENABLED")
