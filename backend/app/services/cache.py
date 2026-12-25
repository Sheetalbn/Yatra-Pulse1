"""Small time-limited cache (improvement 1) for answers that only change when the menu file changes,
such as price benchmarks. Behind the flag BENCHMARK_CACHE_ENABLED (default off).

Keys always include the dataset version (file path + modification time), so the daily menu
update invalidates everything at once; the TTL is a safety net. One process only; values are
copied on the way in and out so callers can never change a cached answer."""
from __future__ import annotations

from collections import OrderedDict
import copy
import os
import threading
import time


def enabled() -> bool:
    return os.getenv("BENCHMARK_CACHE_ENABLED", "").strip().lower() in {"1", "true", "yes", "on"}


def ttl_seconds() -> int:
    try:
        return max(1, int(os.getenv("BENCHMARK_CACHE_TTL", "600")))
    except ValueError:
        return 600


class TTLCache:
    def __init__(self, max_items: int = 1000):
        self.max_items = max_items
        self._data: OrderedDict = OrderedDict()
        self._lock = threading.Lock()
        self.hits = 0
        self.misses = 0

    def get(self, key):
        with self._lock:
            item = self._data.get(key)
            if item is None or item[0] < time.monotonic():
                self._data.pop(key, None)
                self.misses += 1
                return None
            self._data.move_to_end(key)
            self.hits += 1
            return copy.deepcopy(item[1])

    def set(self, key, value, ttl: int | None = None):
        with self._lock:
            self._data[key] = (time.monotonic() + (ttl or ttl_seconds()), copy.deepcopy(value))
            self._data.move_to_end(key)
            while len(self._data) > self.max_items:
                self._data.popitem(last=False)

    def clear(self):
        with self._lock:
            self._data.clear()
            self.hits = self.misses = 0


benchmarks = TTLCache(1000)
reference_tables = TTLCache(4)
