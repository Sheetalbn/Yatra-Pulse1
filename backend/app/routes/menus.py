from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile

from backend.app.services import menu_ingestion as ing
from backend.app.services import regions
from backend.app.services.menu_store import get_menu_for_place
from backend.app.services.ratelimit import limit

router = APIRouter()


@router.get("/{place_id}")
def get_menu(place_id: str, region: str | None = Query(None, description="Region pack id; default puducherry")):
    if not regions.has_db_data(regions.resolve(region)):
        return {"place_id": place_id, "count": 0, "items": [], "region": region, "verification": "not_known"}
    items = get_menu_for_place(place_id)
    return {"place_id": place_id, "count": len(items), "items": items}


@router.post("/ingest", dependencies=[Depends(limit("menu_ingest", 10, 3600))])
async def ingest_menu(
    file: UploadFile = File(...),
    place_id: str = Form(..., min_length=1, max_length=120),
    source_type: ing.SourceType = Form("user_upload"),
    usage_rights: ing.UsageRights = Form("unverified"),
    source_url: str | None = Form(None),
):
    """Staged menu pipeline (plan §5.2). Nothing is published without validation; unverified rights
    and low-confidence lines wait for a reviewer."""
    data = await file.read(ing.MAX_UPLOAD_BYTES + 1)
    try:
        kind = ing.validate_upload(data, file.filename or "", file.content_type or "")
        source = ing.SourceInfo(source_type=source_type, usage_rights=usage_rights, source_url=source_url or None,
                                upload_id=ing.upload_id_for(data), place_id=place_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    if kind == "image":
        # Photos have no text layer: the scan-pay reader (with its guardrails) reads them.
        from scan_pay import service as scan
        try:
            mime = file.content_type if file.content_type in scan.ALLOWED_MIME_TYPES else "image/jpeg"
            clean = scan.validate_and_sanitize_image(data, mime)
            extracted = scan.extract_bill_with_gemini(clean)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e)) from e
        except scan.ModelBusyError as e:
            raise HTTPException(status_code=503, detail=str(e)) from e
        except Exception as e:
            raise HTTPException(status_code=503, detail="Photo menus cannot be read right now. Upload a PDF or text, or try later.") from e
        items, _ = scan.validate_extraction(extracted)
        raw = [{"name": i.normalized_name, "price": i.unit_price_inr, "confidence": i.confidence} for i in items]
        return ing.ingest(raw, source, currency=extracted.currency or "INR")

    try:
        text = ing.extract_text(data, kind)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=400, detail="The PDF could not be read.") from e
    return ing.ingest(ing.parse_menu_lines(text), source)


@router.post("/{place_id}/corrections", status_code=201, dependencies=[Depends(limit("menu_corrections", 20, 86400))])
def report_menu_problem(place_id: str, correction: ing.MenuCorrection):
    """'This menu data is wrong', from a traveller or the business (plan §5.3). Reviewed before any change."""
    rec = ing.save_correction(place_id, correction)
    return {"id": rec["id"], "review_status": "needs_review", "duplicate": bool(rec.get("duplicate"))}
