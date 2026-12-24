# Implementation plan

**Goal:** turn Yatra Pulse into a dependable MVP: real accounts and storage, one reliable swipe engine, finished core
screens, measured performance.
**Architecture:** hybrid. Supabase for user data (RLS, Realtime); FastAPI for reference data, AI and secrets.
**Stack:** React 19, Vite 8, Tailwind 4, Motion 15, React Bits, Supabase JS 2, PostgreSQL 16, FastAPI, Playwright, Vitest.

## Global constraints

- Puducherry keeps working offline as today; nothing labelled verified without evidence; "Not known" for unknown data.
- AI never decides prices, scores, totals or rankings.
- No service-role key in the client. No paid resources.
- Every new feature behind a flag until its gate passes.

## Order and gates

| Phase | Deliverable | Gate (must be shown, not assumed) |
|---|---|---|
| 1 | Audit + these docs | Each suspected issue confirmed or rejected with file references |
| 2 | `supabase/migrations`, RLS, RPCs, seed; `supabase/tests` | Migrations apply on a clean database; RLS tests prove user A cannot read or change user B's rows; idempotent swipe and undo tested |
| 2b | Client data layer (`src/data/`) with outbox | Unit tests: retry, idempotency, rollback on failure, guest → account migration |
| 3 | Tokens + base components, `docs/DESIGN_SYSTEM.md` | Contrast of every text/background pair ≥ 4.5:1 (measured) |
| 4 | New swipe engine (`src/swipe/`) | 30 swipes in a row, rapid alternation, undo, refresh, offline and keyboard, in a real browser on phone and desktop sizes |
| 5–7 | React Bits in place; Saved, multi-day Trip Plan, real Group Swipe, PWA | Each screen's actions work in the browser; two-session group test |
| 8 | Bundle split, lazy heavy parts | Measured Lighthouse numbers recorded |
| 9 | Browser QA at 6 sizes | Screenshots reviewed, console clean |
| 10 | Release notes, checklist, score | All checks run; open items listed honestly |

## Review focus (most likely to bite real users)

1. Flaky mobile network mid-swipe: decision must not be lost or doubled.
2. A guest who saved 10 places then signs up: the places must follow them.
3. Two people in a group voting at the same moment: one match, not two.
4. A trip day that is too long or hits a closed place: the planner says so instead of silently overfilling.
5. Low-end Android: the deck must stay smooth and the first screen must not wait for three.js.
