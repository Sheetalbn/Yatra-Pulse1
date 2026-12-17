# Yatra Pulse frontend — status (v1.7.0, 15 Dec 2026)

## v1.16.0 (Dec 17): connected to the team backend
The frontend now talks to the team's FastAPI app (repo Sheetalbn/Yatra-Pulse1: Sheetal's backend/ and
Sanjay's scan_pay/ + menu dataset). Connector: src/api/team.js. Each call tries our API contract route
first and, when the backend answers 404, the team route; anything neither has stays on labelled sample data.
- Bill scan: POST /api/scan-pay/analyze (Sanjay's Scan-and-Pay, Gemini). Needs GEMINI_API_KEY in the
  backend's .env; without it the backend answers 502 and the app shows its labelled example reading.
- Bill check: every dish is judged against GET /api/pricing/benchmark (real Puducherry menus). If the exact
  name has too few prices it uses the dish word ("Veg Shawarma" uses "shawarma").
- Fair Price: food items use real menu prices where the menus hold 3+ prices; Biryani, Shawarma, Pizza and
  Burger are added from the menus (24, 17, 13 and 13 prices). Fair top = 1.5 x median, never above the dearest.
- Map and Trip Plan: the 31 restaurants in the menu dataset (GET /api/places/) appear as eateries, labelled
  "Community" with "hours and access not checked".
- Still sample (not in the team backend yet): accounts, swipe feed, facilities, reports, Ask away, buses.
- Tested against the real backend code (uvicorn) plus the full test matrix.

## v1.15.3 (Dec 16)
- Map is light now, in every theme: Geoapify "osm-bright" street map (CARTO Voyager without a key),
  a little extra contrast so street names are darker, place names in bold dark emerald with a white halo,
  and the route drawn as a white-edged emerald line with a gold centre. Hosted preview grid is light too.
- Sign-in methods: Google and Facebook IDs can now go in src/config/signin.js (public IDs, not secrets),
  so no .env edit is needed; .env still wins. Until an ID is set, that provider's Connect button is greyed
  out with "Not available on this site yet" instead of looking clickable. The hosted preview never uses
  the IDs (it can't load Google's sign-in script). docs/SOCIAL_LOGIN.md updated.

## v1.15.2 (Dec 16)
- Live clock in Puducherry time (IST, correct whatever the device's time zone), ticking every second:
  desktop top bar (time, plus date on wide screens), phone header, and on the phone Discover screen.
  Fair Price's "next bus" now follows the clock minute by minute; Trip Plan has a "Leave now" button
  that sets the start time to the current time. Shared timer in src/state/clock.js, paused in hidden tabs.
- Fewer blocks of three: the desktop card shows two tiles (spend, distance) plus one slim popularity/peace
  bar; Report history is one summary with a progress bar; the bill summary is one card with a warning
  only when lines need checking; several three-item sentences reworded.
- Hosted preview: `npm run build:preview` (settings in vite.config.js: offline demo, no API keys in the bundle,
  no map tiles or photo lookups because the host blocks outside requests). Published as a private
  claude.ai page; the owner can share it from the page's Share menu.

## v1.15.1 (Dec 16)
- No em dashes in anything the user sees: rewritten as full stops, commas or colons. Empty values show "N/A" /
  "Not listed" / "None yet" instead of "—". Price ranges read "₹100 to ₹400"; toilet hours "6 AM to 10 PM".
- Taglines removed: "Destination · Budget · Comfort" under the logo; hero is now "Discover Puducherry" +
  "Swipe right to save a place, left to skip it."; page-description subtitles under Trip Plan, Yatra Access,
  Fair Price, Ask away, Report history and Profile settings; marketing meta description.
- Info buttons fixed:
  - Verified / Unverified / Community badges are real buttons now (they only had a hover tooltip): tap or click
    opens a panel with what the status means, the source and the date; closes on Esc or a tap outside.
    The phone card's status chip works the same way. Tapping a badge never drags or flips the card.
  - Card flip faces: only the visible face takes taps (fixes taps on "Toilets & prices" / "Report issue" landing
    on the hidden front face on iPhone Safari and some Android browsers).
  - Desktop card: the badge was nested inside the flip button; moved out.
  - Phone card: tapping the title/text now flips to the info side (the text block used to swallow the tap).
  - Group Swipe: the always-disabled "Toilets & prices" button is gone (Report issue is full width there).
  - Decorative ⓘ icons removed from plain notes so they don't look like buttons.

## v1.15.0 (Dec 16)
- Profile page fixed: older saved sign-ins made Profile settings crash to a blank page. Stored sessions are now
  repaired on load, and every page has a safety net ("This page hit a problem" + Reload) instead of going blank.
- Profile settings → new Personal details: age, gender, nationality, preferred language, home city, emergency
  contact (name + mobile). Email and mobile were already there. Sent to PATCH /me (API_CONTRACT updated).
- Ask away: made-up "Example traveller" posts removed — the board shows only real posts by signed-in people.
- Shops: the 8 generic sample shops are replaced by real Puducherry businesses with street addresses —
  Surguru (99 Mission St), Indian Coffee House (25 Nehru St), Baker Street (123 Bussy St), Le Café PTDC (Beach Road),
  Kasha Ki Aasha (23 Rue Surcouf), Sri Aurobindo Handmade Paper Factory (50 S.V. Patel Salai), Sunday Market
  (MG Road), Villianur Terracotta craft village. Marked Verified for name + address; prices, hours and access
  remain team estimates (said on the card). Map pins are approximate.
- Street names: cards, the details drawer and the map panel show the street address; places without one get
  the street from Geoapify reverse geocoding (labelled "approx. street", cached 30 days).
- Map tiles back on Geoapify (dark-matter-dark-grey, key 1, @2x 512-px tiles = bigger, sharper street names, fewer
  tile requests) and brightened for contrast. Credit stays as a small line under the map. CARTO is the fallback
  when no key is set.
- Bus booking: "Book a bus ticket" panel in Trip Plan and under every "Which bus to take" answer — redBus,
  TNSTC/SETC official site, PRTC on redBus and AbhiBus, for Chennai ↔ Puducherry and other cities. Town buses: no
  booking, pay the conductor. We only link out; live price, time and seats are on the booking site.
- New 3D mascot "Pulse Pin" (src/three/pulsePinScene.js) replaces the compass: a gold map pin over an emerald
  street-map disc that gives a heartbeat pulse and draws a glowing route; leans with your swipe, hops on Save,
  wobbles on Skip, spins the map on Flip. The map is a generic town, so it fits future cities too.

## v1.14.0 (Dec 16)
- Themes: Default (Ivory & Emerald), Light, Dark — sidebar switch, phone account menu, Profile settings → Appearance.
  Saved per browser, applied before first paint (index.html). Emerald brand areas stay the same in every theme.
- Map: two-layer dark map (CARTO no-label base + brightened street-name layer) for much stronger name contrast;
  attraction names always shown from the default zoom, shop names when zoomed in; "Leaflet | Powered by Geoapify"
  removed from the map — the required credit (OpenStreetMap, CARTO, routing services) is now a small line under the map.
  Map tiles no longer use Geoapify (routing/search still do).
- Shortest routes: Geoapify type=short, OpenRouteService preference=shortest, OSRM shortest alternative.
- Story voice: sweetest available female voice (Neerja/Veena/Google UK Female/Samantha…), higher & slower, over a soft
  Mohanam-raga music-box melody + tanpura drone generated live (src/audio/melody.js); melody on/off button.
- Cards: "Similar scene" photos removed; Official website link (Sri Aurobindo Ashram; Puducherry Tourism official site
  tourism.py.gov.in for government attractions). Save hearts are now emerald.
- Saved: each stop shows its photo with the category symbol in the top-left corner.
- Ask away (#ask): public Reddit-style Q&A — ask, answer, reply, vote, Hot/New/Top, topics, places, search, report,
  delete own. No private messages; phone numbers / emails / "DM me" are blocked. Example posts are labelled "Example".
- Bus times: NOT verified from Chennai One — that app covers Chennai (MTC, Metro, suburban rail), not Puducherry PRTC
  town buses, and has no public data feed. Times remain marked Unverified; see the reply to the team for options.
- Tests: rules 43/43, e2e 83/83 in offline/sample/live/mixed, error 16/16.

## v1.13.0 (Dec 16)
- Google and Facebook sign-in (src/api/social.js): official Google Identity Services pop-up and Facebook JS SDK.
  Needs VITE_GOOGLE_CLIENT_ID and VITE_FACEBOOK_APP_ID — setup steps in docs/SOCIAL_LOGIN.md. Backend verifies
  the token at POST /auth/social; until then the account is a labelled sample account on that device.
- New Profile settings page (#profile, from the sidebar account box or the phone avatar menu): photo, name,
  email (confirm link), mobile number (+91 auto, SMS code), connect/disconnect Google and Facebook,
  change or set password, travel preferences (access needs, group size, food budget — used by Trip Plan),
  sign out, delete account (type DELETE).
- API_CONTRACT: Accounts section (/auth/social, /me, /me/phone/verify, /me/password, /me/link, DELETE /me).
- Tests: e2e covers email sign-up, Google, Facebook, every profile change, with and without the server (69 steps).

## v1.12.0 (Dec 16)
- Sign-in page (src/components/LoginPage.jsx), modelled on the team's video template: sign-in form + emerald panel
  that slides across to Create account (desktop); one card with a Sign in / Create account switch (phone).
  Shown on first visit; "Continue as guest" always available. Account box in the sidebar / phone header with Sign out.
  Calls POST /auth/login, /auth/register, /auth/forgot-password (src/api/auth.js). Without them: labelled sample account.
  Google / Facebook / phone buttons redirect to /auth/oauth/{provider} once the backend offers it.
- Map restyled after the reference image: dark grey street tiles (Geoapify dark-matter-dark-grey, CARTO dark fallback),
  glowing #F8C42E route, gold start arrow, white destination pin, Time / Type / Distance / Arrive panels, dark map key.
- Tests: e2e now signs up first (or continues as guest when the server is down) and checks the route panels.

## v1.11.0 (Dec 16)
- Gold is now solid #F8C42E everywhere (no gold gradients). Darker #8A6400 only for gold text on ivory (readability).
- Mascot: the AI robot is replaced by a 3D travel compass built in code (src/three/compassScene.js) — no 9 MB download.
  Needle follows the swipe; Save → points east + hop; Skip → west + shake; Flip → spin. src/three/robotScene.js is no longer used (safe to delete).
- Photos on every card: the 8 small shops/stalls now get a free-licence photo of a similar scene, labelled "Similar scene".
- Desktop card: bigger photo (320 px) and a taller, wider card.

## v1.10.0 (Dec 15)
- Fair Price: removed the Tickets and Shopping categories (and the "tickets and shopping not included" line in Trip Plan).
- Which bus: Trip Plan (choose "Town bus" on a leg) and Fair Price (Bus + From → To) now show the route numbers to take,
  where to board/get down, walk/auto to the stop, a change at the bus stand when needed, and the next buses at that time
  (or "No bus — last bus 8:40 PM"). Data: src/data/tripSeed.js busRoutes, from the PRTC timetable published online + OSM — UNVERIFIED.
- Place photos: cards show a real photo from Wikipedia / Wikimedia Commons (free licences only), with the author and licence
  on the card. Backend can send image_url instead. Cached 30 days in the browser.
- 3D card: photo on its own layer that moves against the swipe, card turns in 3D while dragging, moving sheen, slow zoom.
- Phone Discover: smaller robot peeking from behind a taller card.
- Tab bar: active tab is a gold icon + dot (removed the round light-brown disc and halo).
- New endpoint in API_CONTRACT: GET /bus/routes. Tests: rules 43/43, e2e 50/50 ×4, error 8/8.
- TEAM TODO: check bus route numbers/times at the bus stand; check each card photo is the right place.

## v1.9.0 (Dec 15) — Trip Plan tab
- New **Trip Plan** tab (#plan): group size (1–20, Solo/Couple/Family/Group presets), food budget per person per meal
  (Local / Budget-friendly / Premium / Luxury, or a typed amount), start time, and stops A → B → C (up to 8, or "Add my saved places").
- Every leg compares Walk · Town bus · Metro (not in Puducherry) · Auto · Bike taxi · Rented scooter · Cab · SUV for the whole group
  (vehicles needed = group ÷ seats), with "Best for N", Cheapest and Fastest tags; wheelchair/parent needs hide unsuitable modes.
- "Compare ride apps": Rapido, Uber and Ola ride types with total, per-person cost, pickup time and an "open app" link.
  These are our ESTIMATES from typical rates (labelled in the UI) until the backend serves POST /rides/quote.
- Each stop shows famous sights + must-try foods for its area, and restaurants near it in the chosen budget (all marked Unverified).
- Summary: total cost and per person, whole-trip time, time on the road vs waiting, time at stops, meals, timeline with clock times.
- New endpoints in docs/API_CONTRACT.md: GET /areas, GET /restaurants, POST /rides/quote (sample fallback for each).
- TEAM TODO: check restaurant prices/locations in src/data/tripSeed.js on the ground; replace app-fare estimates with real quotes if available.
- Tests: rules 37/37, offline/sample/live/mixed 47/47, error 8/8.

## v1.8.0 (Dec 15)
- Desktop Discover is now full emerald edge to edge (no ivory strips, preset bar turns emerald on that page).
- Robot box removed: soft edge-fade mask on the 3D canvas instead of a vignette.
- Robot recoloured to light ivory/pearl; it now also appears on phones (screens ≥700px tall) above the card and reacts to drag, save, skip and flip.
- Test matrix: rules 25/25, offline/sample/live/mixed 37/37, error 7/7.

## v1.7 (15 Dec)
- No "Demo" wording anywhere in the UI (per product owner). Demo badges are hidden; the data-source pill only appears when the server has a problem. Prices and places still name their source in plain words ("Local price estimate", "Team estimate"), and backend records without a status still show "Unverified".
- No white surfaces: "white" is now warm ivory app-wide, the sidebar and phone header are emerald with gold, and empty states (Fair Price verdict, Scan Bill, Saved, Report history, Discover side panel) are filled emerald panels.


## v1.6 (15 Dec) — Ivory & Emerald
- Whole app restyled as light luxury: warm ivory surfaces, deep emerald, champagne-gold accents and hairlines, Fraunces serif headlines (bundled, works offline), burgundy for report actions. Done at the design-token level (`src/index.css` @theme), so every screen follows it.
- Discover hero and phone deck in deep emerald with gold buttons; robot re-materialled (pearl shell, emerald arms, emerald eyes with gold rings, gold antenna).
- **The robot no longer follows the mouse/finger**; it looks around on its own and still reacts to swipes.
- Map: jewel-tone pins, softer Geoapify "positron" base map.


## v1.5 (15 Dec)
- **Phone Discover is full-screen** (from the design references): edge-to-edge card art, big name over a dark scrim, location line, glass tag chips, round glass actions inside the card (Skip · Reports with count · Get there · Save), stacked cards behind, blurred backdrop from the current card, glass top bar (Group, Undo, For you / Quiet, Filters with count) and a floating glass tab bar on every phone screen. Filters and access needs live in a bottom sheet. Desktop layout unchanged.
- Cards accept a real photo when the backend sends `image_url` (falls back to gradient art). Optional `area` gives the neighbourhood on the location line.
- **Map markers fixed and redesigned**: icons were not showing (they were drawn during React's render, which React skips). Now each pin is coloured **and** carries a white icon — teardrop pins for tourist spots, rounded squares for stores/eateries, round bubbles for facilities, grey + red × when closed, dashed red ring when not usable for your needs, lime glow when selected. Name labels on hover/selection and a **Map key** button.
- Tests: 36-step browser test (adds phone swipe, filter sheet, flip, Get there) — passing in all 5 backend situations.


React 19 + Vite + Tailwind v4. Framework unchanged. Existing screens and design kept; this round was integration, robustness and testing.

## The four abstract features

| Feature | Where | State |
|---|---|---|
| 1. Swipe-based place discovery | Discover tab (dark hero + 3D guide, flip cards, Popular / Quiet & Local, filters, Group Swipe, Saved trip + Comfort Score) | ✅ Complete |
| 2. Scan Before You Pay | Fair Price tab — Quick Check (auto / bus / cab with From→To, food, rentals, tickets, shopping) and Scan Bill (photo, sample bills, type-it-in, editable lines, service-charge note) | ✅ Complete in the UI · OCR waits for the backend's `POST /bill/scan` |
| 3. Access-first routing | Yatra Access tab — toilets, water, ramps, etc. ranked for your needs, closed-facility reroute, real walking / wheelchair routes; **Get there** from any card, details drawer or saved stop | ✅ Complete (routes come from Geoapify / OpenRouteService directly) |
| 4. Trustworthy community reports | Report from any card, facility, price or bill line; trust-weighted verification progress; card-back history; Report history screen | ✅ Complete · server-side storage waits for the backend's `/reports` endpoints |

## Done in this round
- **Backend integration** (`src/api/http.js`, `src/api/normalize.js`, `src/api/client.js`): every data call goes to the FastAPI backend first and falls back to sample data **per endpoint** when that endpoint isn't built (404/405/501), the server is down, or crashes (5xx). 4xx answers are shown to the user. 8 s timeouts (30 s for OCR). Backend answers are normalised so a missing field can't crash a screen.
- **`VITE_API_MODE`**: `auto` (default) · `live` (backend only — for testing it) · `mock` (offline demo). Old `VITE_DEMO_MODE` still works.
- **Data source pill** (top of the sidebar): Live data / Some sample data / Sample data / Server problem, with a per-endpoint list and a "Try the server again" button that refreshes every screen.
- **Sample and unverified data are always marked**: Demo, Community, Verified badges, plus a new **Unverified** badge for backend records without `data_status`; price sources shown from the data instead of hard-coded text.
- **Loading, error and empty states** with Try again on: discovery deck, details drawer, map, saved trip, report history, card report history, Fair Price (ranges, check, bill reading, bill check), report form (submit errors keep what you typed), Group Swipe.
- **Navigation**: each tab has its own URL (`#discover #price #access #saved #history`) so Back, refresh and links work; **Get there** routing from cards, the details drawer and saved stops; Report history in the sidebar and after every report.
- **Fair Price**: validates km for distance fares; "Type the bill in myself" when there's no photo.
- **API contract for the backend developer**: `docs/API_CONTRACT.md` (every endpoint, request/response JSON, build order, CORS snippet).
- **Bugs found by testing and fixed**
  1. After the first swipe, keyboard ← → ↑ and the Skip / Flip / Save buttons stopped working (shared card ref was cleared by the departing card).
  2. On phones, the map's attribution box sat on top of the bottom tab bar and blocked taps.
  3. After a report, the map re-ran an earlier "Get there", stealing your selection and restarting the route.

## Tests (all passing)
`npm run test:rules` — 25 business-rule checks.
`npm run test:e2e` — builds the app 3 ways and runs a 31-step browser test of all four features in 5 situations:

| Situation | Result |
|---|---|
| Offline demo (`mock`) | 31/31 |
| Backend not running (`auto` → sample data) | 31/31 |
| Backend not running (`live` → error screens, no crash) | 7/7 |
| Full backend (test stub) → live data | 31/31 |
| Partial backend (feed, OCR, card history missing; report status crashing) → mixed | 31/31 |

The browser test covers: swipe/save/skip/flip, quiet mode, details drawer, Get there → route, closed-facility reroute, submitting a report and seeing it in history, Comfort Score, bus fare check, food price check, sample bill flags, photo upload (EXIF strip → OCR endpoint), typed bill, browser Back, Group Swipe, no sideways scroll at 360 px on every tab, and no uncaught errors.
`tests/contract-stub/server.mjs` is a **test-only** stand-in that implements the contract with sample data — it is not the backend.

## Pending — needs someone else
| Item | Who | Notes |
|---|---|---|
| Build the FastAPI endpoints in `docs/API_CONTRACT.md` (start with `/health`, `/places`, `/facilities`, `/benchmarks`, `/price/check`, `/reports`) + CORS | Backend dev | Each one switches from "Sample" to "Live" in the Data source pill as soon as it exists. |
| OCR for `POST /bill/scan` | Backend dev | Frontend already sends the EXIF-stripped photo and lets users fix lines. |
| Run against the real backend: `VITE_API_MODE=live npm run dev`, then `npm run test:e2e` | You + backend dev | Any mismatch shows as "Error" in the Data source pill. |
| Check that the map tiles, walking/wheelchair routes, address search and the 3D robot model load | You (in a normal browser) | My test environment blocks Geoapify, OpenRouteService and CloudFront, so these were tested with mocked answers and fall-backs only. |
| Restrict the Geoapify keys to your domain in the Geoapify dashboard | You | Browser apps always expose their keys. |
| Verify seed coordinates on openstreetmap.org; keep prices labelled Demo unless sourced | Team | Unchanged from WEB_CONTEXT. |
| Real place photos (licensed) as `image_url` | Backend / team | Cards show them automatically. |
| Photo upload with reports (`has_photo` only for now), login, real-time Group Swipe | Later | Out of scope for the 2-day deadline; UI already has hooks. |
