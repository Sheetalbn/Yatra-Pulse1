# Yatra Pulse — architecture (plan §2)

**For:** whole team · **Status:** target architecture from the Improvements & Implementation Plan §2.
Most of it is backend and team work, so the frontend has not changed. Each item marked **Team decision** below
should be agreed before anyone starts on it.

## 2.1 Stack: what we use now and what the plan recommends

| Layer | Now | Plan's MVP baseline | Gap / who |
|---|---|---|---|
| Frontend | React 19 + Vite 8 + Tailwind 4, JavaScript | Next.js + React + TypeScript | **Team decision, after the review.** It needs a rewrite of the routing and build, so it is too risky to do before the review. Step 1 could be TypeScript on `src/api` and `src/utils` only (`allowJs`, file by file). |
| Backend API | FastAPI (Python) | FastAPI (Python) | Same. Sheetal. |
| Database | MongoDB | PostgreSQL + PostGIS + JSONB | **Team decision.** Schema is ready in `DATA_MODEL.md`. The frontend already reads the same field names, so the frontend doesn't change if the API keeps its responses. Sheetal. |
| Auth | Backend's own email/password + Google | Supabase Auth | **Team decision.** The frontend only needs a bearer token and `/me` (`src/api/auth.js`). Sheetal. |
| File storage | none (photos are links) | Supabase Storage / S3-compatible | Needed for evidence photos (frontend strips EXIF already). Sheetal. |
| Maps | Leaflet + OpenStreetMap tiles | MapLibre + OSM-based data | Leaflet with OSM already meets the plan's open-data goal. A MapLibre switch is optional and would need a vector-tile provider. Check tile terms either way. |
| Background jobs | n8n menu crawler | Python worker + Redis queue | **Team decision.** The plan says to drop n8n from the MVP. The crawler could run as a worker job writing `menus` / `menu_items`. Sanjay. |
| Cache / rate limit | none | Redis, when needed | Report limits are enforced in the browser only for now (`accessFacts.reportAllowed`); the server must enforce them too. Sheetal. |
| AI | Gemini (scan & pay), RAG | Ollama for dev/eval; one controlled service later | **Team decision.** One provider only. Sanjay / Sheetal. |
| Monitoring | `/health` check in the frontend | Structured logs, error tracking, metrics | Backend: JSON logs with request id. Frontend: an error boundary already exists; send errors to a tracker once one is chosen. |

The plan says **not** to add MongoDB, CockroachDB, Kubernetes, LangGraph, n8n or more than one model provider to
the MVP without a real need. We currently use MongoDB and n8n, so they are the two items to decide on.

## 2.2 One backend, split into modules

Use one deployable FastAPI app with these packages. Each owns its tables and routes. Other modules call it
through functions, never through its tables.

| # | Module | Routes the frontend uses today | Tables (`DATA_MODEL.md`) | Frontend file |
|---|---|---|---|---|
| 1 | Identity & profiles | `/auth/*`, `/me`, `/me/link`, `/me/password`, `/me/phone/verify` | users, accessibility_profiles | `src/api/auth.js`, `src/api/social.js` |
| 2 | Places & geo search | `/places`, `/areas`, `/facilities`, `/restaurants`, `/swipes` | places, place_sources | `src/api/client.js` |
| 3 | Accessibility reports & moderation | `/reports` | place_accessibility_attributes, accessibility_reports, report_votes, moderation_actions | `src/state/accessStore.js`, `src/state/outbox.js` |
| 4 | Menus & prices | `/api/places/`, `/api/menus/{place_id}`, `/api/pricing/benchmark`, `/benchmarks`, `/price/check`, `/bill/*`, `/api/scan-pay/analyze` | menus, menu_items, price_observations | `src/api/team.js`, `src/api/client.js` |
| 5 | Community & matching | (sample data only) | connections, community_posts | `src/api/social.js` |
| 6 | Notifications | (none yet) | notifications | — |
| 7 | AI orchestration | `/questions`, scan & pay | — (logs only) | `src/api/ask.js` |

Transport (`/bus/routes`, `/rides/quote`) can sit in module 2 until it grows.

Suggested backend layout:

```
backend/app/
  main.py                 # creates app, mounts routers
  core/                   # config, db session, auth dependency, logging
  modules/
    identity/   router.py service.py models.py schemas.py
    places/     ...
    access/     ...
    menus/      ...
    community/  ...
    notify/     ...
    ai/         ...
  workers/                # queue jobs: menu crawl, freshness sweep, retention
migrations/               # Alembic, versioned in Git
```

Split a module into its own service only if traffic, team ownership or reliability needs it.

## 2.2a Regions

Destination, trip type and month stay separate. The destination is a region pack (data in `regions/`); code reads
everything city-specific through a lookup (`src/regions/`, `backend/app/services/regions.py`), so a new region is a
new folder plus one line in `regions/index.json`, with no code change. Both sides check packs on load and refuse a
planned pack that holds data. Feature flags: `VITE_FEATURE_REGIONS`, `REGIONS_ENABLED` (both off by default).

## 2.3 Data ownership, integrity and retention

PostgreSQL is the source of truth. The full schema, indexes and rules are in `DATA_MODEL.md`. In short:

- Foreign keys, unique keys and check constraints on every table. Spatial GiST index on `places.geom`.
- Indexes on report status, place id, observation date and moderation status.
- Alembic migrations in Git. Multi-step updates (report + moderation action + fact update) run in one transaction.
- JSONB only for truly variable data (menu extraction raw output, report detail). Images and PDFs go to object storage; rows keep only the key.
- Retention: see "Retention and deletion" in `DATA_MODEL.md`.
