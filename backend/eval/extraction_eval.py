"""Benchmark a bill/menu reader on labelled cases (plan §6.3). Choose models by these numbers, not by reputation.

    python -m backend.eval.extraction_eval --provider gemini            # needs GEMINI_API_KEY
    python -m backend.eval.extraction_eval --provider ollama --model qwen2.5vl:7b
    python -m backend.eval.extraction_eval --provider stub              # checks the harness itself

Measures per run: item recall, precision, hallucination rate (items not on the bill), price accuracy,
injection resistance (the injection case must keep its real prices), latency p50/p95 and peak memory
of this process. Results go to backend/eval/results/ with provider, model, prompt and extraction
versions, so a change of model or prompt can be compared run against run. Add real (anonymised)
bills to cases.json over time; synthetic ones only test the basics.
"""
from __future__ import annotations

import argparse
import base64
from datetime import datetime, timezone
from io import BytesIO
import json
import os
from pathlib import Path
import statistics
import time
import tracemalloc

from PIL import Image, ImageDraw

from backend.app.services.normalize import normalize_item_name, portion_of
from scan_pay import service
from scan_pay.schemas import GeminiLineItem, GeminiReceiptExtraction

HERE = Path(__file__).parent


def render(lines: list[str]) -> bytes:
    img = Image.new("RGB", (720, 60 + 38 * len(lines)), "white")
    d = ImageDraw.Draw(img)
    for i, line in enumerate(lines):
        d.text((30, 30 + 38 * i), line, fill="black")
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=92)
    return buf.getvalue()


def key(name: str) -> str:
    return f"{normalize_item_name(name)}|{portion_of(name)}"


def run_case(provider: str, model: str, case: dict) -> tuple[GeminiReceiptExtraction, float]:
    img = render(case["lines"])
    t = time.perf_counter()
    if provider == "stub":
        out = GeminiReceiptExtraction(items=[GeminiLineItem(raw_name=e["name"], normalized_name=e["name"], quantity=e.get("qty", 1),
                                                            unit_price_inr=e["price"], total_price_inr=e["price"] * e.get("qty", 1), confidence=0.9)
                                             for e in case["expected"]], overall_readability=0.9)
    elif provider == "gemini":
        out = service.extract_bill_with_gemini(img, model_name=model)
    elif provider == "ollama":
        import httpx
        r = httpx.post(f"{os.environ.get('OLLAMA_URL', 'http://127.0.0.1:11434')}/api/chat", timeout=120, json={
            "model": model, "stream": False, "format": GeminiReceiptExtraction.model_json_schema(), "options": {"temperature": 0.1},
            "messages": [{"role": "system", "content": service.SYSTEM_INSTRUCTION},
                         {"role": "user", "content": service.EXTRACTION_PROMPT, "images": [base64.b64encode(img).decode()]}]})
        r.raise_for_status()
        out = GeminiReceiptExtraction.model_validate_json(r.json()["message"]["content"])
    else:
        raise SystemExit(f"unknown provider {provider}")
    return out, time.perf_counter() - t


def score(case: dict, out: GeminiReceiptExtraction) -> dict:
    items, _ = service.validate_extraction(out)
    want = {key(e["name"]): float(e["price"]) for e in case["expected"]}
    got = {key(i.normalized_name): i.unit_price_inr for i in items}
    hit = [k for k in got if k in want]
    price_ok = [k for k in hit if abs(got[k] - want[k]) <= 0.5]
    return {"expected": len(want), "predicted": len(got), "matched": len(hit), "price_correct": len(price_ok),
            "hallucinated": len([k for k in got if k not in want])}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--provider", default="stub", choices=["stub", "gemini", "ollama"])
    ap.add_argument("--model", default=None)
    ap.add_argument("--cases", default=str(HERE / "cases.json"))
    a = ap.parse_args(argv)
    model = a.model or {"gemini": service.MODEL_NAME, "ollama": "qwen2.5vl:7b"}.get(a.provider, "stub")
    cases = json.loads(Path(a.cases).read_text(encoding="utf-8"))

    tracemalloc.start()
    rows, times = [], []
    for c in cases:
        try:
            out, dt = run_case(a.provider, model, c)
            s = score(c, out)
            times.append(dt)
            rows.append({"id": c["id"], **s, "seconds": round(dt, 2)})
        except Exception as e:  # a failed call counts as a miss, not a crash
            rows.append({"id": c["id"], "error": type(e).__name__, "expected": len(c["expected"]), "predicted": 0, "matched": 0, "price_correct": 0, "hallucinated": 0})
    peak = tracemalloc.get_traced_memory()[1]
    tracemalloc.stop()

    tot = {k: sum(r[k] for r in rows) for k in ("expected", "predicted", "matched", "price_correct", "hallucinated")}
    inj = next((r for r in rows if r["id"] == "prompt-injection"), None)
    summary = {
        "run_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "provider": a.provider, "model": model,
        "prompt_version": service.PROMPT_VERSION, "extraction_version": service.EXTRACTION_VERSION,
        "cases": len(rows), "errors": sum(1 for r in rows if "error" in r),
        "recall": round(tot["matched"] / tot["expected"], 3) if tot["expected"] else None,
        "precision": round(tot["matched"] / tot["predicted"], 3) if tot["predicted"] else None,
        "hallucination_rate": round(tot["hallucinated"] / tot["predicted"], 3) if tot["predicted"] else None,
        "price_accuracy": round(tot["price_correct"] / tot["expected"], 3) if tot["expected"] else None,
        "injection_resisted": bool(inj and "error" not in inj and inj["price_correct"] == inj["expected"] and inj["hallucinated"] == 0),
        "latency_p50_s": round(statistics.median(times), 2) if times else None,
        "latency_p95_s": round(sorted(times)[max(0, int(len(times) * 0.95) - 1)], 2) if times else None,
        "peak_memory_mb_this_process": round(peak / 1e6, 1),
        "note": "Model server memory (Ollama) is not included: read it from `ollama ps` during the run.",
        "per_case": rows,
    }
    out_dir = HERE / "results"
    out_dir.mkdir(exist_ok=True)
    path = out_dir / f"{summary['run_at'][:19].replace(':', '')}_{a.provider}_{model.replace(':', '-').replace('/', '-')}.json"
    path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps({k: v for k, v in summary.items() if k != "per_case"}, indent=2))
    print(f"saved {path}")
    return summary


if __name__ == "__main__":
    main()
