"""Staged menu ingestion pipeline (plan §5.1, §5.2).

  1 accept an image, PDF, text file or permitted source page (with where it came from and the usage rights)
  2 validate type, size and safety
  3 extract text: PDF text layer, plain text, or the scan-pay image reader for photos
  4 structure the lines with plain rules; a model is only used for images (no text layer)
  5 validate every item against a strict schema (NormalizedMenuItem)
  6 normalise names, categories, currency and portions (services/normalize.py)
  7 low-confidence items → manual review
  8 store source and extraction version with each item
  9 publish only validated, high-confidence items; the rest wait for a reviewer

Submissions are written to data/menu_submissions.jsonl. They are NOT merged into
puducherry_city_menus.json automatically: the daily menu job (Sanjay) or a reviewer does that.
"""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
from io import BytesIO
import json
import os
from pathlib import Path
import re
from typing import Literal, Optional

from pydantic import BaseModel, Field, ValidationError, field_validator

from backend.app.services.normalize import category_of, clean_text, normalize_item_name, parse_currency, portion_of

PIPELINE_VERSION = "menu-ingest-2026.12.18"
SUBMISSIONS = Path(os.environ.get("MENU_SUBMISSIONS_PATH", "data/menu_submissions.jsonl"))
CORRECTIONS = Path(os.environ.get("MENU_CORRECTIONS_PATH", "data/menu_corrections.jsonl"))
MAX_UPLOAD_BYTES = 8 * 1024 * 1024
PUBLISH_CONFIDENCE = 0.8

SourceType = Literal["user_upload", "restaurant_feed", "public_page", "team_survey"]
UsageRights = Literal["owner_provided", "user_photo", "public_permitted", "unverified"]

# "Masala Dosa ........ ₹ 120", "Masala Dosa - Rs.120/-", "Masala Dosa 120"
_LINE = re.compile(r"^\s*(?P<name>[A-Za-z][^₹]{1,80}?)\s*[.\-–—:|•]*\s*(?:₹|rs\.?|inr)?\s*(?P<price>\d{1,5}(?:\.\d{1,2})?)\s*(?:/-)?\s*$", re.I)
_SKIP = re.compile(r"\b(total|subtotal|gst|cgst|sgst|tax|service charge|discount|phone|tel|www|http|page \d+)\b", re.I)


class SourceInfo(BaseModel):
    """Where a menu came from (plan §5.1): recorded with every item."""
    source_type: SourceType
    usage_rights: UsageRights = "unverified"
    source_url: Optional[str] = Field(default=None, max_length=500)
    upload_id: Optional[str] = Field(default=None, max_length=64)
    place_id: str = Field(min_length=1, max_length=120)
    menu_id: Optional[str] = Field(default=None, max_length=120)
    collected_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat(timespec="seconds"))
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lng: Optional[float] = Field(default=None, ge=-180, le=180)

    @field_validator("source_url")
    @classmethod
    def _http_only(cls, v):
        if v and not re.match(r"^https?://", v):
            raise ValueError("source_url must be http(s)")
        return v


class NormalizedMenuItem(BaseModel):
    """The plan's normalised item (§5.2), strict: unknown fields are rejected."""
    model_config = {"extra": "forbid"}

    place_id: str = Field(min_length=1, max_length=120)
    menu_id: str = Field(min_length=1, max_length=120)
    item_name: str = Field(min_length=2, max_length=120)
    normalized_item_name: str = Field(min_length=2, max_length=120)
    category: str = Field(min_length=1, max_length=40)
    price_amount: float = Field(gt=0, le=100000)
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    portion_description: Optional[str] = Field(default=None, max_length=40)
    source_type: SourceType
    usage_rights: UsageRights
    source_ref: str = Field(min_length=1, max_length=500)   # URL or upload id
    observed_at: str
    confidence: float = Field(ge=0, le=1)
    review_status: Literal["published", "needs_review", "rejected"]
    extraction_version: str


def validate_upload(data: bytes, filename: str, content_type: str) -> str:
    """Stage 2. Returns the kind: 'pdf', 'text' or 'image'. Decides by the file's bytes, not its name."""
    if not data:
        raise ValueError("The file is empty.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise ValueError("The file is larger than 8 MB.")
    head = data[:8]
    if head.startswith(b"%PDF-"):
        return "pdf"
    if head.startswith(b"\xff\xd8\xff") or head.startswith(b"\x89PNG") or (head[:4] == b"RIFF" and data[8:12] == b"WEBP"):
        return "image"
    if content_type.startswith("text/") or filename.lower().endswith((".txt", ".csv")):
        try:
            data.decode("utf-8")
            return "text"
        except UnicodeDecodeError:
            raise ValueError("Text files must be UTF-8.")
    raise ValueError("Only PDF, JPEG, PNG, WebP or plain-text menus are accepted.")


def extract_text(data: bytes, kind: str) -> str:
    """Stage 3 for PDFs and text. Images go through the scan-pay reader instead."""
    if kind == "text":
        return data.decode("utf-8")
    if kind == "pdf":
        from pypdf import PdfReader  # small, pure-Python; no rendering, no scripts
        reader = PdfReader(BytesIO(data))
        if len(reader.pages) > 30:
            raise ValueError("Menus longer than 30 pages are not accepted.")
        return "\n".join((p.extract_text() or "") for p in reader.pages)
    raise ValueError("No text layer for this file type.")


def parse_menu_lines(text: str) -> list[dict]:
    """Stage 4 with plain rules: one 'name … price' per line. Returns raw items with a confidence."""
    items = []
    for line in text.splitlines()[:2000]:
        line = clean_text(line, 160)
        if len(line) < 4 or _SKIP.search(line):
            continue
        m = _LINE.match(line)
        if not m:
            continue
        name = clean_text(m.group("name").strip(" .-–—:|•"), 120)
        price = float(m.group("price"))
        # Clear "name ₹price" lines are reliable; a bare trailing number could be a quantity or page number.
        conf = 0.9 if re.search(r"₹|rs\.?|inr|/-", line, re.I) else 0.7
        if len(normalize_item_name(name)) < 2:
            continue
        items.append({"name": name, "price": price, "confidence": conf})
    return items


def normalize_items(raw_items: list[dict], source: SourceInfo, currency: str = "INR") -> list[dict]:
    """Stages 5–7: normalise, validate strictly, decide publish vs review. Invalid items are kept as rejected."""
    menu_id = source.menu_id or f"{source.place_id}:{source.collected_at[:10]}"
    ref = source.source_url or source.upload_id or "unknown"
    out = []
    seen = set()
    for raw in raw_items[:500]:
        name = clean_text(raw.get("name") or raw.get("item_name") or "", 120)
        try:
            price = float(raw.get("price") if raw.get("price") is not None else raw.get("price_inr"))
        except (TypeError, ValueError):
            price = 0.0
        conf = max(0.0, min(1.0, float(raw.get("confidence", 0.7))))
        key = (normalize_item_name(name), portion_of(name), price)
        if key in seen:
            continue  # same dish, portion and price twice on one menu
        seen.add(key)
        # Unverified rights never publish on their own, whatever the confidence.
        publish = conf >= PUBLISH_CONFIDENCE and source.usage_rights != "unverified"
        record = {
            "place_id": source.place_id,
            "menu_id": menu_id,
            "item_name": name,
            "normalized_item_name": normalize_item_name(name),
            "category": category_of(name, raw.get("category")),
            "price_amount": price,
            "currency": parse_currency(raw.get("currency") or currency),
            "portion_description": portion_of(name) or None,
            "source_type": source.source_type,
            "usage_rights": source.usage_rights,
            "source_ref": ref,
            "observed_at": source.collected_at,
            "confidence": conf,
            "review_status": "published" if publish else "needs_review",
            "extraction_version": PIPELINE_VERSION,
        }
        try:
            out.append(NormalizedMenuItem(**record).model_dump())
        except ValidationError as e:
            out.append({**record, "review_status": "rejected", "errors": [err["msg"] for err in e.errors()][:3]})
    return out


def ingest(raw_items: list[dict], source: SourceInfo, currency: str = "INR") -> dict:
    """Run stages 5–9 and store the submission. Returns counts and the items."""
    items = normalize_items(raw_items, source, currency)
    summary = {
        "pipeline_version": PIPELINE_VERSION,
        "source": source.model_dump(),
        "published": sum(1 for i in items if i["review_status"] == "published"),
        "needs_review": sum(1 for i in items if i["review_status"] == "needs_review"),
        "rejected": sum(1 for i in items if i["review_status"] == "rejected"),
        "items": items,
    }
    _append(SUBMISSIONS, {"kind": "menu_submission", "received_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), **summary})
    return summary


def upload_id_for(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:16]


class MenuCorrection(BaseModel):
    """'This menu data is wrong' from a traveller or the business itself (plan §5.3)."""
    model_config = {"extra": "ignore"}
    id: str = Field(min_length=8, max_length=64)                  # idempotency key from the app
    item_name: Optional[str] = Field(default=None, max_length=120)
    issue: Literal["wrong_price", "not_on_menu", "wrong_name", "menu_outdated", "other"]
    correct_price_inr: Optional[float] = Field(default=None, gt=0, le=100000)
    note: str = Field(default="", max_length=280)
    reporter_role: Literal["traveller", "business"] = "traveller"


def save_correction(place_id: str, c: MenuCorrection) -> dict:
    rec = {"kind": "menu_correction", "place_id": clean_text(place_id, 120), **c.model_dump(),
           "note": clean_text(c.note, 280), "item_name": clean_text(c.item_name or "", 120) or None,
           "received_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "review_status": "needs_review"}
    # Same idempotency key twice → stored once.
    if CORRECTIONS.exists() and f'"id": "{c.id}"' in CORRECTIONS.read_text(encoding="utf-8"):
        return {**rec, "duplicate": True}
    _append(CORRECTIONS, rec)
    return rec


def _append(path: Path, record: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")


# Kept for older callers.
def normalize_menu_item(raw_item: dict) -> dict:
    """Normalize a scraped or submitted menu item."""
    return {
        "name": str(raw_item.get("name", "")).strip(),
        "price": raw_item.get("price"),
        "description": str(raw_item.get("description", "")).strip(),
    }
