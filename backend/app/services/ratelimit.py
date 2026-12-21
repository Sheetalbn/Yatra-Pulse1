"""Tiny in-memory rate limiter (plan §3.3) for write routes until Redis is added.
Per client IP, sliding window. One process only: with several workers, move this to Redis."""
from collections import defaultdict, deque
import threading
import time

from fastapi import HTTPException, Request

_hits: dict[str, deque] = defaultdict(deque)
_lock = threading.Lock()


def limit(name: str, max_calls: int, per_seconds: int):
    def dependency(request: Request):
        ip = request.client.host if request.client else "unknown"
        key = f"{name}:{ip}"
        now = time.monotonic()
        with _lock:
            q = _hits[key]
            while q and now - q[0] > per_seconds:
                q.popleft()
            if len(q) >= max_calls:
                raise HTTPException(status_code=429, detail="Too many requests. Try again in a little while.")
            q.append(now)
    return dependency


def reset():
    with _lock:
        _hits.clear()
