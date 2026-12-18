# Yatra Pulse — test plan for the 19 Dec 2026 review

**Plan reference:** §10. Owner in brackets. "Automated" rows run with one command and must pass before the review.

## How to run what exists today

```bash
cd frontend
node src/utils/selfTest.js                          # rules: price, freshness, confidence, trips, clock
bash tests/run-all.sh                               # self-test + build + 5 browser runs (offline, sample, error, live, mixed)
```

`run-all.sh` drives a real Chrome through the whole app (Playwright) against: no backend, a broken
backend, a full contract stub and a half-built backend.

## 1. Unit tests

| Area | What | State |
|---|---|---|
| Price calculation [Deepthi, Sanjay] | Within / slightly / well above bands; peak × 1.2; per-km fares; under 3 prices → no verdict; under 10 → "indicative"; advice never accuses | Automated (`selfTest.js`) |
| Report status [Deepthi] | Trust-weighted verification; freshness windows (30 d lift/ramp/toilet, 365 d others); confidence decay; change report → Disputed, history kept; unknown never becomes "No" | Automated |
| Permissions [Sheetal] | Traveller can't moderate; owner-only edits; deleted user's reports keep no reporter id | To write (pytest) |
| Menu benchmark [Sanjay] | min / median / max from `puducherry_city_menus.json`; fair max = min(max, 1.5 × median) | To write (pytest) |

## 2. API integration [Sheetal]

- Sign-in → token → `/me` works; expired token → 401; other user's id → 403.
- `POST /places/{id}/accessibility-reports` twice with the same `Idempotency-Key` → one row.
- `/api/places`, `/api/menus/{id}`, `/api/pricing/benchmark`, `/api/scan-pay/analyze` return the shapes in `API_CONTRACT.md`.
- Frontend check: `bash tests/run-all.sh` "live" run uses `tests/contract-stub`; point it at the real backend with `VITE_API_URL`.

## 3. Database [Sheetal]

Constraints from `DATA_MODEL.md`: bad `value` rejected; duplicate vote rejected; `unknown` with a source rejected;
nearby search with PostGIS returns places inside 1 km of the Promenade in distance order.

## 4. Security [all] — see THREAT_MODEL.md

Five fake "no ramp" reports from one account must not flip a fact · rate limit on `/places` scraping ·
upload SVG / 30 MB / GPS-EXIF JPEG · prompt injection text on a bill · IDOR on report edit.

## 5. Accessibility (WCAG 2.2 AA) [Deepthi]

| Check | How | State |
|---|---|---|
| Every action works by keyboard (Tab, Enter, arrows on cards) | Manual pass + e2e uses roles/labels only | Partly automated |
| Visible focus | `:focus-visible` gold outline | Manual |
| Screen reader names for buttons, dialogs, regions | e2e finds every control by its accessible name | Automated |
| Not colour alone | Fact values show icon + word (Yes / No / Partly / Not known); verdicts show icon + text | Automated (text asserted) |
| Text size 115 % and 130 % without loss | Profile → Display and motion | Automated (115 %); manual for layout |
| Reduced motion | Profile switch + system setting | Automated (class applied) |
| No swiping needed | List view with Save buttons | Automated |
| Touch targets ≥ 44 px | `min-h-11`/`min-h-12` on controls | Manual spot check |
| No horizontal scroll at 360 px | e2e on 5 tabs | Automated |
| NVDA (Windows) and TalkBack (Android) walk-through: sign in as guest → find a place → read its facts → report a change | Manual, 15 min each | To do before review |

An automated scan passing is **not** proof the app is accessible.

## 6. AI evaluation [Sanjay, Sheetal]

20 labelled bills (`scan_pay`): line items and totals within ₹1; 20 RAG questions with known answers:
answer must cite a source or say "insufficient information". Record model, prompt version and score.

## 7. Load [Sheetal]

`/api/places` and `/api/menus/{id}` at 20 requests/s for 1 minute (e.g. `hey` or `k6`): p95 under 500 ms, no errors.

## 8. End-to-end (automated) [Deepthi]

Covered by `smoke.py` in all five backend states: onboarding (sign-up, Google, guest) · Discover swipe and list ·
place details and **accessibility facts** (unknowns shown, report a change, history) · community report with
verification progress · fair price and bill scan · trip plan and bus · Ask away · profile settings,
accessibility profile, export my data · offline banner and queued reports · phone layout.

Not covered yet: moderation (no moderator UI), menu upload pipeline.

## 9. User testing [all]

Before the review if possible, otherwise first week after: 3 people with different needs (wheelchair user,
low-vision user, parent with a stroller). Task: "Find a café you can get into and check its toilet."
Note time taken, where they got stuck, and whether they trusted the facts and why.
