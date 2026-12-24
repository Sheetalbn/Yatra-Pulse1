"""Where Swiggy sessions, tokens and orders live: MongoDB (collections swiggy_sessions, swiggy_orders,
swiggy_clients) when it answers, else process memory (tests, or MongoDB not running; status says which).
Tokens are only ever read by the backend."""
from __future__ import annotations

import threading
import time
from copy import deepcopy


class Duplicate(Exception):
    """An order with this idempotency key exists already."""


class MemoryStore:
    kind = "memory"

    def __init__(self):
        self._s, self._o, self._c, self._lock = {}, {}, {}, threading.Lock()

    def get_client(self, redirect):
        return self._c.get(redirect)

    def save_client(self, redirect, cid):
        self._c[redirect] = cid

    def save_pkce(self, sid, p):
        self._s.setdefault(sid, {})["pkce"] = p

    def pop_pkce(self, sid):
        return self._s.get(sid, {}).pop("pkce", None)

    def sid_for_state(self, state):
        return next((sid for sid, v in self._s.items() if (v.get("pkce") or {}).get("state") == state), None)

    def save_tokens(self, sid, t):
        self._s.setdefault(sid, {})["tokens"] = t

    def get_tokens(self, sid):
        return deepcopy(self._s.get(sid, {}).get("tokens"))

    def delete_tokens(self, sid):
        self._s.get(sid, {}).pop("tokens", None)

    def reserve_order(self, key, doc):
        with self._lock:
            if key in self._o:
                raise Duplicate(key)
            self._o[key] = {**doc, "idempotency_key": key, "created_at": time.time(), "updated_at": time.time()}

    def update_order(self, key, **fields):
        with self._lock:
            if key in self._o:
                self._o[key].update(fields, updated_at=time.time())

    def get_order(self, key):
        return deepcopy(self._o.get(key))

    def find_order(self, sid, order_id):
        return next((deepcopy(o) for o in self._o.values() if o.get("sid") == sid and o.get("order_id") == order_id), None)

    def orders(self, sid):
        return sorted((deepcopy(o) for o in self._o.values() if o.get("sid") == sid), key=lambda o: -o["created_at"])


class MongoStore(MemoryStore):
    kind = "mongodb"

    def __init__(self, db):
        self.db = db
        db.swiggy_orders.create_index("idempotency_key", unique=True)
        db.swiggy_orders.create_index([("sid", 1), ("order_id", 1)])
        db.swiggy_sessions.create_index("sid", unique=True)

    def get_client(self, redirect):
        d = self.db.swiggy_clients.find_one({"redirect_uri": redirect})
        return d and d["client_id"]

    def save_client(self, redirect, cid):
        self.db.swiggy_clients.update_one({"redirect_uri": redirect}, {"$set": {"client_id": cid}}, upsert=True)

    def save_pkce(self, sid, p):
        self.db.swiggy_sessions.update_one({"sid": sid}, {"$set": {"pkce": p}}, upsert=True)

    def pop_pkce(self, sid):
        d = self.db.swiggy_sessions.find_one_and_update({"sid": sid}, {"$unset": {"pkce": ""}})
        return (d or {}).get("pkce")

    def sid_for_state(self, state):
        d = self.db.swiggy_sessions.find_one({"pkce.state": state}, {"sid": 1})
        return d and d["sid"]

    def save_tokens(self, sid, t):
        self.db.swiggy_sessions.update_one({"sid": sid}, {"$set": {"tokens": t}}, upsert=True)

    def get_tokens(self, sid):
        return (self.db.swiggy_sessions.find_one({"sid": sid}) or {}).get("tokens")

    def delete_tokens(self, sid):
        self.db.swiggy_sessions.update_one({"sid": sid}, {"$unset": {"tokens": ""}})

    def reserve_order(self, key, doc):
        from pymongo.errors import DuplicateKeyError
        try:
            self.db.swiggy_orders.insert_one({**doc, "idempotency_key": key, "created_at": time.time(), "updated_at": time.time()})
        except DuplicateKeyError as e:
            raise Duplicate(key) from e

    def update_order(self, key, **fields):
        self.db.swiggy_orders.update_one({"idempotency_key": key}, {"$set": {**fields, "updated_at": time.time()}})

    def get_order(self, key):
        return self.db.swiggy_orders.find_one({"idempotency_key": key}, {"_id": 0})

    def find_order(self, sid, order_id):
        return self.db.swiggy_orders.find_one({"sid": sid, "order_id": order_id}, {"_id": 0})

    def orders(self, sid):
        return list(self.db.swiggy_orders.find({"sid": sid}, {"_id": 0}).sort("created_at", -1).limit(20))


_store = None


def get_store():
    """MongoDB if it answers within 1.5 s, else memory. Decided once per process."""
    global _store
    if _store is None:
        try:
            from pymongo import MongoClient
            from backend.app.config import MONGODB_URI, MONGODB_DATABASE
            client = MongoClient(MONGODB_URI, serverSelectionTimeoutMS=1500)
            client.admin.command("ping")
            _store = MongoStore(client[MONGODB_DATABASE])
        except Exception:  # noqa: BLE001 - MongoDB not running: keep working in memory, and say so
            _store = MemoryStore()
    return _store


def set_store(s):
    global _store
    _store = s
