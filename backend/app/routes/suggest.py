"""Trip suggestions: AI rewording only (SUGGEST_AI_ENABLED, default off).

The app picks and ranks places with fixed rules (frontend src/utils/suggest.js). This route only turns each
place's facts into one friendly line. The model sees the facts as untrusted data, may not add facts, and its
answer is dropped when it names an id we did not send, runs long, or uses a number that is not in the facts.
Any failure → method "rules" and the frontend shows the facts as they are.
"""
from __future__ import annotations

import os
import re
from typing import List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from backend.app.services import llm

router = APIRouter()
PROMPT_VERSION = "suggest-reasons-v1"
MAX_LEN = 180


def enabled() -> bool:
    return os.getenv("SUGGEST_AI_ENABLED", "false").strip().lower() in {"1", "true", "yes", "on"}


class Item(BaseModel):
    id: str = Field(..., max_length=80)
    name: str = Field(..., max_length=120)
    facts: List[str] = Field(..., min_length=1, max_length=6)


class Weather(BaseModel):
    temp_c: int
    rain_chance: int


class Context(BaseModel):
    destination: str = Field(..., max_length=60)
    from_: Optional[str] = Field(None, alias="from", max_length=60)
    part_of_day: str = Field(..., max_length=20)
    weather: Optional[Weather] = None


class ReasonRequest(BaseModel):
    items: List[Item] = Field(..., min_length=1, max_length=8)
    context: Context


class Reason(BaseModel):
    id: str
    text: str


class ModelReasons(BaseModel):
    reasons: List[Reason]


def _ok(text: str, item: Item, context: Context) -> bool:
    if not text.strip() or len(text) > MAX_LEN:
        return False
    allowed = " ".join(item.facts) + " " + context.model_dump_json()
    return all(n in allowed for n in re.findall(r"\d+", text))


@router.post("/reasons")
def reasons(req: ReasonRequest):
    if not enabled():
        raise HTTPException(status_code=404, detail="Not Found")
    by_id = {i.id: i for i in req.items}
    try:
        m = llm.complete_json(
            "suggest_reasons",
            "For each place, write ONE friendly sentence (under 25 words) telling a traveller why it suits them, "
            "using only that place's facts and the trip context. Do not add opening hours, prices, distances or "
            "anything not in the facts. Answer as {\"reasons\": [{\"id\": ..., \"text\": ...}]}, one per place id.",
            {"places": [i.model_dump() for i in req.items], "trip": req.context.model_dump(by_alias=True)},
            ModelReasons,
            PROMPT_VERSION,
        )
    except llm.LLMUnavailable:
        return {"method": "rules", "prompt_version": PROMPT_VERSION, "reasons": []}
    good = [{"id": r.id, "text": r.text.strip()} for r in m.reasons if r.id in by_id and _ok(r.text, by_id[r.id], req.context)]
    return {"method": "model" if good else "rules", "prompt_version": PROMPT_VERSION, "model": llm.model_name(), "reasons": good}
