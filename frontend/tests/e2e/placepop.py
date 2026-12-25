"""Destination pop-up after "Route here" (VITE_FEATURE_PLACE_POP), browser test. Offline: map style replaced by a
small local style, Open-Meteo answers replaced by fixtures.

    python3 tests/e2e/placepop.py --url URL --map 3d|flat [--flag on|off] [--chrome PATH]

flag on : Route here → the map shows a pop-up card above the place (name, kind, route time, weather now with US AQI
          and the source named); 3D: the map flies in and tilts; a new Route here replaces it; selecting another
          place removes it; weather down → card without weather, no errors.
flag off: Route here works as before, no pop-up.
"""
import argparse, asyncio, json, re
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser()
P.add_argument("--url", required=True)
P.add_argument("--map", default="3d", choices=["3d", "flat"])
P.add_argument("--flag", default="on", choices=["on", "off"])
P.add_argument("--chrome", default=None)
A = P.parse_args()
results = []
STYLE = {"version": 8, "name": "test", "sources": {}, "layers": [{"id": "bg", "type": "background", "paint": {"background-color": "#efe9dc"}}]}
WX = {"current": {"temperature_2m": 24.3, "weather_code": 1, "is_day": 0}}
AQ = {"current": {"us_aqi": 87}}


async def step(name, coro):
    try:
        await coro
        results.append((name, True)); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        results.append((name, False)); print("FAIL", name, "—", " | ".join(str(e).splitlines()[:3])[:300])


async def new_ctx(b, weather=True, width=1366, height=900):
    ctx = await b.new_context(viewport={"width": width, "height": height}, geolocation={"latitude": 11.934, "longitude": 79.83}, permissions=["geolocation"])
    for pat in ["**/*cartocdn*/**", "**/tile.openstreetmap.org/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/api/interpreter", "**/elevation-tiles-prod/**", "**/maps.geoapify.com/**", "**/nominatim*/**"]:
        await ctx.route(pat, lambda r: r.abort())
    await ctx.route("**/tiles.openfreemap.org/**", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(STYLE)))

    async def meteo(route):
        if not weather:
            return await route.abort()
        body = AQ if "air-quality" in route.request.url else WX
        await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
    await ctx.route("**/api.open-meteo.com/**", meteo)
    await ctx.route("**/air-quality-api.open-meteo.com/**", meteo)
    return ctx


async def enter(page):
    await page.goto(A.url + "/#discover")
    await page.get_by_role("button", name="Continue as guest").first.click()
    await page.wait_for_timeout(700)
    await page.evaluate("location.hash = '#access'")
    await page.wait_for_timeout(1500)


async def open_place(page, nth=0):
    """Open a place card from the list (works for both maps) and return its name."""
    await page.get_by_role("tab", name=re.compile("^Places")).click()
    item = page.locator("[data-testid=place-row]").filter(has_text=re.compile(r"\w")).nth(nth)
    await item.click()
    btn = page.get_by_role("button", name="Route here")
    await expect(btn.first).to_be_visible()
    return btn.first


async def run():
    async with async_playwright() as p:
        kw = {"args": ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]}
        if A.chrome:
            kw["executable_path"] = A.chrome
        b = await p.chromium.launch(**kw)
        errors = []
        ctx = await new_ctx(b)
        page = await ctx.new_page(); page.on("pageerror", lambda e: errors.append(str(e)))
        await enter(page)
        if A.map == "3d":
            await expect(page.get_by_test_id("map-3d-toggle")).to_be_visible(timeout=20000)
        else:
            await expect(page.locator(".leaflet-container")).to_be_visible(timeout=20000)

        if A.flag == "off":
            async def off():
                btn = await open_place(page)
                await btn.click()
                await page.wait_for_timeout(2500)
                assert await page.get_by_test_id("place-pop").count() == 0
            await step("flag off: Route here as before, no pop-up", off())
        else:
            async def pops():
                btn = await open_place(page)
                card_title = (await page.locator("section.card-surface:has(button:has-text('Route here')) h2").first.inner_text()).strip()
                await btn.click()
                pop = page.get_by_test_id("place-pop")
                await expect(pop).to_be_visible(timeout=8000)
                name = (await page.get_by_test_id("place-pop-name").inner_text()).strip()
                assert name and (not card_title or name in card_title or card_title in name), (name, card_title)
                await expect(page.get_by_test_id("place-pop-route")).to_have_text(re.compile(r"^\d+ min, [\d.,]+ (m|km)( \(approx\.\))?$"), timeout=10000)
                await expect(page.get_by_test_id("place-pop-weather")).to_contain_text("24°")
                await expect(page.get_by_test_id("place-pop-weather")).to_contain_text("US AQI 87, Moderate")
                await expect(page.get_by_test_id("place-pop-weather")).to_contain_text("Open-Meteo")
                txt = await pop.inner_text()
                assert not re.search("[·…—]", txt), txt
                await page.wait_for_timeout(3500)
                mapbox = page.locator("[data-testid=map-3d], .leaflet-container").first
                await mapbox.scroll_into_view_if_needed()
                await mapbox.screenshot(path=f"/tmp/placepop-{A.map}.png")
            await step("Route here → pop-up card above the place: name, route time, weather now, AQI, source", pops())

            async def replaced():
                btn = await open_place(page, 1)
                await btn.click()
                await expect(page.get_by_test_id("place-pop")).to_have_count(1, timeout=8000)
                await page.get_by_role("tab", name=re.compile("^Places")).click()
                await page.locator("[data-testid=place-row]").filter(has_text=re.compile(r"\w")).nth(2).click()
                await expect(page.get_by_test_id("place-pop")).to_have_count(0)
            await step("a new Route here replaces the pop-up; picking another place removes it", replaced())

            async def no_weather():
                c2 = await new_ctx(b, weather=False)
                pg = await c2.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
                await enter(pg)
                btn = await open_place(pg)
                await btn.click()
                await expect(pg.get_by_test_id("place-pop")).to_be_visible(timeout=8000)
                await pg.wait_for_timeout(1500)
                assert await pg.get_by_test_id("place-pop-weather").count() == 0
                assert not errs, errs[:2]
                await c2.close()
            await step("weather service down → card without weather, nothing guessed, no errors", no_weather())

            async def phone():
                c3 = await new_ctx(b, width=360, height=740)
                pg = await c3.new_page(); await enter(pg)
                btn = await open_place(pg)
                await btn.click()
                await expect(pg.get_by_test_id("place-pop")).to_be_visible(timeout=8000)
                sw = await pg.evaluate("document.documentElement.scrollWidth")
                assert sw <= 361, sw
                await c3.close()
            await step("phone 360 px: pop-up fits, no sideways scroll", phone())

        async def clean():
            assert not errors, errors[:3]
        await step("no page errors", clean())
        await b.close()
    ok = sum(1 for _, r in results if r)
    print(f"{ok}/{len(results)} passed")
    raise SystemExit(0 if ok == len(results) else 1)

asyncio.run(run())
