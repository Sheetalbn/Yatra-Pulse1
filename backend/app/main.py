from fastapi import FastAPI
from backend.app.config import APP_NAME
from backend.app.routes import places, menus, pricing, reports

app = FastAPI(title=APP_NAME)

app.include_router(places.router, prefix="/api/places", tags=["places"])
app.include_router(menus.router, prefix="/api/menus", tags=["menus"])
app.include_router(pricing.router, prefix="/api/pricing", tags=["pricing"])
app.include_router(reports.router, prefix="/api/reports", tags=["reports"])

@app.get("/health")
def health():
    return {"status": "ok", "service": "yatra-pulse"}
