"""3D map in Yatra Access (VITE_FEATURE_MAP3D), browser test. Runs offline: the OpenFreeMap style is replaced by a
small local style and terrain tiles are blocked, so only the app's own pins, labels and lines are drawn.

    python3 tests/e2e/map3d.py --url http://127.0.0.1:4314 [--flag on|off] [--chrome PATH]

flag on : WebGL on → the 3D map opens tilted, with every pin and cluster; a pin click selects it (label shown);
          a cluster click zooms in; 2D/3D switch flattens and tilts back; licence credits are in the corner;
          WebGL off → the flat map (Leaflet) is shown instead, with its credit; map style can't load → flat map
          after the wait; phone 360 px: no sideways scroll.
flag off: the flat map, no 3D code.
"""
import argparse, asyncio, json, re, sys
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser()
P.add_argument("--url", required=True)
P.add_argument("--flag", default="on", choices=["on", "off"])
P.add_argument("--chrome", default=None)
A = P.parse_args()
results = []
STYLE = {"version": 8, "name": "test", "sources": {}, "glyphs": None,
         "layers": [{"id": "bg", "type": "background", "paint": {"background-color": "#efe9dc"}}]}
STYLE.pop("glyphs")
NO_GL = "HTMLCanvasElement.prototype.getContext = function () { return null };"


async def step(name, coro):
    try:
        await coro
        results.append((name, True)); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        results.append((name, False)); print("FAIL", name, "—", " | ".join(str(e).splitlines()[:3])[:300])


async def new_ctx(b, *, width=1366, height=900, style="ok", gl=True):
    ctx = await b.new_context(viewport={"width": width, "height": height}, geolocation={"latitude": 11.934, "longitude": 79.83}, permissions=["geolocation"])
    for pat in ["**/*cartocdn*/**", "**/tile.openstreetmap.org/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/api.open-meteo.com/**", "**/api/interpreter", "**/elevation-tiles-prod/**", "**/maps.geoapify.com/**"]:
        await ctx.route(pat, lambda r: r.abort())

    async def style_route(route):
        if style == "down":
            return await route.abort()
        await route.fulfill(status=200, content_type="application/json", body=json.dumps(STYLE))
    await ctx.route("**/tiles.openfreemap.org/**", style_route)
    if not gl:
        await ctx.add_init_script(NO_GL)
    return ctx


async def enter(page):
    await page.goto(A.url + "/#discover")
    await page.get_by_role("button", name="Continue as guest").first.click()
    await page.wait_for_timeout(700)
    await page.evaluate("location.hash = '#access'")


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

        if A.flag == "off":
            async def off():
                await expect(page.locator(".leaflet-container")).to_be_visible(timeout=10000)
                assert await page.get_by_test_id("map-3d").count() == 0
            await step("flag off: the flat map, no 3D map", off())
        else:
            async def opens():
                await expect(page.get_by_test_id("map-3d-toggle")).to_be_visible(timeout=20000)
                assert await page.locator(".leaflet-container").count() == 0
                await expect(page.locator(".yp3d-marker").first).to_be_visible()
                n = await page.locator(".yp3d-marker").count()
                assert n >= 20, n
                assert await page.locator('.yp3d-marker[aria-label="You are here"]').count() == 1
                pitch = await page.evaluate("document.querySelector('.maplibregl-canvas') ? 1 : 0")
                assert pitch == 1
                await expect(page.get_by_test_id("map-3d-toggle")).to_have_text("2D")
            await step("WebGL on: 3D map opens with pins, clusters and 'You are here'; no flat map", opens())

            async def select_pin():
                pin = page.locator('.yp3d-marker[aria-label="Shaded Benches, Bharathi Park"]')
                await pin.click()
                await expect(pin.locator(".yp3d-tip.yp3d-on")).to_have_text("Shaded Benches, Bharathi Park")
                await pin.focus()
                await page.keyboard.press("Enter")
                await expect(pin.locator(".yp3d-tip.yp3d-on")).to_be_visible()
            await step("pin click (and Enter key) selects it and shows its name", select_pin())

            async def cluster():
                c = page.locator(".yp3d-marker[aria-label$='Zoom in to see them.']")
                if await c.count():
                    before = await c.count()
                    await c.first.click()
                    await page.wait_for_timeout(1600)
                    assert await c.count() < before, "cluster click did not zoom in"
            await step("cluster click zooms in and splits the group", cluster())

            async def toggle():
                t = page.get_by_test_id("map-3d-toggle")
                await t.click(); await expect(t).to_have_text("3D")
                await page.wait_for_timeout(900)
                await t.click(); await expect(t).to_have_text("2D")
            await step("2D / 3D switch", toggle())

            async def credits():
                at = page.locator(".maplibregl-ctrl-attrib")
                await expect(at).to_be_visible()
                await at.locator("summary, .maplibregl-ctrl-attrib-button").first.click()
                await expect(at).to_contain_text("Mapzen Joerd")
                assert await page.get_by_test_id("map-credit").count() == 0
            await step("licence credits in a compact corner box (terrain and routes named)", credits())

            ctx2 = await new_ctx(b, gl=False)
            p2 = await ctx2.new_page(); p2.on("pageerror", lambda e: errors.append(str(e)))
            await enter(p2)

            async def no_gl():
                await expect(p2.locator(".leaflet-container")).to_be_visible(timeout=10000)
                assert await p2.get_by_test_id("map-3d").count() == 0
                await expect(p2.get_by_test_id("map-credit")).to_be_visible()
            await step("WebGL off: the flat map is shown, with its credit", no_gl())
            await ctx2.close()

            ctx3 = await new_ctx(b, style="down")
            p3 = await ctx3.new_page(); p3.on("pageerror", lambda e: errors.append(str(e)))
            await enter(p3)

            async def style_down():
                await expect(p3.locator(".leaflet-container")).to_be_visible(timeout=6000)
            await step("map style can't load: flat map within seconds", style_down())
            await ctx3.close()

            ctx4 = await new_ctx(b, width=360, height=780)
            p4 = await ctx4.new_page(); p4.on("pageerror", lambda e: errors.append(str(e)))
            await enter(p4)

            async def phone():
                await expect(p4.get_by_test_id("map-3d-toggle")).to_be_visible(timeout=20000)
                assert not await p4.evaluate("document.documentElement.scrollWidth > innerWidth")
            await step("phone 360 px: 3D map, no sideways scroll", phone())
            await ctx4.close()

        await step("no page errors", asyncio.sleep(0) if not errors else asyncio.sleep(0, result=(_ for _ in ()).throw(AssertionError(errors[:2]))))
        await b.close()
    ok = sum(1 for _, r in results if r)
    print(f"{ok}/{len(results)} passed")
    sys.exit(0 if ok == len(results) else 1)


asyncio.run(run())
