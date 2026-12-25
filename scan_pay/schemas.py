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
    # Bill-level charges, read separately so item prices are compared before tax (plan §5.3).
    tax_inr: Optional[float] = None
    service_charge_inr: Optional[float] = None
    grand_total_inr: Optional[float] = None


class ReferencePriceRecord(BaseModel):
    item_name: str
    min_fair_inr: float
    max_fair_inr: float
    unit: str = "per item"
    source_label: str = "Puducherry Public Menu"
    data_status: Literal["verified", "community", "demo"] = "community"
    updated_at: str = "2026-12-14"
    median_inr: Optional[float] = None
    max_observed_inr: Optional[float] = None
    sample_size: int = 0
    portion: Optional[str] = None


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
    # How much the comparison can be trusted (plan §5.3): sample size, median, "indicative" below 10.
    sample_size: int = 0
    median_inr: Optional[float] = None
    indicative: bool = True
    portion: Optional[str] = None


class ExtractionInfo(BaseModel):
    """Where a result came from (plan §5.2 step 8): stored with the result and returned to the app."""
    upload_id: str
    extraction_version: str
    prompt_version: str
    model: str
    extracted_at: str


class BillCharges(BaseModel):
    items_total_inr: float
    tax_inr: Optional[float] = None
    service_charge_inr: Optional[float] = None
    grand_total_inr: Optional[float] = None
    # Deterministic check: items + tax + service ≈ grand total (within 2 % or ₹2).
    adds_up: Optional[bool] = None


class ScanAndPayResponse(BaseModel):
    merchant_name: Optional[str]
    overall_readability: float = Field(ge=0.0, le=1.0)
    total_items_detected: int
    flagged_items_count: int
    items: list[ComparedLineItem]
    currency: str = "INR"
    charges: Optional[BillCharges] = None
    review_status: Literal["auto_checked", "needs_review"] = "auto_checked"
    review_reasons: list[str] = Field(default_factory=list)
    extraction: Optional[ExtractionInfo] = None
