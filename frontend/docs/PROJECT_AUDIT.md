# Project audit (24 Dec 2026)

**Source or build?** Original, maintainable source: React 19 + Vite 8 frontend (`frontend/`), FastAPI + MongoDB backend
(`backend/`, `scan_pay/`, owned by Deepthi), region packs (`regions/`). The `dist/` folders are build output only.

**Baseline before changes:** frontend self-test 114/114; browser suites (offline, sample, live, mixed, error, rate-limit,
regions, eat, trip) all pass; backend pytest 67 passed, 1 skipped. Main bundle 784 KB (234 KB gzipped).

## The suspected problems, checked against the code

| # | Suspected problem | Verdict | Evidence |
|---|---|---|---|
| 1 | Production app set to mock API mode | **Partly true** | Default mode is `auto`: when the backend is unreachable, every endpoint silently falls back to sample data (`src/api/http.js` `withFallback`). A "Server problem" pill shows, but the data itself is sample data. The shared preview link is built with `VITE_API_MODE=mock` on purpose. |
| 2 | Hard-coded localhost backend URL | **True (as default)** | `src/config/env.js`: `API_URL = VITE_API_URL || 'http://localhost:8000'`. A production build without `VITE_API_URL` points at localhost. |
| 3 | Incomplete Supabase configuration | **True** | `.env` has `VITE_SUPABASE_URL` / `ANON_KEY` slots, but the only use is reading a session in `AppContext.jsx`; no tables, no auth flow, no migrations. |
| 4 | Silent swipe submission failures | **True** | `recordSwipe()` (`src/api/client.js`) posts to `/swipes` and swallows every error with `.catch(() => null)`; the backend has no `/swipes` route. |
| 5 | Saved places only on the device | **True** | `loadSavedIds/persistSavedIds` use `localStorage` (`yp:saved`) only. |
| 6 | Inconsistent swipe gestures | **True** | Two drag implementations: `SwipeCard.jsx` (mobile) and `ImmersiveCard.jsx` (desktop), each with its own thresholds and exit logic; buttons call a third path. |
| 7 | Demo-only Group Swipe | **True** | `GroupSwipe.jsx` syncs with `BroadcastChannel`: works only between tabs of one browser; "Appa" is a built-in demo member. |
| 8 | Inconsistent API prefixes | **True** | Calls mix `/api/...` (team backend: places, menus, pricing, scan-pay, eat) with unprefixed `/places`, `/swipes`, `/me`, `/auth/*`, `/reports`, `/benchmarks`... (contract stub). |
| 9 | Exposed provider credentials | **Needs review, not leaked to Git** | `.env` is git-ignored and was never committed (checked `git ls-files` and history). But `VITE_GEOAPIFY_*` and `VITE_ORS_API_KEY` are compiled into the public JS bundle, so anyone can read them. They must be restricted by domain in the providers' dashboards, or moved behind a server proxy. |
| 10 | Large JavaScript bundles | **True** | Main chunk 784 KB (234 KB gz); `RobotStage` (three.js) 504 KB, lazy but started from Discover's first view. |
| 11 | Incomplete offline sync | **Partly true** | `src/state/outbox.js` is a solid idempotent outbox, but only reports use it. Swipes, saves and trips do not. |

## Other findings

- The FastAPI backend has **no authentication**: the app's `/auth/*` and `/me` calls exist only in the test stub, so
  live sign-in fails.
- Accounts, saved places, trips, swipes and group sessions have no server storage at all.
- Trip Plan is a single-day planner; there is no multi-day itinerary or opening-hours check.
- Accessibility and price data are mostly team estimates and are labelled so; that labelling must stay.
