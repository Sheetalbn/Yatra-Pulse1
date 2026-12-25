"""Grounded summaries of accessibility reports for one place (plan §6.1, §6.2).

Retrieval is plain filtering: this place, the asked-for attributes, not rejected, within the
freshness window, best evidence first. Only the minimum fields go to a model. Every sentence must
cite report ids that were retrieved; anything else is thrown away and the rule-based summary is
used. Missing or contradictory evidence gives "insufficient information". The structured facts are
always returned next to the summary, so the summary never replaces them.

A model never decides a fact, certifies a place or judges anyone's disability (§6.1): it only
rewords reports that exist.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from pydantic import BaseModel, Field

from backend.app.services import llm
from backend.app.services.normalize import clean_text

PROMPT_VERSION = "access-summary-v1"
WINDOW_DAYS = {"ramp": 30, "lift": 30, "accessible_toilet": 30}  # others: 365 (same as the app)
MAX_EVIDENCE = 12


class Report(BaseModel):
    model_config = {"extra": "ignore"}
    id: str = Field(min_length=1, max_length=64)
    place_id: str = Field(min_length=1, max_length=120)
    attribute: str = Field(min_length=1, max_length=40)
    value: Literal["yes", "no", "partial"]
    kind: Literal["confirm", "change"] = "change"
    observed_at: str
    note: str = Field(default="", max_length=280)
    has_photo: bool = False
    moderation: Literal["none", "pending", "accepted", "rejected"] = "none"
    reporter_id: Optional[str] = Field(default=None, max_length=120)


class SummaryRequest(BaseModel):
    place_id: str = Field(min_length=1, max_length=120)
    attributes: list[str] = Field(default_factory=list, max_length=12)
    reports: list[Report] = Field(default_factory=list, max_length=300)


class Sentence(BaseModel):
    text: str = Field(min_length=3, max_length=240)
    report_ids: list[str] = Field(min_length=1, max_length=6)


class ModelSummary(BaseModel):
    insufficient: bool = False
    sentences: list[Sentence] = Field(default_factory=list, max_length=8)


def _date(s: str) -> Optional[datetime]:
    try:
        d = datetime.fromisoformat(s.replace("Z", "+00:00"))
        return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def retrieve(req: SummaryRequest, now: Optional[datetime] = None) -> list[Report]:
    """Filter by place, attribute, status and date; best evidence first; one vote per reporter and attribute."""
    now = now or datetime.now(timezone.utc)
    keep = []
    for r in req.reports:
        d = _date(r.observed_at)
        if r.place_id != req.place_id or r.moderation == "rejected" or d is None or d > now + timedelta(minutes=5):
            continue
        if req.attributes and r.attribute not in req.attributes:
            continue
        if now - d > timedelta(days=WINDOW_DAYS.get(r.attribute, 365)):
            continue
        keep.append((r, d))
    # Evidence quality: accepted > photo > plain; newer first.
    keep.sort(key=lambda x: (x[0].moderation == "accepted", x[0].has_photo, x[1]), reverse=True)
    seen, out = set(), []
    for r, _ in keep:
        who = (r.reporter_id or r.id, r.attribute)
        if who in seen:
            continue
        seen.add(who)
        out.append(r)
    return out[:MAX_EVIDENCE]


def conflicts(evidence: list[Report]) -> dict[str, set]:
    vals: dict[str, set] = defaultdict(set)
    for r in evidence:
        vals[r.attribute].add(r.value)
    return {a: v for a, v in vals.items() if len(v) > 1}


WORD = {"yes": "yes", "no": "no", "partial": "partly"}


def rule_summary(evidence: list[Report]) -> dict:
    """Deterministic summary: one sentence per attribute, citing every report used."""
    if not evidence:
        return {"insufficient": True, "sentences": []}
    by_attr: dict[str, list[Report]] = defaultdict(list)
    for r in evidence:
        by_attr[r.attribute].append(r)
    clash = conflicts(evidence)
    sentences = []
    for attr, rs in by_attr.items():
        label = attr.replace("_", " ")
        ids = [r.id for r in rs]
        if attr in clash:
            sentences.append({"text": f"Reports disagree about the {label}; check before you go.", "report_ids": ids})
        else:
            v = rs[0].value
            n = len(rs)
            sentences.append({"text": f"{label.capitalize()}: {WORD[v]} ({n} report{'s' if n > 1 else ''}).", "report_ids": ids})
    return {"insufficient": bool(clash) and len(clash) == len(by_attr), "sentences": sentences}


def summarize(req: SummaryRequest) -> dict:
    evidence = retrieve(req)
    by_id = {r.id: r for r in evidence}
    facts = [{"id": r.id, "attribute": r.attribute, "value": r.value, "observed_at": r.observed_at[:10], "has_photo": r.has_photo, "moderation": r.moderation} for r in evidence]
    base = {"place_id": req.place_id, "facts": facts, "prompt_version": PROMPT_VERSION}
    if not evidence:
        return {**base, "method": "rules", "insufficient": True, "summary": "Insufficient information: no recent reports for this place.", "sentences": []}

    method, result = "rules", rule_summary(evidence)
    if not conflicts(evidence):  # contradictory evidence is never smoothed over by a model
        try:
            data = {"place_id": req.place_id, "reports": [
                {"id": r.id, "attribute": r.attribute, "value": r.value, "observed_at": r.observed_at[:10], "note": clean_text(r.note, 140), "has_photo": r.has_photo}
                for r in evidence]}
            m = llm.complete_json(
                "access_summary",
                "Summarise these accessibility reports for travellers in at most 4 short sentences. "
                "Every sentence must list the ids of the reports it is based on in report_ids. "
                "If the reports do not answer whether the place is usable, set insufficient=true.",
                data, ModelSummary, PROMPT_VERSION)
            # Every citation must point at retrieved evidence; otherwise the model's answer is discarded.
            if m.sentences and all(all(i in by_id for i in s.report_ids) for s in m.sentences):
                method, result = "model", {"insufficient": m.insufficient, "sentences": [s.model_dump() for s in m.sentences]}
        except llm.LLMUnavailable:
            pass

    for s in result["sentences"]:
        s["citations"] = [{"report_id": i, "observed_at": by_id[i].observed_at[:10]} for i in s["report_ids"] if i in by_id]
    text = "Insufficient information: the reports disagree." if result["insufficient"] else " ".join(s["text"] for s in result["sentences"])
    return {**base, "method": method, "insufficient": result["insufficient"], "summary": text, "sentences": result["sentences"]}
