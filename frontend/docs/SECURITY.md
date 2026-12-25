# Yatra Pulse — security, privacy and trust checklist (plan §3)

**For:** Sheetal (backend, auth, database), Sanjay (menus, AI), Deepthi (frontend). **Status:** 18 Dec 2026.
✅ done · 🟡 partly done · ⬜ not done. "Frontend" items are in the app today. Everything marked **Backend** must be
enforced on the server: the browser can be changed by anyone, so hiding a button is not security.
Threats and tests: `THREAT_MODEL.md`. Tables and retention: `DATA_MODEL.md`.

## 3.1 Authentication and authorisation

| Item | State | Where / what to do |
|---|---|---|
| Maintained identity provider | 🟡 | Frontend supports Supabase Auth and Google (`src/api/auth.js`). Backend still has its own email/password. **Backend:** move to Supabase Auth (team decision, `ARCHITECTURE.md`). |
| Roles: traveller, contributor, moderator, administrator | ⬜ | **Backend:** a `role` column on `users` (default `traveller`; `contributor` after the first accepted report; `moderator`/`administrator` set by an admin only). FastAPI dependency `require_role("moderator")` on every moderation route. The app never decides a role. |
| Authorisation on the server and in the database | ⬜ | **Backend:** every write checks owner or role (stops IDOR, threat #11). With Supabase/PostgreSQL also add row-level security policies, e.g. a user can update only their own profile and delete only their own posts. |
| Short-lived access tokens, secure sessions | 🟡 | The app sends a bearer token. The token is kept in `localStorage` (`yp:auth`), which an XSS bug could read. **Backend:** access tokens ≤ 15 min with refresh-token rotation; better, an `HttpOnly; Secure; SameSite=Lax` cookie, and the frontend then stops storing the token. |
| Account recovery, email verification | 🟡 | Frontend has "Forgot password", shows email/phone verified state, and asks for an SMS code for a new number. **Backend:** send the reset and verification emails; single-use links that expire in 30 min. |
| Optional multi-factor authentication | ⬜ | **Backend:** Supabase Auth TOTP. Required for moderators and admins. |
| Least-privilege service credentials | ⬜ | **Backend:** separate DB users for the API (no DDL), migrations and the worker. The Supabase service key only on the server. Gemini key only in the scan-pay service. |

## 3.2 Protect user data

| Item | State | Where / what to do |
|---|---|---|
| HTTPS everywhere, encryption at rest | 🟡 | Hosting (Vercel/Render) is HTTPS only. **Backend:** managed PostgreSQL / storage with encryption at rest; `Strict-Transport-Security` header. |
| Secrets not in the bundle or Git | 🟡 | `.env` is git-ignored; Gemini and DB keys are server-only. **Gap:** `VITE_GEOAPIFY_*` and `VITE_ORS_API_KEY` are browser keys, so they are in the bundle. Restrict them by HTTP referrer in each provider's console now; later route search and routing through the backend so no key ships. |
| Minimal disability/health data | ✅ | Accessibility profile is a checklist of place features you want (ramp, toilet…), never a diagnosis. Optional, explained, saved on the device, editable, deletable (Profile › Accessibility). |
| No live location or travel history shown to others | ✅ | Nothing shows another user's position. Report locations are rounded to ~11 m and never displayed. No travel history is shared. |
| Ask before precise location; manual option | ✅ | GPS only after "Use my GPS" or "Add my location" (report form; v1.23 no longer asks automatically). Area picker and default Promenade otherwise. The nearby reconfirm prompt is off by default and checks position on the device only. |
| Strip EXIF from uploads | ✅ | All photo inputs re-encode in the browser (`src/utils/image.js`). **Backend:** strip again on the server; never trust the client. |
| Retention, export, deletion | 🟡 | Export my data (no tokens), delete accessibility data, delete history/route reports, delete account — all in Profile. Retention table in `DATA_MODEL.md`. **Backend:** retention jobs and server-side export/delete. |
| No personal data to an external LLM | 🟡 | v1.24: one guarded model service (`backend/app/services/llm.py`, off by default) sends only the minimum report fields, marked untrusted, and logs no content. Ask away sends only the question text, topic and place, never the profile or location. Bill scan sends only the bill photo (EXIF stripped). **Backend (Sanjay):** keep it that way; log nothing personal from model calls. |

## 3.3 Defend APIs and uploads

| Item | State | Where / what to do |
|---|---|---|
| Validate and normalise input on the server | 🟡 | Frontend normalises every response (`normalize.js`) and caps lengths. **Backend:** Pydantic models with `max_length`, enums and ranges on every route; reject unknown fields. |
| Per-user and per-IP rate limits | 🟡 | Frontend: 1 report per fact per person per day, 20 a day. Backend (v1.24): per-IP limits on menu upload, corrections and access summary. Improvement 1 (flag `RATE_LIMITS_ENABLED`, off by default): a limit on every endpoint, stricter for bill scan (3/min, 10/h) and summaries (10/min, 30/h), Redis-backed with memory fallback, `TRUST_PROXY_HEADERS` for proxies. Still open: per-user limits once the backend has accounts. **Backend:** `slowapi` or Redis: sign-in 5/min per IP+account, reports 20/day per user, `/places` 60/min per IP. |
| Request size, file type, malware scan | 🟡 | Done for bill scan and menu upload (v1.24): size read-limited, type checked by bytes, images re-encoded, SVG refused, PDFs text-only. Still to do: ClamAV scan, and the same for evidence photos once stored. Plan: **Backend:** body limit 1 MB (8 MB for image routes); accept only JPEG/PNG/WebP by magic bytes, not by extension; re-encode with Pillow; ClamAV scan before storing. Never accept SVG. |
| Signed, time-limited URLs for private files | ⬜ | **Backend:** evidence photos in a private bucket; signed URLs valid 10 min, only for moderators and the reporter. |
| No SQL injection | 🟡 | **Backend:** SQLAlchemy / parameterised queries only; no string-built SQL (today: MongoDB — no `$where`, no raw operators from user input). |
| XSS, CSRF, SSRF, IDOR | 🟡 | XSS: React escapes text; no `dangerouslySetInnerHTML` on user content. CSRF: bearer tokens are not sent automatically; if cookies are adopted, use `SameSite` + a CSRF token. SSRF: **Backend** must not fetch URLs given by users (menu crawler: allow-list of hosts). IDOR: see 3.1. Add a Content-Security-Policy header at the host (after testing map, Google sign-in and photo hosts). |
| Abuse reporting, blocking, moderation | 🟡 | Report on every question, answer and reply; "Hide this person" on Ask away (v1.23, device-side); no private messages. Moderation states on accessibility reports, route barriers and place corrections. **Backend:** moderation queue screens, server-side block list, ban action in `moderation_actions`. |
| Security logs without secrets | ⬜ | **Backend:** JSON logs with request id, user id, route, status; never passwords, tokens, full GPS, photos or message bodies. Keep 30 days. |

## Frontend changes in v1.23.0 for §3

- Report form: location is opt-in ("Add my location"), rounded to ~11 m before sending.
- Ask away: "Hide this person" and a list of hidden people with "Show again".
- Profile: delete recently viewed places, route reports and corrections; counts shown under "Your data".
- Nearby reconfirm prompt: off by default, explained, position never stored or sent.

## §6.4 Prompt injection (v1.24)

Bill photos, menus, scraped pages and user notes are treated as data. The scan-pay reader and `llm.py` keep system
instructions separate, tell the model to ignore instructions inside the data, give it no tools or links, validate every
answer against a schema and then with plain code, and fall back to rules. Tested: a bill line with a URL is dropped, an
"ignore your rules" merchant name has no effect, a summary citing an unknown report id is discarded.
