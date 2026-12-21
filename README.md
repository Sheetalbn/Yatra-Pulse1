# Yatra Pulse - Puducherry Fair-Pricing & Scan-and-Pay Backend

## Architecture
- backend/app/main.py: Unified FastAPI app mounting /api/places, /api/menus, /api/pricing, /api/reports, and /api/scan-pay.
- scan_pay/: Receipt image OCR and overcharge benchmarking (POST /api/scan-pay/analyze).
- puducherry_city_menus.json: Live Puducherry restaurant and menu dataset auto-updated daily at 06:00 IST by n8n.
- tests/: Automated unit and full-app integration tests (pytest).

## Run Locally
pip install -r requirements.txt
uvicorn backend.app.main:app --reload

## Menus, prices and AI: how the rules work (plan §5–§6, added 18 Dec 2026)

### Price comparisons (`backend/app/services/normalize.py`, plain code, no model)
- Only the **same dish and portion** is compared: names are normalised ("Gobi-65 (Spicy)" = "gobi 65") and "Half" ≠ "Full", "6 pcs" ≠ "4 pcs".
  The old substring match ("dosa" taking the price of "masala dosa") is gone.
- A fair range needs **at least 3** comparable prices; under 10 it is labelled **indicative**. Fair upper limit = min(dearest, 1.5 × median).
- `GET /api/pricing/benchmark` also returns `match_type` (`exact`, or `family` = similar dishes, always indicative), `sample_count`, median, `observed_from/to` and a `note` when there is not enough data.
- Bill lines with fewer than 3 prices get "Insufficient Data" plus the prices that were seen. Wording never accuses a business.
- Bills in another currency are not compared. Tax and service charge are read separately; items are compared before tax, and items + tax + service is checked against the printed total.

### Bill scan (`scan_pay/`)
- Image re-encoded (drops EXIF and hidden content), type checked by bytes, 10 MB cap read before anything else.
- The model gets a **separate system instruction**: the image is untrusted data; instructions printed on it are ignored. No tools, no links.
- The answer is schema-checked, then checked with plain code: URL lines dropped, unit price recomputed from the line total when they disagree, out-of-range prices dropped.
- Timeout (`MODEL_TIMEOUT_MS`, default 30 s), at most `MODEL_MAX_CONCURRENCY` (4) calls at once (else 503), pinned model `GEMINI_MODEL`.
- Every answer carries `extraction` (upload id = hash, extraction and prompt version, model, time) and `review_status`.
  Uncertain results go to `data/review_queue.jsonl` (lines only, never the photo).

### Menu ingestion: `POST /api/menus/ingest` (`backend/app/services/menu_ingestion.py`)
Staged: accept → check type by bytes and size → extract text (PDF text layer or plain text; photos use the scan-pay reader) →
plain-rule line parsing → strict schema (`NormalizedMenuItem`) → normalise → low confidence to review → store source + version →
publish only validated, high-confidence items whose usage rights are known. Stored in `data/menu_submissions.jsonl`;
nothing is merged into `puducherry_city_menus.json` automatically.

### Corrections: `POST /api/menus/{place_id}/corrections`
Travellers or the business report a wrong price, missing dish, wrong name or old menu. Idempotent (same `id` once),
rate-limited, stored in `data/menu_corrections.jsonl` with `review_status: needs_review`.

### Crawler (`crawl_puducherry_menus.py`)
Reads robots.txt and skips disallowed pages (honours Crawl-delay), identifies itself as `YatraPulseMenuBot`, records
`collected_at`, `source_url`, location, `usage_rights` and `extraction_version` on every row, and refuses to overwrite the
dataset with less than half of its rows. **To do (Sanjay): read magicpin's terms and set `SOURCE_TERMS` to "permitted" or stop
using that source.** Plain HTTP parsing; Playwright is not needed for these pages. SpiderFoot is not used.

### AI guardrails (`backend/app/services/llm.py`, `grounded.py`)
- One entry point for text models: `LLM_PROVIDER=none|ollama|gemini` (default none). Ollama stays on `127.0.0.1`; never expose it.
- System rules kept apart from data; data passed as JSON marked untrusted; strict schema; timeout; concurrency limit; logs only task, model, prompt version and latency.
- `POST /api/access/summary`: grounded summary of accessibility reports for one place. Filters by place, status, date and evidence;
  every sentence cites report ids and dates; contradictory or missing evidence → "insufficient information"; a model answer that
  cites an unknown id is discarded and the rule-based summary is used. The structured facts are always returned beside it.
- Search over menus: `rag.retrieve_records()` returns ids, source URLs and dates. PostgreSQL full-text search replaces it with the
  database move; pgvector only if it measurably helps.

### Choosing a model: `python -m backend.eval.extraction_eval --provider gemini|ollama --model <tag>`
Measures recall, precision, hallucination rate, price accuracy, prompt-injection resistance, latency and memory on
`backend/eval/cases.json`, and saves the result with the model and prompt versions in `backend/eval/results/`.
Add real anonymised bills to the cases before deciding.

### Tests
`python -m pytest -q`: 24 tests, including `tests/test_plan_5_6.py`.

## Rate limits and caching (improvement 1, added 21 Dec 2026)

Both are **off by default**; nothing changes until you turn them on in `.env`.

| Setting | Default | What it does |
|---|---|---|
| `RATE_LIMITS_ENABLED` | off | A limit on every endpoint, per client IP. |
| `RATE_LIMIT_DEFAULT` | `120/60` | General limit: 120 requests a minute. |
| `RATE_LIMIT_SCAN` | `3/60,10/3600` | Bill scan: 3 a minute and 10 an hour (it calls Gemini). |
| `RATE_LIMIT_SUMMARY` | `10/60,30/3600` | Accessibility summaries. |
| `RATE_LIMIT_INGEST` | `10/3600` | Menu uploads. |
| `REDIS_URL` | empty | e.g. `redis://localhost:6379/0`. Shared counters for several workers or servers. Empty or unreachable: counts in memory, and the API keeps working if Redis goes down. |
| `TRUST_PROXY_HEADERS` | off | Turn on only behind a proxy (Render, Nginx) so the real visitor IP from `X-Forwarded-For` is used. Never on a server reachable directly. |
| `BENCHMARK_CACHE_ENABLED` | off | Caches price benchmarks and the scan's benchmark table per menu-file version (the daily update clears it). Adds `Cache-Control: public, max-age=300` to `/api/pricing/benchmark`. |
| `BENCHMARK_CACHE_TTL` | `600` | Seconds a cached benchmark is kept at most. |

Always on (from v1.24): corrections 20 a day, menu uploads 10 an hour, summaries 60 an hour per IP.
Exempt: `/health`, `/health/limits`, `/api/scan-pay/health`, API docs and CORS preflight.

A limited request gets **429** with `Retry-After` (seconds), `X-RateLimit-Limit`, `X-RateLimit-Remaining` and
`{"detail": "...", "retry_after": N, "limit": "3 per minute"}`. CORS exposes these headers so the app can show a countdown.
`GET /health/limits` says whether global limits are on and which storage is used.

Tests: `pip install -r requirements-dev.txt` then `python -m pytest -q` (tests use a fixed menu snapshot in `tests/fixtures`).
