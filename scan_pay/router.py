from typing import Callable
from fastapi import APIRouter, Depends, FastAPI, File, Form, HTTPException, UploadFile

from .reference_loader import build_reference_lookup
from .schemas import ReferencePriceRecord, ScanAndPayResponse
from .service import process_scan_and_pay

router = APIRouter(prefix="/api/scan-pay", tags=["Scan and Pay"])


def get_reference_lookup() -> Callable[[list[str]], dict[str, ReferencePriceRecord]]:
    return build_reference_lookup("puducherry_city_menus.json")


@router.get("/health")
async def health_check():
    return {"status": "ok", "module": "scan-pay"}


@router.post("/analyze", response_model=ScanAndPayResponse)
async def analyze_receipt(
    file: UploadFile = File(...),
    is_peak_or_premium: bool = Form(default=False),
    ref_lookup: Callable[[list[str]], dict[str, ReferencePriceRecord]] = Depends(get_reference_lookup),
) -> ScanAndPayResponse:
    raw_bytes = await file.read()
    try:
        return process_scan_and_pay(
            image_bytes=raw_bytes,
            mime_type=file.content_type or "",
            reference_lookup=ref_lookup,
            is_peak_or_premium=is_peak_or_premium,
        )
    except ValueError as val_err:
        raise HTTPException(status_code=400, detail=str(val_err)) from val_err
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Receipt analysis failed: {exc}") from exc


standalone_app = FastAPI(title="Yatra Pulse - Scan and Pay")
standalone_app.include_router(router)
