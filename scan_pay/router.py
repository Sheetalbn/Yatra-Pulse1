from typing import Callable
from fastapi import APIRouter, Depends, FastAPI, File, Form, HTTPException, UploadFile

from pathlib import Path

from backend.app.config import menu_dataset_path
from backend.app.services import cache, regions

from .reference_loader import build_reference_lookup
from .schemas import ReferencePriceRecord, ScanAndPayResponse
from .service import MAX_IMAGE_BYTES, ModelBusyError, process_scan_and_pay

router = APIRouter(prefix="/api/scan-pay", tags=["Scan and Pay"])


def get_reference_lookup() -> Callable[[list[str]], dict[str, ReferencePriceRecord]]:
    # With BENCHMARK_CACHE_ENABLED the benchmark table is built once per menu-file version
    # instead of on every scan.
    if not cache.enabled():
        return build_reference_lookup()  # MENU_DATASET_PATH, default puducherry_city_menus.json
    path = Path(menu_dataset_path())
    key = (str(path.resolve()), path.stat().st_mtime if path.exists() else 0)
    found = cache.reference_tables.get(key)
    if found is None:
        found = build_reference_lookup()
        cache.reference_tables.set(key, found)
    return found


def _no_references(_names: list[str]) -> dict[str, ReferencePriceRecord]:
    return {}


@router.get("/health")
async def health_check():
    return {"status": "ok", "module": "scan-pay"}


@router.post("/analyze", response_model=ScanAndPayResponse)
async def analyze_receipt(
    file: UploadFile = File(...),
    is_peak_or_premium: bool = Form(default=False),
    region: str | None = Form(default=None),
    ref_lookup: Callable[[list[str]], dict[str, ReferencePriceRecord]] = Depends(get_reference_lookup),
) -> ScanAndPayResponse:
    if regions.is_planned(regions.resolve(region)):
        # No menus surveyed in that region: every line is "Not known", never another region's price.
        ref_lookup = _no_references
    raw_bytes = await file.read(MAX_IMAGE_BYTES + 1)  # never read more than the limit into memory
    try:
        return process_scan_and_pay(
            image_bytes=raw_bytes,
            mime_type=file.content_type or "",
            reference_lookup=ref_lookup,
            is_peak_or_premium=is_peak_or_premium,
        )
    except ValueError as val_err:
        raise HTTPException(status_code=400, detail=str(val_err)) from val_err
    except ModelBusyError as busy:
        raise HTTPException(status_code=503, detail=str(busy)) from busy
    except Exception as exc:
        # No internal details (keys, URLs, stack) in the answer; the app offers manual entry instead.
        raise HTTPException(status_code=502, detail="The bill could not be read right now. Type the lines in instead.") from exc


standalone_app = FastAPI(title="Yatra Pulse - Scan and Pay")
standalone_app.include_router(router)
