from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from backend.app.config import APP_NAME
from backend.app.routes import access, eat, me, menus, places, pricing, regions, reports, suggest, swiggy
from backend.app.services import ratelimit
from scan_pay.router import router as scan_pay_router

app = FastAPI(title=APP_NAME)

# Improvement 1: a limit on every endpoint, behind RATE_LIMITS_ENABLED (default off).
# Added before CORS so CORS stays outermost and 429 answers still carry CORS headers.
if ratelimit.enabled():
    app.add_middleware(ratelimit.RateLimitMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=ratelimit.EXPOSED_HEADERS,  # lets the app read Retry-After on a 429
)

app.include_router(places.router, prefix="/api/places", tags=["places"])
app.include_router(menus.router, prefix="/api/menus", tags=["menus"])
app.include_router(pricing.router, prefix="/api/pricing", tags=["pricing"])
app.include_router(reports.router, prefix="/api/reports", tags=["reports"])
app.include_router(access.router, prefix="/api/access", tags=["accessibility"])
app.include_router(regions.router, prefix="/api/regions", tags=["regions"])
app.include_router(eat.router, prefix="/api/eat", tags=["eat"])
app.include_router(suggest.router, prefix="/api/suggest", tags=["suggest"])
app.include_router(me.router, prefix="/api/me", tags=["me"])
app.include_router(swiggy.router, prefix="/api/swiggy", tags=["swiggy"])
app.include_router(scan_pay_router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "yatra-pulse"}


@app.get("/health/limits")
def health_limits():
    """Which rate-limit storage is in use (memory or redis) and whether the global limits are on."""
    return {"global_limits": ratelimit.enabled(), "storage": ratelimit.backend_name()}
