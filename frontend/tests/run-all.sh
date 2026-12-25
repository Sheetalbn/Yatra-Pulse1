#!/usr/bin/env bash
# Runs every automated check: rule self-test, production build, and the
# end-to-end smoke test in five backend situations (uses the test-only
# contract stub in place of the FastAPI backend).
#   bash tests/run-all.sh [path-to-chrome]
set -u
cd "$(dirname "$0")/.."
CHROME=${1:-}
CHROME_ARG=${CHROME:+--chrome "$CHROME"}
mkdir -p test-results
FAILED=0
PIDS=()
cleanup() { for p in "${PIDS[@]}"; do kill "$p" 2>/dev/null; done; }
trap cleanup EXIT

run() { echo; echo "=== $1 ==="; shift; "$@" || FAILED=$((FAILED + 1)); }

run "business rules" node src/utils/selfTest.js

build() { # $1 = mode, $2 = outDir
  VITE_API_MODE=$1 VITE_API_URL=http://localhost:8000 VITE_GOOGLE_CLIENT_ID=test-client.apps.googleusercontent.com VITE_FACEBOOK_APP_ID=1234567890 npx vite build --outDir "$2" --logLevel error || FAILED=$((FAILED + 1))
}
build mock dist-test-mock
build auto dist-test-auto
build live dist-test-live

# plain static server (Vite only allows one "preview" per project at a time)
serve() { python3 -m http.server "$2" --bind 127.0.0.1 --directory "$1" >/dev/null 2>&1 & PIDS+=($!); sleep 1; }
stub() { env "$@" node tests/contract-stub/server.mjs >/dev/null 2>&1 & STUB=$!; PIDS+=($STUB); sleep 1; }

serve dist-test-mock 4301
serve dist-test-auto 4302
serve dist-test-live 4303

run "offline demo (mock)" python3 tests/e2e/smoke.py --url http://127.0.0.1:4301 --expect offline $CHROME_ARG --shots test-results
run "trip route: place search for every stop, A included" python3 tests/e2e/route_pick.py --url http://127.0.0.1:4301 $CHROME_ARG

run "auto, no backend → sample" python3 tests/e2e/smoke.py --url http://127.0.0.1:4302 --expect sample $CHROME_ARG --shots test-results
run "live, no backend → error screens" python3 tests/e2e/smoke.py --url http://127.0.0.1:4303 --expect error $CHROME_ARG --shots test-results

stub PORT=8000
run "auto, full backend (stub) → live" python3 tests/e2e/smoke.py --url http://127.0.0.1:4302 --expect live $CHROME_ARG --shots test-results
kill $STUB 2>/dev/null; sleep 1

stub PORT=8000 STUB_MISSING=feed,bill/scan,places/reports,rides/quote STUB_BROKEN=reports/status
run "auto, partial backend → mixed" python3 tests/e2e/smoke.py --url http://127.0.0.1:4302 --expect mixed $CHROME_ARG --shots test-results
kill $STUB 2>/dev/null

# Improvement 1: friendly 429 state, with the flag on and off (stub answers 429 on feed + reports)
VITE_FEATURE_RATE_LIMIT_UI=true build auto dist-test-rl
serve dist-test-rl 4304
stub PORT=8000 STUB_LIMITED=feed,reports STUB_RETRY_AFTER=4
run "rate limited (429), flag on" python3 tests/e2e/ratelimit.py --url http://127.0.0.1:4304 --flag on $CHROME_ARG
run "rate limited (429), flag off" python3 tests/e2e/ratelimit.py --url http://127.0.0.1:4302 --flag off $CHROME_ARG
kill $STUB 2>/dev/null

# Tamil Nadu item 1: region packs, with the flag on and off (full stub backend)
VITE_FEATURE_REGIONS=true build auto dist-test-rg
serve dist-test-rg 4305
stub PORT=8000
run "regions, flag on" python3 tests/e2e/regions.py --url http://127.0.0.1:4305 --flag on $CHROME_ARG
run "regions, flag off" python3 tests/e2e/regions.py --url http://127.0.0.1:4302 --flag off $CHROME_ARG
run "mahabalipuram region" python3 tests/e2e/mahabalipuram.py --url http://127.0.0.1:4305 $CHROME_ARG
VITE_FEATURE_REGIONS=true VITE_FEATURE_DAY_PLAN=true build mock dist-test-dp
serve dist-test-dp 4308
run "plan my day, flag on" python3 tests/e2e/dayplan.py --url http://127.0.0.1:4308 --flag on $CHROME_ARG
run "plan my day, flag off" python3 tests/e2e/dayplan.py --url http://127.0.0.1:4305 --flag off $CHROME_ARG
kill $STUB 2>/dev/null

# Eat guide: restaurants with menus (offline build, with regions on for the Chennai check), flag on and off
VITE_FEATURE_EAT_GUIDE=true VITE_FEATURE_REGIONS=true VITE_FEATURE_ORDER_APPS=true build mock dist-test-eat
serve dist-test-eat 4306
run "eat guide, flag on" python3 tests/e2e/eat.py --url http://127.0.0.1:4306 --flag on $CHROME_ARG
VITE_FEATURE_EAT_GUIDE=true VITE_FEATURE_ORDER_APPS=true VITE_FEATURE_SWIGGY=true build mock dist-test-sw
serve dist-test-sw 4309
VITE_FEATURE_REGIONS=true VITE_FEATURE_TRIP_SUGGEST=true VITE_FEATURE_DEST_PICKER=true build mock dist-test-dest
serve dist-test-dest 4311
run "where's this trip page" python3 tests/e2e/destination.py --url http://127.0.0.1:4311 $CHROME_ARG
run "swiggy ordering (demo)" python3 tests/e2e/swiggy.py --url http://127.0.0.1:4309 $CHROME_ARG
run "eat guide, flag off" python3 tests/e2e/eat.py --url http://127.0.0.1:4301 --flag off $CHROME_ARG

# Home town + From → To trip + suggestions (weather answers are faked inside the test)
VITE_FEATURE_TRIP_SUGGEST=true VITE_FEATURE_REGIONS=true build mock dist-test-trip
serve dist-test-trip 4307
run "trip suggestions, flag on" python3 tests/e2e/trip.py --url http://127.0.0.1:4307 --flag on $CHROME_ARG
run "trip suggestions, flag off" python3 tests/e2e/trip.py --url http://127.0.0.1:4301 --flag off $CHROME_ARG

# Travel Safety: numbers, location (current / last known), sharing, contacts, nearby services (OSM answers faked in the test)
VITE_FEATURE_SAFETY=true build mock dist-test-sf
serve dist-test-sf 4312
run "travel safety, flag on" python3 tests/e2e/safety.py --url http://127.0.0.1:4312 --flag on $CHROME_ARG
run "travel safety, flag off" python3 tests/e2e/safety.py --url http://127.0.0.1:4301 --flag off $CHROME_ARG
VITE_FEATURE_SAFETY=true VITE_FEATURE_SOS_KEYWORD=true build mock dist-test-sos
serve dist-test-sos 4313
run "emergency keyword (SOS), flag on" python3 tests/e2e/sos.py --url http://127.0.0.1:4313 --flag on $CHROME_ARG
run "emergency keyword (SOS), flag off" python3 tests/e2e/sos.py --url http://127.0.0.1:4312 --flag off $CHROME_ARG
# 3D map (MapLibre; map style faked inside the test, so it runs offline)
VITE_FEATURE_MAP3D=true build mock dist-test-3d
serve dist-test-3d 4314
run "3D map, flag on" python3 tests/e2e/map3d.py --url http://127.0.0.1:4314 --flag on $CHROME_ARG
run "3D map, flag off" python3 tests/e2e/map3d.py --url http://127.0.0.1:4301 --flag off $CHROME_ARG

# Live map + navigation (Mapbox answers replaced by documented-shape fixtures; fake public token), flag on and off
VITE_FEATURE_LIVE_NAV=true VITE_FEATURE_PLACE_POP=true VITE_FEATURE_REGIONS=true VITE_MAPBOX_TOKEN=pk.eyJ1IjoidGVzdCIsImEiOiJ0ZXN0In0.test build mock dist-test-live-nav
serve dist-test-live-nav 4320
run "live map and navigation, flag on" python3 tests/e2e/livenav.py --url http://127.0.0.1:4320 --flag on $CHROME_ARG
run "live map and navigation, flag off" python3 tests/e2e/livenav.py --url http://127.0.0.1:4301 --flag off $CHROME_ARG

# Destination pop-up after Route here, on the 3D map and the flat map, flag on and off
VITE_FEATURE_PLACE_POP=true VITE_FEATURE_MAP3D=true build mock dist-test-pop3d
serve dist-test-pop3d 4330
VITE_FEATURE_PLACE_POP=true build mock dist-test-popflat
serve dist-test-popflat 4331
run "place pop-up, 3D map" python3 tests/e2e/placepop.py --url http://127.0.0.1:4330 --map 3d --flag on $CHROME_ARG
run "place pop-up, flat map" python3 tests/e2e/placepop.py --url http://127.0.0.1:4331 --map flat --flag on $CHROME_ARG
run "place pop-up, flag off" python3 tests/e2e/placepop.py --url http://127.0.0.1:4301 --map flat --flag off $CHROME_ARG

# Yatra Access as a full-screen maps view, flag on and off
VITE_FEATURE_MAPS_UI=true VITE_FEATURE_MAP3D=true VITE_FEATURE_PLACE_POP=true build mock dist-test-mapsui
serve dist-test-mapsui 4360
run "maps view, flag on" python3 tests/e2e/mapsui.py --url http://127.0.0.1:4360 --flag on $CHROME_ARG
run "maps view, flag off" python3 tests/e2e/mapsui.py --url http://127.0.0.1:4301 --flag off $CHROME_ARG

# Saved trip as a pin board, flag on and off
VITE_FEATURE_SAVED_BOARD=true VITE_FEATURE_DAY_PLAN=true build mock dist-test-board
serve dist-test-board 4390
run "saved pin board, flag on" python3 tests/e2e/savedboard.py --url http://127.0.0.1:4390 --flag on $CHROME_ARG
run "saved pin board, flag off" python3 tests/e2e/savedboard.py --url http://127.0.0.1:4301 --flag off $CHROME_ARG

rm -rf dist-test-sf dist-test-sos dist-test-3d dist-test-dest dist-test-sw dist-test-dp dist-test-mock dist-test-auto dist-test-live dist-test-rl dist-test-rg dist-test-eat dist-test-trip
echo
if [ "$FAILED" -eq 0 ]; then echo "ALL TEST RUNS PASSED"; else echo "$FAILED TEST RUN(S) FAILED"; fi
exit "$FAILED"
