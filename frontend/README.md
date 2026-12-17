# Yatra Pulse — Puducherry pilot (web)

**Your Destination. Your Budget. Your Comfort.**
React 19 + Vite + Tailwind v4 + framer-motion + react-leaflet. Runs fully offline on demo seed data (`VITE_DEMO_MODE=true`).

## Run it

```powershell
npm install
copy .env.example .env      # macOS/Linux: cp .env.example .env
npm run dev                 # http://localhost:5173
```

Check the business rules: `node src/utils/selfTest.js` (25 checks).
Production build: `npm run build` → `dist/`.

## What's inside

| Tab | What it does |
|---|---|
| **Discover** | Tinder-style swipe deck (drag, ← → keys, or Skip / Details / Save buttons). Most Popular vs Quiet & Local, budget / category / distance filters, Peace Score, local vouches, etiquette notes, hidden-gem calm limit, Heritage Story audio, details drawer with nearest toilets/water and typical prices. **Group Swipe** button lives here. |
| **Fair Price** | Quick Check (auto fare by km, food, rentals, tickets, shopping, +20 % peak toggle) and Scan Bill (camera/upload with real EXIF stripping, sample bills, editable OCR lines, per-line verdicts, service-charge note + how to ask politely). |
| **Yatra Access** | Leaflet map with three layers — **tourist spots** (teardrop pins), **stores & eateries** (square pins) and **facilities** (round pins) — type chips, Open-only, synced list, reliability, closed-facility reroute banner with "Route to alternative" (approximate dashed line). |
| **Saved** | Saved trip, total ₹ estimate, Comfort Score ring, weakest-stop warnings with "Show on map". |

Access needs are **multi-select** (top bar and Group Swipe): Wheelchair, Senior & Visual Assist (one combined option), Parents + Baby — pick any mix, or Standard for none. They change ranking, warnings and walking speed everywhere. Senior & Visual Assist also turns on high contrast, larger text, slower walking speed (60 m/min) and `aria-live` announcements.

## v1.4 — backend integration & testing (see docs/STATUS.md)

- Talks to the FastAPI backend (`VITE_API_URL`) with per-endpoint fallback to sample data; `VITE_API_MODE=auto|live|mock`.
- Data source pill shows Live / Sample per endpoint; sample and unverified data are always labelled.
- Loading, error and empty states with Try again on every screen; URL per tab; Get there routing from cards and saved stops.
- API contract for the backend: `docs/API_CONTRACT.md`. Tests: `npm run test:rules`, `npm run test:e2e` (needs Python + Playwright: `pip install playwright && playwright install chromium`).

## v4 changes — dark home hero with a 3D guide

- Discover now opens on a dark hero built from the "Iris" spec: Figtree headline, violet "Start swiping" pill, and an interactive Three.js robot (`src/three/robotScene.js`, mounted by `components/RobotStage.jsx`).
- The robot follows the pointer (head turns, pupils track, arms bob, blinks, idles after 3.5 s) **and reacts to the cards**: looks toward a card while you drag it, cheers (hop + arms up + wide pupils) when you save, shakes its head when you skip, tilts its head when you flip.
- Models: the Higgsfield GLB head (~9 MB) and arm load from CloudFront. If they take longer than 12 s, fail, or the phone is on Data Saver / 2G, a built-in robot with the same visor, eyes and antenna is used instead.
- Three.js loads as a separate file after the cards, so the swipe deck is usable straight away. Rendering pauses when the hero is off-screen or the tab is hidden.
- Swipe deck, filters and buttons are restyled for the dark stage (violet Save button).

## v3 changes

- **Interactive city cards**: new type (Plus Jakarta Sans), full-bleed hero with the name on it, 3D hover tilt, green/red glow while dragging, Save/Skip badges that grow with the drag, buttons that react to the drag, heart burst on save, haptic tap on phones, deck progress bar.
- **Flip cards**: tap the picture, press ↑, or **Flip** — the back shows the place's **report history** (this place + toilets/ramps/water within 500 m), live as soon as anyone reports.
- **Report history** screen: Saved → *Report history* (also in the sidebar and after every report) with Verified / Waiting counts and filters.
- **Bus and cab fares**: Quick Check → *Auto · Bus · Cab* with From → To or km. Distance fares are any benchmark with `unit: 'minimum'` + `per_km_key`.
- **Map speed + API credits**:
  - Geoapify tiles (key 1) instead of the slow free OSM server; Geoapify search + walk/drive routes (key 2); OpenRouteService for step-free wheelchair routes.
  - Credit savers: 1× tiles only, tiles load when panning stops, small tile buffer, map locked to Puducherry, tile cache service worker (`public/tile-cache-sw.js`, 7 days), routes/search cached in localStorage (7/30 days), search debounced and answered from our own places first.
  - Map code no longer pulls in `react-dom/server` (map download 374 KB → 178 KB) and is pre-loaded in the background after the first screen.

### API keys

Keys live in `.env` (`VITE_GEOAPIFY_TILES_KEY`, `VITE_GEOAPIFY_API_KEY`, `VITE_ORS_API_KEY`) and `.env` is in `.gitignore`. Browser apps always expose their keys to visitors, so in the Geoapify dashboard restrict both keys to your site's domain (and `localhost` for dev) before you share the link. On Vercel, add the same three variables in Project → Settings → Environment Variables.

## v2 changes

- **Skip / Save**: labelled buttons (Skip · Details · Save) and clean "Save" / "Skip" badges while dragging.
- **Real routes**: "Route here" fetches a real walking route (OSRM foot profile on routing.openstreetmap.de) and shows the path plus turn-by-turn steps. With Wheelchair on and `VITE_ORS_API_KEY` set (free key at openrouteservice.org), it uses OpenRouteService's wheelchair profile, which avoids steps. If the service can't be reached, it falls back to a dashed straight line and says so.
- **Auto fares From → To**: search a landmark, one of our places, any street (OpenStreetMap search) or "My location"; the app measures the road distance (OSRM driving) and fills the km for you. "I know the km" is still there.
- **Reports update live**: every card shows "Community reports: N", each issue's progress bar and "N more to verify"; once verified, the facility/place changes for everyone (closed, ramp broken) and is marked *Community*. Yatra Access has a "Recent community reports" list. Wrong-price reports can include the amount paid, shown as "Travellers reported paying about ₹X".

The routing and search services are free shared servers: fine for a demo, but host your own OSRM/ORS (or a paid plan) before real launch.

## Folder map

```
src/
  config/env.js            DEMO_MODE, API_URL, Supabase keys (optional)
  data/puducherrySeed.js   20 places (12 tourist + 8 stores/eateries), 12 facilities, 15 benchmarks, 2 bills
  utils/                   geo, mobilityRules, priceRules, feedRules, trustRules, groupRules, image, selfTest
  api/client.js            the only module that reads data (seed + localStorage, or fetch(API_URL))
  state/AppContext.jsx     shared state (section 8 contract + helpers)
  components/              Navbar, SwipeDeck, SwipeCard, SavedItinerary, PriceScanner, AccessMap,
                           ReportModal, GroupSwipe, StoryPlayer, ui
```

## 3-minute demo

1. Tick **Wheelchair** (and **Parents + Baby** to show multi-select) → Discover → **Quiet & Local** → swipe right on Arikamedu and Serenity Beach.
2. **Saved** → Comfort Score shows the weakest stop → **Show on map**.
3. In Yatra Access, tap **Accessible Toilet, Bharathi Park** (closed) → banner → **Route to alternative** (real path + steps). Report a facility closed 3 times to show the count and the map flipping to *Community · closed*.
3b. **Fair Price → Auto** → From *My location* To *Puducherry Railway Station* → enter the quote.
4. **Fair Price → Scan Bill → Seaside dinner** → inflated platter + water flagged, service-charge note.
5. **Group Swipe**: create a group, open a second tab and join with the code (or tap *Add demo member (Appa, wheelchair)*) → match appears, plus "not wheelchair-accessible for Appa".
6. Discover → White Town card → **Play 60-sec story**, then tap the picture to **flip** and show its report history.

## Deploy to Vercel

1. Push this folder to GitHub.
2. vercel.com → New Project → import the repo (framework: Vite; build `npm run build`; output `dist`).
3. Add env vars: `VITE_DEMO_MODE=true`, `VITE_GEOAPIFY_TILES_KEY`, `VITE_GEOAPIFY_API_KEY`, `VITE_ORS_API_KEY` (plus Supabase keys if you use them). Deploy.

## Before the demo

- Every coordinate is approximate — check each on openstreetmap.org.
- All prices are labelled **Demo** — keep them that way unless you have an official source.
- Store / eatery listings use generic names on purpose (no real business names or logos).
- Service-charge note: appeal by NRAI/FHRAI is pending; the Delhi HC refused interim relief (Nov 2026). Re-check before quoting.

## Notes on choices (deviations from WEB_CONTEXT, kept minimal)

- Added 8 store/eatery places (category `food` / `market`, tag `store`) so the map shows stores alongside tourist spots — schema unchanged.
- Added `utils/trustRules.js` (from the abstract): reports are weighted by recency × reporter trust × agreement; enough weight flips a facility to closed and marks it `Community`.
- Added `utils/groupRules.js` and `components/SwipeCard.jsx` so Group Swipe reuses the same card and keeps logic out of UI.
- `profile` is now an **array** of needs (`[]` = Standard); old saved values `'senior'`/`'visual'` map to `'senior_visual'`. Logic lives in `utils/needs.js`.
- Added `api/routing.js` (routes, road distance, place search) and `components/ReportStatus.jsx`.
- `AppContext` provides the section 8 values plus `toggleNeed`, `reportsVersion`, a few helpers (`activeTab`, `announce`, `mapFocus`, `useGps`…).
- Service-charge regex uses word boundaries (`\bS\.?C\b`) so words like "Biscuit" aren't flagged.
- OCR is a marked hook in `api/client.js` (`runOcr`); uploads fall back to sample lines in demo mode, and every line is editable before checking (as the abstract describes).
