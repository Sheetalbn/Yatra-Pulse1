from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from backend.app.config import APP_NAME
from backend.app.routes import access, menus, places, pricing, reports
from scan_pay.router import router as scan_pay_router

app = FastAPI(title=APP_NAME)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(places.router, prefix="/api/places", tags=["places"])
app.include_router(menus.router, prefix="/api/menus", tags=["menus"])
app.include_router(pricing.router, prefix="/api/pricing", tags=["pricing"])
app.include_router(reports.router, prefix="/api/reports", tags=["reports"])
app.include_router(access.router, prefix="/api/access", tags=["accessibility"])
app.include_router(scan_pay_router)


@app.get("/health")
def health():
    return {"status": "ok", "service": "yatra-pulse"}
