"""Improvement 1: rate limits on every endpoint (flag RATE_LIMITS_ENABLED), Redis with memory
fallback, benchmark caching (flag BENCHMARK_CACHE_ENABLED). Both flags are off by default."""
import importlib
import os
import time

from fastapi.testclient import TestClient
import pytest

from backend.app.services import cache, ratelimit


@pytest.fixture(autouse=True)
def _clean(monkeypatch):
    for k in ("RATE_LIMITS_ENABLED", "RATE_LIMIT_DEFAULT", "RATE_LIMIT_SCAN", "RATE_LIMIT_SUMMARY", "TRUST_PROXY_HEADERS",
              "REDIS_URL", "BENCHMARK_CACHE_ENABLED"):
        monkeypatch.delenv(k, raising=False)
    ratelimit.use_redis_client(None)
    ratelimit.reset()
    cache.benchmarks.clear()
    cache.reference_tables.clear()
    yield
    ratelimit.use_redis_client(None)
    ratelimit.reset()


def app_with(monkeypatch, **env):
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    import backend.app.main as main
    return TestClient(importlib.reload(main).app)


# ---------------- flag off: nothing changes ----------------
def test_flag_off_by_default_no_global_limit(monkeypatch):
    c = app_with(monkeypatch)
    codes = {c.get("/api/pricing/benchmark", params={"item": "gobi 65"}).status_code for _ in range(130)}
    assert codes == {200}
    assert "x-ratelimit-limit" not in c.get("/api/places/").headers
    assert c.get("/health/limits").json() == {"global_limits": False, "storage": "memory"}


# ---------------- flag on ----------------
def test_default_limit_429_with_retry_after_and_cors(monkeypatch):
    c = app_with(monkeypatch, RATE_LIMITS_ENABLED="1", RATE_LIMIT_DEFAULT="5/60")
    ok = [c.get("/api/places/", headers={"Origin": "http://localhost:5173"}) for _ in range(5)]
    assert all(r.status_code == 200 for r in ok) and ok[-1].headers["x-ratelimit-remaining"] == "0"
    r = c.get("/api/places/", headers={"Origin": "http://localhost:5173"})
    assert r.status_code == 429
    assert 1 <= int(r.headers["retry-after"]) <= 60 and r.json()["retry_after"] == int(r.headers["retry-after"])
    assert "wait" in r.json()["detail"].lower()
    assert r.headers.get("access-control-allow-origin")                    # the browser can read the 429
    assert "retry-after" in r.headers.get("access-control-expose-headers", "").lower()


def test_health_docs_and_preflight_are_exempt(monkeypatch):
    c = app_with(monkeypatch, RATE_LIMITS_ENABLED="1", RATE_LIMIT_DEFAULT="1/60")
    assert all(c.get("/health").status_code == 200 for _ in range(5))
    assert all(c.get("/openapi.json").status_code == 200 for _ in range(3))
    pre = {"Origin": "http://x", "Access-Control-Request-Method": "GET"}
    assert all(c.options("/api/places/", headers=pre).status_code == 200 for _ in range(3))


def test_scan_and_summary_have_stricter_tiers(monkeypatch):
    c = app_with(monkeypatch, RATE_LIMITS_ENABLED="1", RATE_LIMIT_DEFAULT="100/60", RATE_LIMIT_SCAN="2/60", RATE_LIMIT_SUMMARY="3/60")
    scans = [c.post("/api/scan-pay/analyze", files={"file": ("x.png", b"not an image", "image/png")}).status_code for _ in range(3)]
    assert scans == [400, 400, 429]                    # counted even when the upload is rejected
    body = {"place_id": "p", "reports": []}
    sums = [c.post("/api/access/summary", json=body).status_code for _ in range(4)]
    assert sums == [200, 200, 200, 429]
    assert c.get("/api/places/").status_code == 200    # other routes keep their own budget


def test_clients_are_counted_separately_and_proxy_header_only_when_trusted(monkeypatch):
    c = app_with(monkeypatch, RATE_LIMITS_ENABLED="1", RATE_LIMIT_DEFAULT="2/60")
    spoof = {"X-Forwarded-For": "1.2.3.4"}
    assert [c.get("/api/places/", headers=spoof).status_code for _ in range(3)] == [200, 200, 429]  # header ignored
    ratelimit.reset()
    c = app_with(monkeypatch, RATE_LIMITS_ENABLED="1", RATE_LIMIT_DEFAULT="2/60", TRUST_PROXY_HEADERS="1")
    a = [c.get("/api/places/", headers={"X-Forwarded-For": "1.1.1.1, 10.0.0.1"}).status_code for _ in range(3)]
    b = [c.get("/api/places/", headers={"X-Forwarded-For": "2.2.2.2"}).status_code for _ in range(2)]
    assert a == [200, 200, 429] and b == [200, 200]


def test_bad_setting_falls_back_to_default(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT_SCAN", "lots please")
    assert dict((n, r) for n, _, r in ratelimit.tiers())["scan"] == [(3, 60), (10, 3600)]
    with pytest.raises(ValueError):
        ratelimit.parse_rules("0/60")


def test_per_route_limits_from_v124_still_apply_and_send_retry_after(monkeypatch, tmp_path):
    from backend.app.services import menu_ingestion as ing
    monkeypatch.setattr(ing, "CORRECTIONS", tmp_path / "fix.jsonl")
    c = app_with(monkeypatch)  # global flag off
    body = {"id": "fix-00000000", "issue": "wrong_price"}
    codes = [c.post("/api/menus/x/corrections", json={**body, "id": f"fix-{i:08d}"}) for i in range(21)]
    assert [r.status_code for r in codes[:20]] == [201] * 20 and codes[20].status_code == 429
    assert int(codes[20].headers["retry-after"]) > 0


# ---------------- storage ----------------
def test_redis_storage_is_used_and_shared(monkeypatch):
    fakeredis = pytest.importorskip("fakeredis")
    r = fakeredis.FakeRedis()
    ratelimit.use_redis_client(r)
    assert ratelimit.backend_name() == "redis"
    d = [ratelimit.hit("k", 2, 60) for _ in range(3)]
    assert [x.allowed for x in d] == [True, True, False] and d[2].retry_after >= 1
    assert any(k.startswith(b"rl:k:60:") for k in r.keys())
    other_worker = ratelimit.RedisBackend(r)
    assert other_worker.hit("k", 2, 60).allowed is False  # another worker sees the same count


def test_redis_failure_falls_back_to_memory():
    class Broken:
        def pipeline(self):
            raise ConnectionError("down")
    ratelimit.use_redis_client(Broken())
    assert ratelimit.hit("z", 1, 60).allowed is True    # no exception, memory took over
    assert ratelimit.backend_name() == "memory"
    assert ratelimit.hit("z", 1, 60).allowed is False


def test_unreachable_redis_url_uses_memory(monkeypatch):
    monkeypatch.setenv("REDIS_URL", "redis://127.0.0.1:1/0")
    ratelimit._redis_retry_at = 0.0
    t = time.monotonic()
    assert ratelimit.hit("u", 1, 60).allowed is True and ratelimit.backend_name() == "memory"
    assert time.monotonic() - t < 3


def test_memory_window_slides():
    m = ratelimit.MemoryBackend()
    assert [m.hit("a", 1, 1).allowed for _ in range(2)] == [True, False]
    time.sleep(1.05)
    assert m.hit("a", 1, 1).allowed is True


# ---------------- benchmark cache ----------------
def test_cache_off_by_default_and_same_answer_when_on(monkeypatch):
    c = app_with(monkeypatch)
    plain = c.get("/api/pricing/benchmark", params={"item": "Gobi 65"})
    assert "cache-control" not in plain.headers
    c = app_with(monkeypatch, BENCHMARK_CACHE_ENABLED="1")
    first = c.get("/api/pricing/benchmark", params={"item": "Gobi 65"})
    second = c.get("/api/pricing/benchmark", params={"item": "gobi-65"})
    assert first.json() == plain.json()
    assert second.json()["item_name"] == "gobi-65" and second.json()["sample_count"] == first.json()["sample_count"]
    assert cache.benchmarks.hits == 1 and first.headers["cache-control"] == "public, max-age=300"


def test_cache_invalidated_when_menu_file_changes(monkeypatch, tmp_path):
    import json, shutil
    src = os.environ["MENU_DATASET_PATH"]
    f = tmp_path / "menus.json"
    shutil.copy(src, f)
    monkeypatch.setenv("MENU_DATASET_PATH", str(f))
    monkeypatch.setenv("BENCHMARK_CACHE_ENABLED", "1")
    from backend.app.services.menu_store import benchmark_item
    n1 = benchmark_item("Gobi 65")["sample_count"]
    rows = json.loads(f.read_text(encoding="utf-8"))
    rows.append({**next(r for r in rows if r["item_name"].lower() == "gobi 65"), "price_inr": 150})
    time.sleep(0.01)
    f.write_text(json.dumps(rows), encoding="utf-8")
    os.utime(f, (time.time() + 5, time.time() + 5))
    assert benchmark_item("Gobi 65")["sample_count"] == n1 + 1


def test_scan_reference_table_built_once_per_menu_version(monkeypatch):
    monkeypatch.setenv("BENCHMARK_CACHE_ENABLED", "1")
    from scan_pay import router
    a = router.get_reference_lookup()
    b = router.get_reference_lookup()
    assert a is b and cache.reference_tables.hits == 1
