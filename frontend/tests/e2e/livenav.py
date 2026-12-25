"""Live map and navigation in Yatra Access (VITE_FEATURE_LIVE_NAV + VITE_MAPBOX_TOKEN), browser test.
Runs offline: Mapbox's style, Directions and Geocoding answers are replaced by fixtures in the shape Mapbox
documents, and the browser's GPS is moved along the route with Playwright's geolocation.

    python3 tests/e2e/livenav.py --url http://127.0.0.1:4320 [--flag on|off] [--chrome PATH]

flag on : live map instead of the old map, every place as a pin, blue dot from GPS; place card has Navigate and
          Google Maps; preview with live-traffic drive time, walk and cycle; Start → full-screen turn-by-turn,
          Mapbox's spoken lines each once, next-turn distance counts down, off route → new route + "Rerouting.",
          arrival; address search; token refused → old map with a note; location blocked → said plainly;
          phone 360 px.
flag off: old map, no live map code on screen.
"""
import argparse, asyncio, json, math, re
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser()
P.add_argument("--url", required=True)
P.add_argument("--flag", default="on", choices=["on", "off"])
P.add_argument("--chrome", default=None)
A = P.parse_args()
results = []

STYLE = {"version": 8, "name": "test", "sources": {}, "layers": [{"id": "bg", "type": "background", "paint": {"background-color": "#e8eef2"}}]}
LAT0, LNG0 = 11.9300, 79.8300
DLNG = 1 / (111320 * math.cos(math.radians(LAT0)))
DLAT = 1 / 111320
PA = [LNG0, LAT0]
PB = [LNG0 + 400 * DLNG, LAT0]
PC = [PB[0], LAT0 + 300 * DLAT]
ROUTE = {"code": "Ok", "routes": [{"distance": 700, "duration": 140, "geometry": {"type": "LineString", "coordinates": [PA, PB, PC]}, "legs": [{
    "annotation": {"congestion": ["low", "heavy"]},
    "steps": [
        {"distance": 400, "duration": 80, "name": "Beach Road", "maneuver": {"instruction": "Head east on Beach Road", "type": "depart", "location": PA},
         "voiceInstructions": [{"distanceAlongGeometry": 400, "announcement": "Head east on Beach Road, then turn left."}, {"distanceAlongGeometry": 100, "announcement": "In 100 metres, turn left onto Rue Dumas."}],
         "bannerInstructions": [{"distanceAlongGeometry": 400, "primary": {"text": "Rue Dumas", "type": "turn", "modifier": "left"}}]},
        {"distance": 300, "duration": 60, "name": "Rue Dumas", "maneuver": {"instruction": "Turn left onto Rue Dumas", "type": "turn", "modifier": "left", "location": PB},
         "voiceInstructions": [{"distanceAlongGeometry": 300, "announcement": "Continue for 300 metres."}, {"distanceAlongGeometry": 30, "announcement": "You have arrived at your destination."}],
         "bannerInstructions": [{"distanceAlongGeometry": 300, "primary": {"text": "Your destination", "type": "arrive"}}]},
        {"distance": 0, "duration": 0, "name": "", "maneuver": {"instruction": "You have arrived", "type": "arrive", "location": PC}, "voiceInstructions": [], "bannerInstructions": []},
    ]}]}]}
WALK = json.loads(json.dumps(ROUTE)); WALK["routes"][0]["duration"] = 540; WALK["routes"][0]["legs"][0].pop("annotation")
GEO = {"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [79.8270, 11.9180]},
       "properties": {"name": "Puducherry Railway Station", "full_address": "Subbaiah Salai, Puducherry 605001, India"}}]}
SPEECH = """
window.__spoken = [];
Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak: (u) => window.__spoken.push(u.text), cancel: () => {}, getVoices: () => [] } });
window.SpeechSynthesisUtterance = function (t) { this.text = t };
"""


async def step(name, coro):
    try:
        await coro
        results.append((name, True)); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        results.append((name, False)); print("FAIL", name, "—", " | ".join(str(e).splitlines()[:3])[:300])


async def new_ctx(b, *, width=1366, height=900, style="ok", geo=True, log=None):
    kw = {"viewport": {"width": width, "height": height}}
    if geo:
        kw.update(geolocation={"latitude": LAT0, "longitude": LNG0, "accuracy": 8}, permissions=["geolocation"])
    ctx = await b.new_context(**kw)
    await ctx.add_init_script(SPEECH)
    for pat in ["**/*cartocdn*/**", "**/tile.openstreetmap.org/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/api.open-meteo.com/**", "**/air-quality-api.open-meteo.com/**", "**/api/interpreter",
                "**/elevation-tiles-prod/**", "**/maps.geoapify.com/**", "**/tiles.openfreemap.org/**", "**/events.mapbox.com/**"]:
        await ctx.route(pat, lambda r: r.abort())

    async def mapbox(route):
        u = route.request.url
        if log is not None:
            log.append(u)
        if "/styles/v1/" in u:
            if style == "refused":
                return await route.fulfill(status=401, content_type="application/json", body='{"message":"Not Authorized - Invalid Token"}')
            return await route.fulfill(status=200, content_type="application/json", body=json.dumps(STYLE))
        if "/directions/v5/" in u:
            return await route.fulfill(status=200, content_type="application/json", body=json.dumps(WALK if "/walking/" in u else ROUTE))
        if "/search/geocode/v6/" in u:
            return await route.fulfill(status=200, content_type="application/json", body=json.dumps(GEO))
        return await route.fulfill(status=404, body="")
    await ctx.route("**/api.mapbox.com/**", mapbox)
    return ctx


async def enter(page):
    await page.goto(A.url + "/#discover")
    await page.get_by_role("button", name="Continue as guest").first.click()
    await page.wait_for_timeout(700)
    await page.evaluate("location.hash = '#access'")


def along(m):
    """Point m metres along the fixture route."""
    if m <= 400:
        return {"latitude": LAT0, "longitude": LNG0 + m * DLNG, "accuracy": 6}
    return {"latitude": LAT0 + (m - 400) * DLAT, "longitude": PB[0], "accuracy": 6}


async def run():
    async with async_playwright() as p:
        kw = {"args": ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]}
        if A.chrome:
            kw["executable_path"] = A.chrome
        b = await p.chromium.launch(**kw)
        errors, log = [], []
        ctx = await new_ctx(b, log=log)
        page = await ctx.new_page(); page.on("pageerror", lambda e: errors.append(str(e)))
        await enter(page)

        if A.flag == "off":
            async def off():
                await page.wait_for_timeout(2500)
                assert await page.get_by_test_id("live-map").count() == 0
                assert await page.get_by_test_id("card-navigate").count() == 0
                assert not any("api.mapbox.com" in u for u in log), log[:3]
            await step("flag off: old map, no live map, no Mapbox calls", off())
        else:
            async def opens():
                await expect(page.get_by_test_id("live-map")).to_be_visible(timeout=20000)
                await expect(page.get_by_test_id("live-locate")).to_be_visible(timeout=20000)
                assert await page.locator(".leaflet-container").count() == 0 and await page.get_by_test_id("map-3d").count() == 0
                n = await page.locator(".yp-live-pin").count()
                assert n >= 20, n
                await expect(page.locator(".yp-puck")).to_be_visible(timeout=8000)
                await expect(page.locator(".mapboxgl-ctrl-attrib, .mapboxgl-ctrl-logo").first).to_be_attached()
            await step("live map replaces the old map: every place as a pin, blue dot from GPS, Mapbox credit", opens())

            async def card():
                await page.locator('.yp-live-pin[data-kind="place"]').first.click()
                await expect(page.get_by_test_id("card-navigate")).to_be_visible()
                href = await page.get_by_test_id("card-gmaps").get_attribute("href")
                assert re.match(r"^https://www\.google\.com/maps/dir/\?api=1&destination=\d+\.\d+%2C\d+\.\d+&travelmode=driving$", href), href
            await step("place card: Navigate, and Google Maps with the same destination", card())

            async def preview():
                n0 = sum("/directions/v5/" in u for u in log)
                await page.get_by_test_id("card-navigate").click()
                pv = page.get_by_test_id("live-preview")
                await expect(pv).to_be_visible()
                await expect(page.get_by_test_id("live-summary")).to_contain_text("2 min", timeout=8000)
                await expect(page.get_by_test_id("live-summary")).to_contain_text("700 m")
                await expect(page.get_by_test_id("live-summary")).to_contain_text("live and typical traffic")
                await expect(page.get_by_test_id("place-pop")).to_be_visible()
                await expect(page.get_by_test_id("place-pop-route")).to_have_text("2 min, 700 m")
                d = [u for u in log if "/directions/v5/" in u][n0:]
                assert d and "/driving-traffic/" in d[-1] and "voice_instructions=true" in d[-1] and "annotations=congestion" in d[-1], d
                await pv.locator('[data-profile="walking"]').click()
                await expect(page.get_by_test_id("live-summary")).to_contain_text("9 min")
                assert "/walking/" in [u for u in log if "/directions/v5/" in u][-1]
                await expect(page.get_by_test_id("live-summary")).not_to_contain_text("traffic")
                await pv.locator('[data-profile="driving-traffic"]').click()
                await expect(page.get_by_test_id("live-summary")).to_contain_text("2 min")
                assert "travelmode=driving" in await page.get_by_test_id("live-gmaps").get_attribute("href")
            await step("preview: drive time with live traffic, walk and cycle options, Google Maps handoff", preview())

            async def navigate():
                await page.get_by_test_id("live-start").click()
                await expect(page.get_by_test_id("live-map")).to_have_attribute("data-mode", "nav")
                box = await page.get_by_test_id("live-map").bounding_box()
                assert box["x"] == 0 and box["y"] == 0 and box["width"] >= 1360, box
                await expect(page.get_by_test_id("live-instruction")).to_have_text("Rue Dumas")
                assert await page.get_by_test_id("place-pop").count() == 0
                await page.wait_for_timeout(300)
                spoken = await page.evaluate("window.__spoken")
                assert spoken[:1] == ["Head east on Beach Road, then turn left."], spoken
                await ctx.set_geolocation(along(150)); await page.wait_for_timeout(700)
                await expect(page.get_by_test_id("live-turn-distance")).to_have_text("250 m")
                await ctx.set_geolocation(along(320)); await page.wait_for_timeout(700)
                await expect(page.get_by_test_id("live-turn-distance")).to_have_text("80 m")
                spoken = await page.evaluate("window.__spoken")
                assert spoken.count("In 100 metres, turn left onto Rue Dumas.") == 1, spoken
                await ctx.set_geolocation(along(330)); await page.wait_for_timeout(500)
                assert (await page.evaluate("window.__spoken")).count("In 100 metres, turn left onto Rue Dumas.") == 1
                await expect(page.get_by_test_id("live-time-left")).to_have_text("1 min")
            await step("turn-by-turn: full screen, Mapbox's lines spoken once each, next turn counts down", navigate())

            async def reroute():
                n0 = sum("/directions/v5/" in u for u in log)
                for k in range(5):
                    await ctx.set_geolocation({"latitude": LAT0 - 90 * DLAT, "longitude": LNG0 + (200 + k * 5) * DLNG, "accuracy": 6})
                    await page.wait_for_timeout(700)
                await expect(page.get_by_test_id("live-banner")).to_have_attribute("data-off", "1")
                await expect(page.get_by_test_id("live-banner")).to_contain_text(re.compile("Off route|Rerouting|Rue Dumas"))
                for _ in range(25):  # the new route and its spoken line can take a moment
                    sp = await page.evaluate("window.__spoken")
                    if "Rerouting." in sp:
                        break
                    await page.wait_for_timeout(200)
                d = [u for u in log if "/directions/v5/" in u][n0:]
                sp = await page.evaluate("window.__spoken")
                assert len(d) == 1 and "bearings=" in d[0], (len(d), d[:1], sp)
                assert "Rerouting." in sp, sp
            await step("off route 3+ fixes → one new route from where you are (with heading), 'Rerouting.'", reroute())

            async def arrive():
                await ctx.set_geolocation(along(200)); await page.wait_for_timeout(600)
                await ctx.set_geolocation(along(690)); await page.wait_for_timeout(600)
                for k in range(4):  # a GPS fix can arrive late; send the last ones again until it lands
                    await ctx.set_geolocation({**along(700 - k), "accuracy": 6}); await page.wait_for_timeout(700)
                    if await page.get_by_test_id("live-arrived").count():
                        break
                await expect(page.get_by_test_id("live-arrived")).to_be_visible()
                sp = await page.evaluate("window.__spoken")
                assert "You have arrived at your destination." in sp, sp
                await page.get_by_test_id("live-arrived").get_by_role("button", name="Done").click()
                await expect(page.get_by_test_id("live-map")).to_have_attribute("data-mode", "browse")
            await step("arrival: Mapbox's arrival line, Done returns to the map", arrive())

            async def search():
                await page.get_by_test_id("live-search").fill("railway")
                res = page.get_by_test_id("live-results")
                await expect(res).to_contain_text("Puducherry Railway Station")
                g = [u for u in log if "/search/geocode/v6/" in u][-1]
                assert "country=in" in g and "proximity=" in g, g
                await res.get_by_role("button", name=re.compile("Puducherry Railway Station")).click()
                await expect(page.get_by_test_id("live-preview")).to_contain_text("Puducherry Railway Station")
                await page.get_by_role("button", name="Close directions").click()
            await step("search any address in India (nearest first) → directions", search())

            async def other_region():
                before = set(await page.locator(".yp-live-pin").evaluate_all("els => els.map(e => e.getAttribute('aria-label'))"))
                await page.goto(A.url + "/#explore"); await page.wait_for_timeout(600)
                await page.get_by_role("button", name="Explore Ooty").click()
                await page.evaluate("location.hash = '#access'")
                await expect(page.get_by_test_id("live-locate")).to_be_visible(timeout=20000)
                await page.wait_for_timeout(1500)
                after = set(await page.locator(".yp-live-pin").evaluate_all("els => els.map(e => e.getAttribute('aria-label'))"))
                assert len(after) >= 5 and not (after & before), (len(after), list(after & before)[:3])
                await page.locator('.yp-live-pin[data-kind="place"]').first.click()
                await page.get_by_test_id("card-navigate").click()
                await expect(page.get_by_test_id("live-preview")).to_be_visible()
                await page.get_by_role("button", name="Close directions").click()
            await step("other regions (Ooty): its own places as pins, Navigate works there too", other_region())

            async def no_errors():
                bad = [e for e in errors if "mapbox" not in e.lower()]
                assert not bad, bad[:3]
            await step("no page errors", no_errors())

            async def refused():
                c2 = await new_ctx(b, style="refused")
                pg = await c2.new_page(); await enter(pg)
                await expect(pg.get_by_test_id("live-fallback")).to_contain_text("token was refused", timeout=20000)
                await expect(pg.locator(".leaflet-container, [data-testid=map-3d]").first).to_be_visible(timeout=20000)
                await c2.close()
            await step("token refused → standard map with a plain note", refused())

            async def denied():
                c3 = await new_ctx(b, geo=False)
                pg = await c3.new_page(); await enter(pg)
                await expect(pg.get_by_test_id("live-locate")).to_be_visible(timeout=20000)
                await pg.get_by_test_id("live-locate").click()
                await expect(pg.get_by_test_id("live-loc-msg")).to_contain_text("Location is blocked", timeout=8000)
                await c3.close()
            await step("location blocked → said plainly, no fake position", denied())

            async def phone():
                c4 = await new_ctx(b, width=360, height=740)
                pg = await c4.new_page(); await enter(pg)
                await expect(pg.get_by_test_id("live-locate")).to_be_visible(timeout=20000)
                await pg.locator('.yp-live-pin[data-kind="place"]').first.click()
                await pg.get_by_test_id("card-navigate").click()
                await expect(pg.get_by_test_id("live-start")).to_be_enabled(timeout=8000)
                await pg.get_by_test_id("live-start").click()
                await expect(pg.get_by_test_id("live-nav-bar")).to_be_in_viewport()
                await expect(pg.get_by_test_id("live-banner")).to_be_in_viewport()
                sw = await pg.evaluate("document.documentElement.scrollWidth")
                assert sw <= 361, sw
                await pg.screenshot(path="/tmp/livenav-phone.png")
                await c4.close()
            await step("phone 360 px: banner and bottom bar on screen, no sideways scroll", phone())

        await b.close()
    ok = sum(1 for _, r in results if r)
    print(f"{ok}/{len(results)} passed")
    raise SystemExit(0 if ok == len(results) else 1)

asyncio.run(run())
