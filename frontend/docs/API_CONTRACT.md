# API contract

Two back ends, one rule each:

- **Supabase** (Postgres + Auth + Realtime) owns everything that belongs to a person: profile, preferences, swipes,
  saved places, trips, group sessions and votes, reports. The app talks to it with `@supabase/supabase-js` and the
  **anon key only**; Row Level Security decides what each user may read or write.
- **FastAPI** (Deepthi's backend, `backend/`) owns shared reference data and anything that needs a secret: places,
  menus, price benchmarks, bill scanning, AI helpers, map-provider proxies. Every route is under `/api/`. Routes that act
  for a user check the Supabase access token (`Authorization: Bearer <jwt>`, verified with the project's JWT secret).

All new paths use the `/api/` prefix. The old unprefixed paths (`/places`, `/swipes`, `/me`...) are kept only by the
test stub for backwards compatibility and are not used by new code.

## Supabase tables (see `supabase/migrations/`)

| Table | Key columns | Who can read | Who can write |
|---|---|---|---|
| `profiles` | `id` (= auth user), `display_name`, `home_town`, `prefs` jsonb | owner | owner |
| `destinations` | `id` text, `region_id`, `category`, `name`, `lat`, `lng`, `data` jsonb | everyone | service role (seed / admin) |
| `destination_images` | `destination_id`, `url`, `credit`, `licence` | everyone | service role |
| `swipe_decisions` | `user_id`, `destination_id`, `decision` (`save`/`skip`), `client_id` (idempotency), `undone_at` | owner | owner (insert; undo = set `undone_at`) |
| `saved_places` | `user_id`, `destination_id` | owner | owner |
| `trips` | `id`, `user_id`, `title`, `start_date`, `days`, `from_place`, `region_id`, `budget` | owner, group members | owner |
| `trip_items` | `trip_id`, `day`, `position`, `destination_id`, `start_minute`, `visit_minutes`, `kind` | via trip | via trip owner |
| `group_sessions` | `id`, `code` (6 chars), `owner_id`, `region_id`, `status` | members | owner (create, close) |
| `group_members` | `session_id`, `user_id`, `display_name` | members of the session | self (join, leave) |
| `group_votes` | `session_id`, `user_id`, `destination_id`, `vote` | members | self |
| `group_matches` (view) | destinations every member voted `save` on | members | — |
| `reports` | `user_id`, `destination_id`, `kind`, `body` jsonb, `client_id` | owner; moderators | owner (insert) |
| `price_observations` | `user_id`, `item`, `amount_inr`, `region_id`, `observed_at` | everyone (aggregates) | authenticated (insert) |

RPC functions (security definer, schema `public`, each checks `auth.uid()` itself):

- `record_swipe(destination_id text, decision text, client_id uuid) → swipe_decisions` — idempotent on `client_id`;
  also adds/removes the saved place in the same transaction.
- `undo_swipe(client_id uuid) → swipe_decisions` — marks the decision undone and reverses its saved-place effect.
- `join_group(code text, display_name text) → group_sessions`.
- `migrate_guest_data(payload jsonb) → int` — copies a guest's saved ids and swipes into the new account once.

Realtime: clients subscribe to `group_votes` and `group_members` changes filtered by `session_id`.

## FastAPI (`/api/...`)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/places/` | none | reference places |
| GET | `/api/menus/{place_id}` | none | |
| GET | `/api/pricing/benchmark?item=` | none | |
| POST | `/api/scan-pay/analyze` | optional | bill photo → lines (AI reads the photo only) |
| GET | `/api/eat/restaurants?city=` | none | flag `EAT_GUIDE_ENABLED` |
| POST | `/api/suggest/reasons` | none | flag `SUGGEST_AI_ENABLED` |
| GET | `/api/me/verify` | Supabase JWT | returns the user id the server sees (used to check the JWT setup) |

## Client rules

- Every mutation carries a `client_id` (UUID) so retries are idempotent.
- Mutations go through the outbox: saved locally first, sent when online, retried with back-off, never dropped silently.
- Reads are cancelled with `AbortController` when the screen changes.
- Errors are shown with a retry button; sample data is used only in the explicit offline demo (`VITE_API_MODE=mock`).

---

# Existing endpoint reference (kept as it was)

The section below is the contract the app used before the MVP work. New code follows the rules above; these endpoints
stay documented because the FastAPI backend and the test stub still serve them.

# Yatra Pulse — Frontend ⇄ FastAPI contract (v1)

**For the backend developer.** This is exactly what the web frontend calls today (`src/api/client.js`).
Build the endpoints in any order: until an endpoint exists, the frontend uses its built-in
sample data for that endpoint only and shows **"Sample"** in the *Data source* panel.

- Base URL: `VITE_API_URL` (default `http://localhost:8000`). No path prefix.
- JSON everywhere, **snake_case** field names, exactly as in `WEB_CONTEXT.md` §4.
- Lists may be a bare array **or** `{ "items": [...] }`.
- Errors: FastAPI's default `{ "detail": "message" }`. The message is shown to the user for 4xx.
- An endpoint that is not built yet must answer **404, 405 or 501** (FastAPI does 404/405 by default) — the frontend then falls back to sample data. Any 5xx also falls back, but is flagged as "Backend error".
- Timeouts: 8 s (30 s for `/bill/scan`).
- Every record should carry `data_status` (`verified` | `community` | `demo`), `source_label` and `updated_at`.
  Records without `data_status` are shown as **Unverified**.
- No auth in v1. Routing, maps and address search are **not** backend work (frontend uses Geoapify / OpenRouteService directly).

## CORS (needed first)

```python
from fastapi.middleware.cors import CORSMiddleware
app.add_middleware(CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:4173", "https://<your-vercel-app>.vercel.app"],
    allow_methods=["*"], allow_headers=["*"])
```

## Endpoints, in suggested build order

| # | Method & path | Feature | Frontend falls back to sample if missing |
|---|---|---|---|
| 1 | `GET /health` | all | yes (just marks server "not reachable") |
| 2 | `GET /places` · `GET /places?ids=a,b` · `GET /places/{id}` | Discovery, map | yes |
| 3 | `GET /facilities?lat&lng&needs&types` | Access routing | yes |
| 4 | `GET /benchmarks` | Fair price | yes |
| 5 | `POST /price/check` | Scan Before You Pay | yes |
| 6 | `POST /reports` | Community reports | yes (kept on the device) |
| 7 | `GET /reports?limit=` · `GET /reports/status/{target_id}` · `GET /places/{id}/reports?limit=` | Reports | yes |
| 8 | `POST /bill/explain` | Scan Before You Pay | yes |
| 9 | `POST /bill/scan` (OCR) | Scan Before You Pay | yes (sample lines, clearly labelled) |
| 10 | `GET /feed` | Discovery | yes — and if only `/places` exists, the frontend ranks it itself |
| 11 | `POST /swipes` · `POST /views` | Discovery analytics | yes (fire-and-forget) |

---

### 1. `GET /health`
```json
{ "status": "ok", "version": "0.1.0" }
```

### 2. Places
`GET /places` → `Place[]` (all tourist spots, stores and eateries).
`GET /places?ids=promenade-beach,arikamedu` → only those (any order).
`GET /places/{id}` → `Place` or 404.

```json
{
  "id": "promenade-beach", "name": "Promenade (Rock) Beach", "category": "beach",
  "lat": 11.933, "lng": 79.8358, "short_desc": "…", "est_spend_inr": { "min": 0, "max": 150 },
  "tags": ["sunset", "free-entry"],
  "accessibility": { "wheelchair": "yes", "step_free_entry": true, "seating": true, "shade": false, "effort": "easy" },
  "popularity_score": 98, "peace_score": 4, "quiet_hours": "5:30–7 AM", "local_vouches": 0,
  "is_hidden_gem": false, "daily_exposure_cap": null, "etiquette_note": null,
  "story": { "title": "…", "text_en": "…", "duration_sec": 60 },
  "header_gradient": "from-sky-500 to-amber-300",
  "data_status": "demo", "source_label": "Demo data — team estimate", "updated_at": "2026-12-14"
}
```
Stores and eateries are places with `category` `food` or `market` and tag `"store"`; family-run ones add `"family-run"`.
Optional (computed from reports): `report_count`, `community_closed`.

### 3. `GET /facilities`
Query: `lat`, `lng`, `needs` (comma list of `wheelchair`, `senior_visual`, `parent`; empty = Standard), `types` (comma list; empty = all).
Without `lat/lng` → every facility (used for the Comfort Score).
Return `Facility[]` with community reports **already applied** (a verified "closed" sets `is_open: false`, `data_status: "community"`). The frontend does the ranking/walk times itself, so plain records are fine.

```json
{
  "id": "fac-wctoilet-01", "name": "Accessible Toilet, Bharathi Park", "type": "wheelchair_toilet",
  "lat": 11.9341, "lng": 79.8346, "is_open": false, "hours": "6 AM – 8 PM", "is_free": true, "fee_inr": 0,
  "accessibility": { "wheelchair": true, "baby_change": false, "audio_or_tactile": false, "shaded": true, "seating": true },
  "reliability_score": 0.55, "last_verified_at": "2026-12-13", "report_count": 3,
  "data_status": "demo", "source_label": "…", "updated_at": "2026-12-14"
}
```
`type` ∈ `toilet, wheelchair_toilet, water, hospital, parking, rest_area, baby_care, bus_stop, ramp`.

### 4. `GET /benchmarks` → `PriceBenchmark[]`
Distance fares (auto, bus, cab) are a `unit: "minimum"` row with `base_km` and `per_km_key` pointing to its `unit: "per_km"` row.
```json
{ "id": "auto-base", "item_key": "auto_rickshaw", "item_name": "Auto-rickshaw fare (minimum)", "category": "transport",
  "unit": "minimum", "min_inr": 40, "max_inr": 60, "base_km": 2, "per_km_key": "auto_rickshaw_km",
  "sample_size": 18, "aliases": ["auto"], "data_status": "demo", "source_label": "Demo estimate — not an official rate", "updated_at": "2026-12-14" }
```

### 5. `POST /price/check`
```json
{ "item_key": "auto_rickshaw", "quoted_inr": 250, "is_peak_or_premium": false, "km": 4.2, "qty": 1 }
```
→
```json
{ "verdict": "Significantly Above Local Rates", "fair_min": 76, "fair_max": 115, "pct_over": 117,
  "source_label": "…", "updated_at": "2026-12-14", "data_status": "demo", "sample_size": 18,
  "advice": "Most visitors pay up to about ₹115 for this. You could kindly ask for a price breakdown…" }
```
Rules: `WEB_CONTEXT.md` §6b (peak = max × 1.2; verdict bands 0 / ≤25 % / >25 %; `Insufficient Data` when `sample_size < 3`).
Advice must be polite — never "scam" or "cheat". Reference implementation: `src/utils/priceRules.js`.

### 6. `POST /reports`
```json
{ "id": "uuid-from-client", "target_type": "facility", "target_id": "fac-toilet-01", "target_name": "Public Toilet near Gandhi Statue",
  "issue": "closed", "note": "Locked at 4 pm", "has_photo": false, "lat": 11.9335, "lng": 79.8356, "gps_accuracy_m": 12,
  "reported_inr": null, "created_at": "2026-12-14T10:22:00Z", "reporter_trust": 0.55 }
```
`target_type` ∈ `facility | place | price`; `issue` ∈ `closed | broken_ramp | wrong_price | missing_utility`.
→
```json
{ "ok": true, "report": { "...": "stored report" },
  "summary": { "count": 2, "weight": 1.1, "verified": false, "remaining_reports": 1, "progress": 73 } }
```
Trust weighting (abstract §4): weight = recency (half-life 48 h) × reporter trust × small GPS/photo bonus; verified when the summed weight of same-target same-issue reports in 7 days ≥ 1.5. Reference: `src/utils/trustRules.js`.
Photo upload is not in v1 (`has_photo` flag only).

### 7. Report reads
`GET /reports?limit=200` → newest first, each report plus its issue summary:
```json
[{ "id": "…", "target_type": "facility", "target_id": "fac-toilet-01", "target_name": "…", "issue": "closed", "note": "…",
   "created_at": "…", "reported_inr": null, "gps_accuracy_m": 12,
   "count": 2, "weight": 1.1, "verified": false, "remaining_reports": 1, "progress": 73 }]
```
`GET /reports/status/{target_id}` →
```json
{ "count": 2, "issues": [{ "issue": "closed", "count": 2, "weight": 1.1, "verified": false, "remaining_reports": 1, "progress": 73 }],
  "latest": [ /* up to 3 reports, newest first */ ], "reported_prices": 0, "avg_reported_inr": null }
```
`GET /places/{id}/reports?limit=12` → reports on that place **plus** facilities within 500 m, same row shape as `/reports` plus
`"about": "place" | "nearby"` and `"distance_m"`.

### 8. `POST /bill/explain`
```json
{ "lines": [{ "name": "Seafood Platter", "qty": 1, "amount_inr": 1450 }, { "name": "Service Charge 10%", "qty": 1, "amount_inr": 169 }] }
```
→ same shape as `explainBill()` in `src/utils/priceRules.js`: `{ lines:[…one per input line, same order…], total, service_charge_total, total_without_service_charge, flagged_count }`.
Each line adds `kind` (`item | tax | service_charge`), `verdict`, and for items `matched`, `unit_price`, `fair_min`, `fair_max`, `sample_size`, `advice`; service-charge lines add `flag`, `info`, `tip`.
If the line count differs from the input, the frontend ignores the server lines and uses its own check.

### 9. `POST /bill/scan` (OCR — backend team)
`multipart/form-data` with one field `file` (JPEG; EXIF already stripped on the device).
→ `{ "lines": [{ "name": "Masala Dosa", "qty": 2, "amount_inr": 180 }], "confidence": 0.82 }`
The user can edit every line before it is checked (abstract §5).

### 10. `GET /feed`
Query: `mode` (`popular|quiet`), `budget_max`, `categories` (comma; `all`), `radius_km` (empty = any), `lat`, `lng`.
→ `Place[]` ranked, each optionally with `distance_m`, `fairness_pick`, `at_calm_limit`, `calm_alternative: {id,name}`.
Rules: `WEB_CONTEXT.md` §6c, reference `src/utils/feedRules.js`.

### 11. Analytics (fire-and-forget)
`POST /swipes` `{ "place_id": "…", "dir": "right", "at": "ISO" }` · `POST /views` `{ "place_id": "…" }` → anything 2xx.

---

## How to test the backend against the frontend
1. Run the backend on `:8000`, then the frontend with `VITE_API_MODE=live npm run dev` — every failure now shows as an error instead of sample data.
2. Open the **Data source** pill (top of the sidebar) — each endpoint shows **Live**, **Sample** or **Error**.
3. `node tests/contract-stub/server.mjs` is a **test-only** stand-in implementing this contract; diff its answers with yours.

---

## Trip Planner (v1.9.0)

All three are optional: until the backend has them, the app uses its built-in
sample data (marked "Unverified" in the UI) and its own fare estimates.

### `GET /areas`
Area guides used to show "Famous in …" and "Must-try food" at every stop.
```json
[{ "id": "white-town", "name": "White Town (French Quarter)", "lat": 11.9335, "lng": 79.8335, "radius_km": 0.9,
   "famous_for": ["Our Lady of Angels church", "..."],
   "must_try": [{ "name": "Croissants", "note": "French bakeries on Rue de Bussy" }],
   "data_status": "verified|community|unverified" }]
```
`must_try` may also be a list of plain strings.

### `GET /restaurants` (optional `?tier=local|budget|premium|luxury`)
```json
[{ "id": "r-1", "name": "…", "tier": "budget", "cuisine": "Café", "lat": 11.93, "lng": 79.83,
   "price_inr": { "min": 200, "max": 450 }, "known_for": "Croissants", "veg": false,
   "data_status": "unverified", "source_label": "Menu checked by team", "updated_at": "2026-12-15" }]
```
`price_inr` = typical spend for ONE person for ONE meal. The app picks restaurants
within 3 km of a stop that match the traveller's tier (or start at or below a typed amount).

### `POST /rides/quote`
Request:
```json
{ "from": { "lat": 11.93, "lng": 79.83 }, "to": { "lat": 11.88, "lng": 79.82 },
  "km": 7.4, "minutes": 22, "people": 4, "needs": ["wheelchair"] }
```
Response — one row per app + ride type, cheapest first:
```json
[{ "id": "uber-go", "app": "Uber", "ride": "Go", "cls": "bike|auto|cab|suv", "seats": 4,
   "vehicles": 1, "per_vehicle": { "min": 180, "max": 230 }, "total": { "min": 180, "max": 230 },
   "per_person": { "min": 45, "max": 58 }, "pickup_min": 7, "minutes": 31,
   "available": true, "note": "", "live": false }]
```
Set `live: true` only for prices actually fetched from a ride app; the UI then says
"Live quote". `vehicles` must be `ceil(people / seats)`. Mark rows `available: false`
with a `note` when unsuitable (e.g. bike/auto for a wheelchair user).
The frontend's estimator (`src/utils/tripRules.js → compareRideApps`) is the reference.

### `GET /bus/routes` (v1.10.0)
Town bus corridors used to say **which bus to take** and whether one runs at that time.
```json
[{ "id": "cuddalore-road", "routes": ["22A", "22B", "27A"], "towards": "Veerampattinam (Cuddalore Road)",
   "first": "05:20", "last": "20:40", "trips_per_day": 45, "every_min": null,
   "note": "Runs down Cuddalore Road via Ariyankuppam",
   "stops": [{ "id": "bus-stand", "name": "Puducherry Bus Stand", "lat": 11.9335, "lng": 79.8135 },
             { "id": "chunnambar", "name": "Chunnambar Boat House", "lat": 11.8835, "lng": 79.8165,
               "egress_note": "Boat across the backwater to Paradise Beach" }],
   "data_status": "unverified", "source_label": "PRTC timetable" }]
```
- The first stop of every corridor must be the hub (Puducherry Bus Stand) — the app plans one change there.
- Give `first`/`last` (HH:MM) and either `trips_per_day` or `every_min`; leave them `null` if unknown
  (the app then says "Timetable not published").
- `routes` may be empty for corridors served by many unnumbered buses (set `label`, e.g. "ECR buses").

### Place photos
Send `image_url` (+ optional `image_credit`, `image_link`) on a place to use your own photo.
Otherwise the app looks up a freely licensed photo on Wikipedia/Wikimedia Commons in the browser
(using the place's `photo: { titles, query }` hints) and shows the author + licence on the card.

## Sign in (v1.12.0)

The frontend has a sign-in / create-account page. It does NOT do authentication itself — it calls these.
Until they exist, sign-in creates a **sample account** on that device only (labelled "Sample account").
Passwords are never stored by the frontend.

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| POST | `/auth/login` | `{ email, password }` | `{ access_token, user: { id, name, email } }` · 401 wrong password |
| POST | `/auth/register` | `{ name, email, password }` (password 8+ chars) | same as login · 409 email already used |
| POST | `/auth/forgot-password` | `{ email }` | 200 (always, so emails can't be probed) |
| GET | `/auth/oauth/{google\|facebook\|phone}?redirect=<url>` | — | optional: redirect flow; come back to `redirect` |

After sign-in every request carries `Authorization: Bearer <access_token>`. Use it to tie saves,
trip plans and reports to the user. Visitors may also continue as a guest (no token).

## Accounts and profile settings (v1.13.0)

Social sign-in setup and token verification: see **docs/SOCIAL_LOGIN.md**.
All `/me` calls carry `Authorization: Bearer <access_token>`.

User object returned everywhere:
```json
{ "id": "u1", "name": "Asha Kumar", "email": "asha@example.com", "email_verified": true,
  "phone": "+919876543210", "phone_verified": true, "avatar_url": "https://…",
  "providers": ["google"], "has_password": true,
  "prefs": { "needs": ["wheelchair"], "group": 4, "food": "budget" } }
```

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| POST | `/auth/social` | `{ provider: "google"\|"facebook", access_token }` | `{ access_token, user }` (verify the token with the provider!) |
| GET | `/me` | — | user |
| PATCH | `/me` | any of `{ name, email, phone, avatar_url, prefs, age, gender, nationality, language, home_city, emergency_name, emergency_phone }` (personal fields are optional and private to the user; return them in `user`) | `{ user, pending: { email?, phone? } }` |
| POST | `/me/phone/verify` | `{ code }` | `{ user }` · 400 wrong/expired code |
| POST | `/me/password` | `{ current_password \| null, new_password }` | 200 · 403 wrong current password |
| POST | `/me/link` | `{ provider, access_token }` | `{ user }` · 409 already used by another account |
| DELETE | `/me/link/{provider}` | — | `{ user }` |
| DELETE | `/me` | — | 200; delete the profile, saves and trips; keep reports anonymised |

- **Changing email or phone must be confirmed.** Don't apply a new email until the user clicks a link sent
  to it; don't apply a new phone until `/me/phone/verify` gets the SMS code. Return the new value in
  `pending` so the app shows "We sent a link / code".
- Phone numbers arrive in E.164 (`+919876543210`). 409 if another account uses the email/phone.
- `avatar_url` may arrive as a small `data:image/jpeg;base64,…` (256 px) — store it as a file and return a URL.

## Ask away — public Q&A (v1.14.0)

Reddit-style questions and answers. **Public only: no private/direct messages exist, by design.**
Reject posts containing phone numbers, emails or "DM me" (the frontend blocks them too: `contactProblem` in src/api/ask.js).
Reading is open; posting, voting and reporting need `Authorization: Bearer`.

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| GET | `/questions?sort=hot\|new\|top&topic=&q=&place_id=` | — | `[Question]` (or `{ items: [Question] }`) |
| POST | `/questions` | `{ title (10–140), body (≤2000), topic, place_id? }` | `Question` |
| GET | `/questions/{id}` | — | `{ question: Question, answers: [Answer] }` |
| POST | `/questions/{id}/answers` | `{ body, parent_id? }` (parent = an answer → a reply, one level) | `Answer` |
| POST | `/questions/{id}/vote` · `/answers/{id}/vote` | `{ value: 1 \| -1 \| 0 }` | `{ score, my_vote }` |
| POST | `/questions/{id}/report` · `/answers/{id}/report` | `{ reason }` | 200 |
| DELETE | `/questions/{id}` · `/answers/{id}` | — | 200 (author only, else 403) |

```json
Question: { "id": "q1", "title": "…", "body": "…", "topic": "transport|food|access|sights|stay|safety|other",
            "place_id": "paradise-beach", "place_name": "Paradise Beach", "author": { "id": "u1", "name": "Asha", "avatar": "" },
            "created_at": "2026-12-16T08:00:00Z", "score": 14, "my_vote": 1, "answers_count": 3 }
Answer:   { "id": "a1", "body": "…", "author": {…}, "created_at": "…", "score": 9, "my_vote": 0, "replies": [Answer] }
```
Hot ranking used by the frontend: `(score + answers × 0.5 + 1) / (hours_old + 2)^1.5`.

## Places: street address (v1.15.0)
Place objects may carry `address` (string, e.g. "99 Mission Street, Heritage Town, Puducherry 605001") and
`address_verified` (bool). When `address` is missing the app looks up the street itself with Geoapify reverse
geocoding and labels it "approx. street".

## Team backend routes in use (v1.16.0)
The shared FastAPI app (`uvicorn backend.app.main:app`, port 8000) serves these under `/api`. The frontend
calls them through `src/api/team.js` whenever the matching route above answers 404.

| Frontend need | Team route | Owner |
|---|---|---|
| Read a bill photo | `POST /api/scan-pay/analyze` (multipart `file`, `is_peak_or_premium`) | Sanjay |
| Fair range for a dish | `GET /api/pricing/benchmark?item=` | Sheetal / Sanjay's data |
| Restaurants (map, Trip Plan) | `GET /api/places/` | Sheetal |
| One restaurant's menu | `GET /api/menus/{place_id}` | Sheetal |
| Connection check | `GET /health` | Sheetal |

## Accessibility facts and offline reports (v1.18.0, proposed)

From the Improvements & Implementation Plan §1.2–1.4 and §8. Until these routes exist the app keeps
reports on the device and labels them "kept on this device only". Full table design: `docs/DATA_MODEL.md`.

### Idempotency (all POSTs that create a report)

The app sends `Idempotency-Key: <id>` and the same `id` in the body. It retries with the **same key**
after a network error or when the device comes back online. The server must store the key and, on a
repeat, return the first answer (200/201) without creating a second row. 404/405/501 tells the app the
route isn't ready; it then stops retrying and keeps the item on the device.

### Place and facility objects: optional `access_facts`

```json
"access_facts": [
  { "key": "ramp", "value": "partial", "detail": "Ramp at side door, steep (about 1:8)",
    "source_type": "team_survey", "observed_at": "2026-12-10T09:30:00Z", "verified_at": "2026-12-15T11:00:00Z",
    "confirmations": 2, "disputes": 0 }
]
```

- `key`: one of `step_free_entrance, ramp, door_width, parking_dropoff, lift, circulation, seating,
  accessible_toilet, shade, visual_support, hearing_support, quiet_space`.
- `value`: `yes | no | partial | unknown`. Leave a key out (or send `unknown`) when nobody has seen it.
  **Never** send `no` for missing data.
- `source_type`: `official | team_survey | community | estimate`. Never "certified".
- The app works out freshness (Current, Needs reconfirmation, Outdated, Disputed, Unverified) and
  confidence itself; the server may also send `status` and `expires_at`.
- Without `access_facts` the app reads the older `accessibility` object and shows those facts as
  "Team estimate", Unverified. A missing field stays unknown.

### `POST /places/{place_id}/accessibility-reports`

```json
{ "id": "obs-promenade-beach-ramp-m4x2k1-ab12c", "place_id": "promenade-beach", "attribute": "ramp",
  "value": "no", "kind": "change", "note": "Ramp blocked by a cart", "has_photo": false,
  "observed_at": "2026-12-18T05:10:00Z", "submitted_at": "2026-12-18T05:10:00Z" }
```

`kind` is `confirm` (still true) or `change`. → `201 { "report": { …, "moderation": "pending" } }`.
A `change` must not overwrite the published fact; it adds a dispute until moderated.

### `GET /places/{place_id}/accessibility-reports?limit=20`

→ reports newest first (for the fact's history list). Reporter shown only as "traveller".

### `POST /reports` (existing)

Now also sent with `Idempotency-Key`; the body `id` is the key.

## Routes, place identity and corrections (v1.23.0, proposed)

All three POSTs use the same idempotency key rule as accessibility reports. Until the backend has
them, the app keeps the items on the device (outbox status `device_only`). Each needs a signed-in user;
the server sets `reporter_id` from the token and ignores any value in the body.

### `POST /route-observations`
A barrier seen on a walking route. Never changes a place's facts.
```json
{ "id": "uuid (idempotency key)", "type": "steps|no_kerb_ramp|blocked_footpath|narrow|broken_surface|steep|flooding|no_footpath",
  "lat": 11.9335, "lng": 79.8338, "note": "≤ 280 chars", "observed_at": "ISO-8601" }
```
`lat`/`lng` are rounded to 4 decimals (~11 m) by the app. → `201 { "id", "moderation": "pending" }`

### `GET /route-observations?bbox=minLng,minLat,maxLng,maxLat`
Accepted barriers in the box, newest first: `[{ id, type, lat, lng, note, observed_at }]`. No reporter ids.

### `POST /places/{place_id}/corrections`
```json
{ "id": "uuid", "field": "name|address|location|hours|category|closed|duplicate", "value": "≤ 200 chars", "note": "≤ 280 chars" }
```
Goes to the moderation queue; the place changes only after a moderator accepts it. → `201 { "id", "moderation": "pending" }`

### Place objects: optional `sources`
`"sources": [{ "provider": "osm|geoapify|menu|yatra|user", "id": "provider's id", "name": "name in that source", "label": "attribution text" }]`.
The app shows them under "Sources" and also merges duplicates itself (`src/utils/placeIdentity.js`); a backend
that already returns one canonical place per real place with all its sources is preferred.

## Menus, prices and AI (v1.24.0, team backend, live)

Implemented in the team backend; full rules in the repo `README.md`.

- `GET /api/pricing/benchmark?item=` adds `match_type` (`exact` | `family`), `sufficient`, `indicative`, `portion`,
  `observed_from`, `observed_to`, `min_observed_inr`, `max_observed_inr`, `fair_max_inr`, `note`. `min_fair_inr`/`max_fair_inr`
  are null below 3 comparable prices.
- `POST /api/scan-pay/analyze` adds `currency`, `charges {items_total_inr, tax_inr, service_charge_inr, grand_total_inr, adds_up}`,
  `review_status` (`auto_checked` | `needs_review`), `review_reasons[]`, `extraction {upload_id, extraction_version, prompt_version, model, extracted_at}`;
  each item adds `sample_size`, `median_inr`, `indicative`, `portion`. 503 when the reader is busy.
- `POST /api/menus/ingest` multipart `file` (PDF, JPEG, PNG, WebP, text), `place_id`, `source_type`, `usage_rights`, `source_url?`
  → `{published, needs_review, rejected, items: [NormalizedMenuItem]}`. 10 per hour per IP.
- `POST /api/menus/{place_id}/corrections` `{id, issue, item_name?, correct_price_inr?, note?, reporter_role}` → 201 `{id, review_status, duplicate}`. 20 per day per IP.
- `POST /api/access/summary` `{place_id, attributes?, reports[]}` → `{summary, sentences[{text, report_ids, citations[{report_id, observed_at}]}], facts[], insufficient, method}`.

## Eat guide (behind `EAT_GUIDE_ENABLED`, default off; 404 when off)

- `GET /api/eat/restaurants?city=chennai&limit=20` → `{city, source_label: "IndiaRestros", source_url, status: ok|unavailable,
  checked, left_out_without_menu, items: [{id, name, city, area, address, lat, lng, cuisines[], cost_for_two|null,
  source_label, source_url, as_of, verification, dishes: [{name, price|null, veg|null, category}]}]}`. Only restaurants
  with 3+ priced dishes. Cached 6 h (`INDIARESTROS_CACHE_TTL`). No phone numbers.
- `GET /api/eat/dishes?q=dosa&city=chennai` → `{city, q, status, items: [{dish, price, veg, restaurant}]}`, cheapest first,
  unpriced rows dropped.
- Bad city or query: 422. IndiaRestros unreachable: `status: "unavailable"`, `items: []` (never another city's data).

## Regions (Tamil Nadu item 1, behind `REGIONS_ENABLED`, default off)

- `GET /api/regions/` → `{schema_version, updated_at, default_region: "puducherry", count, items: [{id, name, status:
  live|planned, kind, district, state, pack_version, map: {center, zoom, bounds}, coverage: {<dataset>: verification}}]}`
- `GET /api/regions/{id}` → the whole pack (`regions/<id>/region.json`). Both are 404 while the flag is off.
- Optional `region` (query, or form field on `/api/scan-pay/analyze`) on `/api/places/`, `/api/menus/{place_id}`,
  `/api/pricing/benchmark`. Absent or `puducherry`: the answer is byte-identical to before. A planned region:
  `count: 0`, `items: []`, `verification: "not_known"`; the benchmark keeps its keys with every price `null`,
  `sample_count: 0` and a note starting "Not known"; a scan compares against nothing. Never another region's data.
  Unknown id, or any other region with the flag off: 404.

## Rate limits (improvement 1, behind flags)

Any endpoint may answer **429 Too Many Requests** when `RATE_LIMITS_ENABLED` is on (and the v1.24 per-route limits
always): headers `Retry-After` (seconds), `X-RateLimit-Limit`, `X-RateLimit-Remaining`; body
`{"detail": "...", "retry_after": 42, "limit": "3 per minute"}`. CORS must expose `Retry-After`.
Successful answers carry `X-RateLimit-Limit` / `X-RateLimit-Remaining` when global limits are on.
`GET /health/limits` → `{"global_limits": bool, "storage": "memory" | "redis"}`.

App side (`VITE_FEATURE_RATE_LIMIT_UI=true`): one calm banner with a countdown, Try again held until the wait ends,
reads never swap in sample data on a 429, reports made while limited are kept and sent by the outbox after `Retry-After`.
