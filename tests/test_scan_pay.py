from io import BytesIO
import os
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
import pytest

from scan_pay.reference_loader import build_reference_lookup
from scan_pay.router import router
from scan_pay.schemas import GeminiLineItem, GeminiReceiptExtraction
from scan_pay import service


def make_bill_png(lines: list[str]) -> bytes:
    img = Image.new("RGB", (640, 420), color=(255, 255, 255))
    draw = ImageDraw.Draw(img)
    y = 25
    for line in lines:
        draw.text((25, y), line, fill=(0, 0, 0))
        y += 34
    buf = BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_real_scraped_dataset_loads():
    import json
    with open("puducherry_city_menus.json", "r", encoding="utf-8") as f:
        rows = json.load(f)
    assert len(rows) > 0
    lookup = build_reference_lookup("puducherry_city_menus.json")
    sample_dish = next(
        r["item_name"] for r in rows
        if r.get("item_name") and r["item_name"].lower() not in {"spicy", "medium", "mild", "regular", "half", "full"}
    )
    matches = lookup([sample_dish, "Spicy"])
    assert sample_dish.lower() in matches
    assert matches[sample_dish.lower()].min_fair_inr > 0
    assert matches[sample_dish.lower()].max_fair_inr >= matches[sample_dish.lower()].min_fair_inr
    assert "spicy" not in matches


@pytest.fixture
def client():
    app = FastAPI()
    app.include_router(router)
    return TestClient(app)


def test_sample_bill_1_mixed_verdicts(client, monkeypatch):
    def fake_gemini_bill_1(clean_jpeg_bytes: bytes, client=None, model_name="gemini-3.5-flash-lite"):
        return GeminiReceiptExtraction(
            merchant_name="White Town Bistro",
            currency="INR",
            overall_readability=0.94,
            items=[
                GeminiLineItem(
                    raw_name="MUSHROOM PEPPER FRY x1",
                    normalized_name="Mushroom Pepper Fry",
                    quantity=1,
                    unit_price_inr=160.0,
                    total_price_inr=160.0,
                    confidence=0.95,
                ),
                GeminiLineItem(
                    raw_name="GOBI MANCHURIAN x1",
                    normalized_name="Gobi Manchurian",
                    quantity=1,
                    unit_price_inr=420.0,
                    total_price_inr=420.0,
                    confidence=0.92,
                ),
                GeminiLineItem(
                    raw_name="EXOTIC TRUFFLE RISOTTO",
                    normalized_name="Imported Truffle Risotto",
                    quantity=1,
                    unit_price_inr=650.0,
                    total_price_inr=650.0,
                    confidence=0.88,
                ),
                GeminiLineItem(
                    raw_name="SMUDGED WAFFLE",
                    normalized_name="Classic Waffle",
                    quantity=1,
                    unit_price_inr=300.0,
                    total_price_inr=300.0,
                    confidence=0.45,
                ),
            ],
        )

    monkeypatch.setattr(service, "extract_bill_with_gemini", fake_gemini_bill_1)
    bill_bytes = make_bill_png([
        "WHITE TOWN BISTRO - PUDUCHERRY",
        "Mushroom Pepper Fry   Rs 160",
        "Gobi Manchurian       Rs 420",
        "Imported Truffle      Rs 650",
        "Smudged Waffle        Rs 300",
    ])
    resp = client.post(
        "/api/scan-pay/analyze",
        files={"file": ("bill1.png", bill_bytes, "image/png")},
        data={"is_peak_or_premium": "false"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_items_detected"] == 4
    assert body["flagged_items_count"] == 1

    by_name = {item["normalized_name"]: item for item in body["items"]}
    assert by_name["Mushroom Pepper Fry"]["verdict"] == "Within Expected Range"
    assert by_name["Gobi Manchurian"]["verdict"] == "Significantly Above Local Rates"
    assert by_name["Imported Truffle Risotto"]["verdict"] == "Insufficient Data"
    assert by_name["Classic Waffle"]["verdict"] == "Low Confidence - Verify Manually"


def test_sample_bill_2_fair_bill_with_peak_buffer(client, monkeypatch):
    def fake_gemini_bill_2(clean_jpeg_bytes: bytes, client=None, model_name="gemini-3.5-flash-lite"):
        return GeminiReceiptExtraction(
            merchant_name="The Spot Pondicherry",
            currency="INR",
            overall_readability=0.97,
            items=[
                GeminiLineItem(
                    raw_name="CHILLI PANEER x2",
                    normalized_name="Chilli Paneer",
                    quantity=2,
                    unit_price_inr=160.0,
                    total_price_inr=320.0,
                    confidence=0.96,
                ),
                GeminiLineItem(
                    raw_name="CLASSIC WAFFLE x1",
                    normalized_name="Classic Waffle",
                    quantity=1,
                    unit_price_inr=205.0,
                    total_price_inr=205.0,
                    confidence=0.91,
                ),
            ],
        )

    monkeypatch.setattr(service, "extract_bill_with_gemini", fake_gemini_bill_2)
    bill_bytes = make_bill_png([
        "THE SPOT - WHITE TOWN",
        "Chilli Paneer x2      Rs 320",
        "Classic Waffle x1     Rs 205",
    ])
    resp = client.post(
        "/api/scan-pay/analyze",
        files={"file": ("bill2.png", bill_bytes, "image/png")},
        data={"is_peak_or_premium": "true"},
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["flagged_items_count"] == 0
    assert all(i["verdict"] == "Within Expected Range" for i in body["items"])


def test_rejects_invalid_uploads(client):
    bad_mime = client.post(
        "/api/scan-pay/analyze",
        files={"file": ("menu.pdf", b"%PDF-1.4", "application/pdf")},
    )
    assert bad_mime.status_code == 400

    empty_img = client.post(
        "/api/scan-pay/analyze",
        files={"file": ("empty.png", b"", "image/png")},
    )
    assert empty_img.status_code == 400

    corrupt = client.post(
        "/api/scan-pay/analyze",
        files={"file": ("broken.jpg", b"invalid-bytes", "image/jpeg")},
    )
    assert corrupt.status_code == 400


@pytest.mark.skipif(not os.environ.get("GEMINI_API_KEY"), reason="GEMINI_API_KEY not set")
def test_live_gemini_smoke():
    bill_bytes = make_bill_png([
        "THE SPOT CAFE - WHITE TOWN",
        "Mushroom Pepper Fry   Rs 160",
        "Classic Waffle        Rs 180",
    ])
    clean = service.validate_and_sanitize_image(bill_bytes, "image/png")
    extracted = service.extract_bill_with_gemini(clean)
    assert len(extracted.items) >= 2


