"""Supabase login check for FastAPI routes that act for a signed-in user.

The app signs people in with Supabase Auth and sends its access token as `Authorization: Bearer <jwt>`.
This verifies the token's signature and expiry and returns the user id (the `sub` claim).

  SUPABASE_JWT_SECRET  the project's JWT secret (Supabase dashboard → Project Settings → API). Server-side only.
  SUPABASE_JWT_AUD     expected audience, default "authenticated".

No secret configured → every protected route answers 503 "sign-in not configured" (never lets anyone through).
"""
from __future__ import annotations

import os
from dataclasses import dataclass

import jwt
from fastapi import Header, HTTPException


@dataclass(frozen=True)
class CurrentUser:
    id: str
    email: str | None
    role: str


def _secret() -> str:
    return os.getenv("SUPABASE_JWT_SECRET", "").strip()


def verify_token(token: str) -> CurrentUser:
    secret = _secret()
    if not secret:
        raise HTTPException(status_code=503, detail="sign-in not configured")
    try:
        claims = jwt.decode(token, secret, algorithms=["HS256"], audience=os.getenv("SUPABASE_JWT_AUD", "authenticated"),
                            options={"require": ["exp", "sub"]})
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="session expired") from None
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="invalid session") from None
    return CurrentUser(id=claims["sub"], email=claims.get("email"), role=claims.get("role", "authenticated"))


def current_user(authorization: str | None = Header(default=None)) -> CurrentUser:
    """FastAPI dependency: the signed-in user, or 401."""
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="sign in required")
    return verify_token(authorization.split(" ", 1)[1].strip())
