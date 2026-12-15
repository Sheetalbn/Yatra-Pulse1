from typing import Literal, Optional
from pydantic import BaseModel, Field


class GeminiLineItem(BaseModel):
    raw_name: str
    normalized_name: str
    quantity: int = 1
    unit_price_inr: float
    total_price_inr: float
    confidence: float


class GeminiReceiptExtraction(BaseModel):
    merchant_name: Optional[str] = None
    currency: str = "INR"
    items: list[GeminiLineItem] = Field(default_factory=list)
    overall_readability: float = 0.0


class ReferencePriceRecord(BaseModel):
    item_name: str
    min_fair_inr: float
    max_fair_inr: float
    unit: str = "per item"
    source_label: str = "Puducherry Public Menu"
    data_status: Literal["verified", "community", "demo"] = "community"
    updated_at: str = "2026-12-14"


VerdictType = Literal[
    "Within Expected Range",
    "Slightly Above Range",
    "Significantly Above Local Rates",
    "Insufficient Data",
    "Low Confidence - Verify Manually",
]


class ComparedLineItem(BaseModel):
    raw_name: str
    normalized_name: str
    quantity: int = Field(ge=1)
    detected_unit_price_inr: float = Field(gt=0)
    confidence: float = Field(ge=0.0, le=1.0)
    verdict: VerdictType
    fair_min_inr: Optional[float] = None
    fair_max_inr: Optional[float] = None
    percent_above_max: float = 0.0
    source_label: Optional[str] = None
    data_status: Optional[str] = None
    updated_at: Optional[str] = None
    guidance: str


class ScanAndPayResponse(BaseModel):
    merchant_name: Optional[str]
    overall_readability: float = Field(ge=0.0, le=1.0)
    total_items_detected: int
    flagged_items_count: int
    items: list[ComparedLineItem]
