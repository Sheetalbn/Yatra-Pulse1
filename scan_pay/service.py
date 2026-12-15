from io import BytesIO
import os
from typing import Callable, Optional

from google import genai
from google.genai import types
from PIL import Image, UnidentifiedImageError

from .schemas import (
    ComparedLineItem,
    GeminiReceiptExtraction,
    ReferencePriceRecord,
    ScanAndPayResponse,
)

ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
MAX_IMAGE_BYTES = 10 * 1024 * 1024
CONFIDENCE_THRESHOLD = 0.65

EXTRACTION_PROMPT = (
    "Extract every food, drink, or retail item with an INR price from this receipt or menu image. "
    "Exclude subtotal, CGST, SGST, service charge, discount, and grand total lines. "
    "Compute unit_price_inr = total_price_inr / quantity when quantity > 1. "
    "Set confidence (0.0 to 1.0) per item and overall_readability (0.0 to 1.0) for the image. "
    "Never invent items or prices not visible in the image."
)


def validate_and_sanitize_image(image_bytes: bytes, mime_type: str) -> bytes:
    if mime_type not in ALLOWED_MIME_TYPES:
        raise ValueError(f"Unsupported file type '{mime_type}'. Allowed: JPEG, PNG, WEBP.")
    if not image_bytes:
        raise ValueError("Uploaded image file is empty.")
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise ValueError("Image exceeds 10 MB size limit.")

    try:
        with Image.open(BytesIO(image_bytes)) as img:
            img.verify()
        with Image.open(BytesIO(image_bytes)) as clean_img:
            out = BytesIO()
            clean_img.convert("RGB").save(out, format="JPEG", quality=90)
            return out.getvalue()
    except (UnidentifiedImageError, OSError) as exc:
        raise ValueError("Uploaded file is not a valid readable image.") from exc


def extract_bill_with_gemini(
    clean_jpeg_bytes: bytes,
    client: Optional[genai.Client] = None,
    model_name: str = "gemini-3.5-flash-lite",
) -> GeminiReceiptExtraction:
    api_key = os.environ.get("GEMINI_API_KEY")
    if client is None and not api_key:
        raise RuntimeError("GEMINI_API_KEY environment variable is not set.")

    gemini_client = client or genai.Client(api_key=api_key)
    response = gemini_client.models.generate_content(
        model=model_name,
        contents=[
            types.Part.from_bytes(data=clean_jpeg_bytes, mime_type="image/jpeg"),
            EXTRACTION_PROMPT,
        ],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=GeminiReceiptExtraction,
            temperature=0.1,
        ),
    )
    if response.parsed is not None:
        return response.parsed
    return GeminiReceiptExtraction.model_validate_json(response.text)


def compare_item_price(
    item_name: str,
    unit_price_inr: float,
    confidence: float,
    reference: Optional[ReferencePriceRecord],
    is_peak_or_premium: bool = False,
) -> dict:
    conf = max(0.0, min(1.0, float(confidence)))
    if conf < CONFIDENCE_THRESHOLD:
        return {
            "verdict": "Low Confidence - Verify Manually",
            "fair_min_inr": reference.min_fair_inr if reference else None,
            "fair_max_inr": reference.max_fair_inr if reference else None,
            "percent_above_max": 0.0,
            "source_label": reference.source_label if reference else None,
            "data_status": reference.data_status if reference else None,
            "updated_at": reference.updated_at if reference else None,
            "guidance": f"Low legibility ({int(conf * 100)}%). Confirm the printed price directly.",
        }

    if reference is None:
        return {
            "verdict": "Insufficient Data",
            "fair_min_inr": None,
            "fair_max_inr": None,
            "percent_above_max": 0.0,
            "source_label": None,
            "data_status": None,
            "updated_at": None,
            "guidance": f"No verified Puducherry benchmark found yet for '{item_name}'.",
        }

    buffer = 1.20 if is_peak_or_premium else 1.00
    eff_max = round(reference.max_fair_inr * buffer, 2)

    if unit_price_inr <= eff_max:
        return {
            "verdict": "Within Expected Range",
            "fair_min_inr": reference.min_fair_inr,
            "fair_max_inr": eff_max,
            "percent_above_max": 0.0,
            "source_label": reference.source_label,
            "data_status": reference.data_status,
            "updated_at": reference.updated_at,
            "guidance": f"Rs {unit_price_inr:g} aligns with local rates (Rs {reference.min_fair_inr:g} to Rs {eff_max:g}).",
        }

    over_ratio = (unit_price_inr - eff_max) / eff_max
    pct_above = round(over_ratio * 100, 1)
    verdict = "Slightly Above Range" if over_ratio <= 0.25 else "Significantly Above Local Rates"

    return {
        "verdict": verdict,
        "fair_min_inr": reference.min_fair_inr,
        "fair_max_inr": eff_max,
        "percent_above_max": pct_above,
        "source_label": reference.source_label,
        "data_status": reference.data_status,
        "updated_at": reference.updated_at,
        "guidance": f"{pct_above}% above typical local range (Rs {reference.min_fair_inr:g} to Rs {eff_max:g}).",
    }


def process_scan_and_pay(
    image_bytes: bytes,
    mime_type: str,
    reference_lookup: Callable[[list[str]], dict[str, ReferencePriceRecord]],
    is_peak_or_premium: bool = False,
    gemini_client: Optional[genai.Client] = None,
) -> ScanAndPayResponse:
    clean_bytes = validate_and_sanitize_image(image_bytes, mime_type)
    extracted = extract_bill_with_gemini(clean_bytes, client=gemini_client)

    valid_items = [
        item for item in extracted.items
        if item.normalized_name.strip() and item.unit_price_inr > 0
    ]
    ref_map = reference_lookup([i.normalized_name for i in valid_items]) if valid_items else {}

    compared: list[ComparedLineItem] = []
    flagged = 0

    for item in valid_items:
        ref = ref_map.get(item.normalized_name.strip().lower())
        res = compare_item_price(
            item_name=item.normalized_name,
            unit_price_inr=item.unit_price_inr,
            confidence=item.confidence,
            reference=ref,
            is_peak_or_premium=is_peak_or_premium,
        )
        if res["verdict"] in ("Slightly Above Range", "Significantly Above Local Rates"):
            flagged += 1

        compared.append(
            ComparedLineItem(
                raw_name=item.raw_name,
                normalized_name=item.normalized_name,
                quantity=max(1, item.quantity),
                detected_unit_price_inr=item.unit_price_inr,
                confidence=max(0.0, min(1.0, item.confidence)),
                **res,
            )
        )

    return ScanAndPayResponse(
        merchant_name=extracted.merchant_name,
        overall_readability=max(0.0, min(1.0, extracted.overall_readability)),
        total_items_detected=len(compared),
        flagged_items_count=flagged,
        items=compared,
    )

