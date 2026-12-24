"""Supabase JWT check on FastAPI routes."""
import time

import jwt
from fastapi.testclient import TestClient

from backend.app.main import app

client = TestClient(app)
SECRET = "test-secret-at-least-32-characters-long!!"


def token(**over):
    claims = {"sub": "00000000-0000-4000-8000-00000000000a", "aud": "authenticated", "role": "authenticated",
              "email": "a@example.com", "exp": int(time.time()) + 600, **over}
    return jwt.encode(claims, over.pop("_key", SECRET) if "_key" in over else SECRET, algorithm="HS256")


def test_not_configured_is_503(monkeypatch):
    monkeypatch.delenv("SUPABASE_JWT_SECRET", raising=False)
    assert client.get("/api/me/verify", headers={"Authorization": f"Bearer {token()}"}).status_code == 503


def test_valid_token(monkeypatch):
    monkeypatch.setenv("SUPABASE_JWT_SECRET", SECRET)
    r = client.get("/api/me/verify", headers={"Authorization": f"Bearer {token()}"})
    assert r.status_code == 200 and r.json()["user_id"].endswith("0a")


def test_missing_expired_forged_and_wrong_audience(monkeypatch):
    monkeypatch.setenv("SUPABASE_JWT_SECRET", SECRET)
    assert client.get("/api/me/verify").status_code == 401
    assert client.get("/api/me/verify", headers={"Authorization": f"Bearer {token(exp=int(time.time()) - 5)}"}).json()["detail"] == "session expired"
    forged = jwt.encode({"sub": "x", "aud": "authenticated", "exp": int(time.time()) + 600}, "another-secret-another-secret-123456", algorithm="HS256")
    assert client.get("/api/me/verify", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
    assert client.get("/api/me/verify", headers={"Authorization": f"Bearer {token(aud='anon')}"}).status_code == 401
    none_alg = jwt.encode({"sub": "x", "aud": "authenticated", "exp": int(time.time()) + 600}, None, algorithm="none")
    assert client.get("/api/me/verify", headers={"Authorization": f"Bearer {none_alg}"}).status_code == 401
