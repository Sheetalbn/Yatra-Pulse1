"""OAuth 2.1 + PKCE (S256) against Swiggy's authorization server, as published at
https://mcp.swiggy.com/.well-known/oauth-authorization-server (checked 24 Dec 2026):
authorize /auth/authorize, token /auth/token (JSON body), register /auth/register (RFC 7591, public client).
Tokens never leave the backend; the browser only holds an opaque session cookie."""
from __future__ import annotations

import base64
import hashlib
import secrets
import time
from urllib.parse import urlencode

import httpx

from . import MCP_BASE, REDIRECT_URI

SCOPE = "mcp:tools"
_meta: dict | None = None


def metadata(client: httpx.Client | None = None) -> dict:
    global _meta
    if _meta is None:
        c = client or httpx.Client(timeout=15)
        _meta = c.get(f"{MCP_BASE}/.well-known/oauth-authorization-server").raise_for_status().json()
    return _meta


def pkce_pair() -> tuple[str, str]:
    verifier = base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode()
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    return verifier, challenge


def register(store, client: httpx.Client | None = None) -> str:
    """Dynamic Client Registration once per redirect URI; the client id is kept in the store."""
    saved = store.get_client(REDIRECT_URI)
    if saved:
        return saved
    c = client or httpx.Client(timeout=15)
    body = {"client_name": "Yatra Pulse", "redirect_uris": [REDIRECT_URI], "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"], "token_endpoint_auth_method": "none", "scope": SCOPE}
    client_id = c.post(metadata(c)["registration_endpoint"], json=body).raise_for_status().json()["client_id"]
    store.save_client(REDIRECT_URI, client_id)
    return client_id


def authorize_url(store, sid: str, client: httpx.Client | None = None) -> str:
    client_id = register(store, client)
    verifier, challenge = pkce_pair()
    state = secrets.token_urlsafe(24)
    store.save_pkce(sid, {"verifier": verifier, "state": state, "client_id": client_id, "at": time.time()})
    q = {"response_type": "code", "client_id": client_id, "redirect_uri": REDIRECT_URI, "code_challenge": challenge,
         "code_challenge_method": "S256", "state": state, "scope": SCOPE}
    return f"{metadata(client)['authorization_endpoint']}?{urlencode(q)}"


class OAuthError(Exception):
    pass


def _save_tokens(store, sid: str, tok: dict) -> None:
    store.save_tokens(sid, {"access_token": tok["access_token"], "refresh_token": tok.get("refresh_token"),
                            "expires_at": time.time() + int(tok.get("expires_in", 3600)) - 60})


def exchange(store, sid: str, code: str, state: str, client: httpx.Client | None = None) -> None:
    p = store.pop_pkce(sid)
    if not p or not secrets.compare_digest(p["state"], state or "") or time.time() - p["at"] > 600:
        raise OAuthError("Login link expired or did not match. Please connect again.")
    c = client or httpx.Client(timeout=20)
    r = c.post(metadata(c)["token_endpoint"], json={"grant_type": "authorization_code", "code": code, "code_verifier": p["verifier"],
                                                   "redirect_uri": REDIRECT_URI, "client_id": p["client_id"]})
    if r.status_code != 200:
        raise OAuthError("Swiggy did not accept the login. Please connect again.")
    _save_tokens(store, sid, r.json())


def access_token(store, sid: str, client: httpx.Client | None = None) -> str | None:
    """A valid access token for the session, refreshing it when it has expired. None = not connected."""
    t = store.get_tokens(sid)
    if not t:
        return None
    if t["expires_at"] > time.time():
        return t["access_token"]
    if not t.get("refresh_token"):
        store.delete_tokens(sid)
        return None
    c = client or httpx.Client(timeout=20)
    r = c.post(metadata(c)["token_endpoint"], json={"grant_type": "refresh_token", "refresh_token": t["refresh_token"]})
    if r.status_code == 400:  # invalid_grant: log in again
        store.delete_tokens(sid)
        return None
    r.raise_for_status()
    _save_tokens(store, sid, r.json())
    return store.get_tokens(sid)["access_token"]
