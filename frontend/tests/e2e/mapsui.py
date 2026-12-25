"""Yatra Access maps view (VITE_FEATURE_MAPS_UI), browser test. Offline: map style and weather replaced by fixtures.

    python3 tests/e2e/mapsui.py --url URL [--flag on|off] [--chrome PATH]

flag on : full-screen map; search box finds a place by name and opens its card in the panel; filter chips float on
          the map and still filter; the panel is a bottom sheet on phones (handle: small, half, full) and a left
          panel on wide screens; locate button turns on GPS; Route here still works; phone has no sideways scroll.
flag off: the old layout (title, side list), no maps view.
"""
import argparse, asyncio, json, re
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser()
P.add_argument("--url", required=True)
P.add_argument("--flag", default="on", choices=["on", "off"])
P.add_argument("--chrome", default=None)
A = P.parse_args()
results = []
STYLE = {"version": 8, "name": "test", "sources": {}, "layers": [{"id": "bg", "type": "background", "paint": {"background-color": "#efe9dc"}}]}


async def step(name, coro):
    try:
        await coro
        results.append((name, True)); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        results.append((name, False)); print("FAIL", name, "—", " | ".join(str(e).splitlines()[:3])[:300])


async def open_access(b, width, height):
    ctx = await b.new_context(viewport={"width": width, "height": height}, geolocation={"latitude": 11.934, "longitude": 79.83}, permissions=["geolocation"])
    for pat in ["**/*cartocdn*/**", "**/tile.openstreetmap.org/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/api/interpreter", "**/elevation-tiles-prod/**",
                "**/maps.geoapify.com/**", "**/api.geoapify.com/**", "**/nominatim*/**", "**/api.open-meteo.com/**", "**/air-quality-api.open-meteo.com/**"]:
        await ctx.route(pat, lambda r: r.abort())
    await ctx.route("**/tiles.openfreemap.org/**", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(STYLE)))
    pg = await ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    await pg.goto(A.url + "/#discover")
    await pg.get_by_role("button", name="Continue as guest").first.click()
    await pg.wait_for_timeout(700)
    await pg.evaluate("location.hash = '#access'")
    await pg.wait_for_timeout(1500)
    return ctx, pg, errors


async def run():
    async with async_playwright() as p:
        kw = {"args": ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]}
        if A.chrome:
            kw["executable_path"] = A.chrome
        b = await p.chromium.launch(**kw)

        if A.flag == "off":
            ctx, pg, errors = await open_access(b, 1366, 860)

            async def off():
                assert await pg.get_by_test_id("maps-view").count() == 0
                await expect(pg.get_by_role("heading", name="Yatra Access", level=1)).to_be_visible()
                await expect(pg.get_by_role("tablist", name="List")).to_be_visible()
            await step("flag off: old layout, no maps view", off())
            await ctx.close()
        else:
            # ---------- phone ----------
            ctx, pg, errors = await open_access(b, 390, 844)
            view = pg.get_by_test_id("maps-view")

            async def phone_opens():
                await expect(view).to_be_visible(timeout=10000)
                box = await view.bounding_box()
                assert box["width"] >= 388, box
                await expect(view).to_have_attribute("data-sheet", "peek")
                await expect(pg.get_by_test_id("gm-sheet-handle")).to_contain_text(re.compile(r"\d+ places, \d+ facilities nearby"))
                await expect(pg.get_by_test_id("gm-search").locator("input")).to_have_attribute("placeholder", re.compile("^Search "))
                sw = await pg.evaluate("document.documentElement.scrollWidth")
                assert sw <= 391, sw
            await step("phone: full-width map, search box, panel peeking with a count, no sideways scroll", phone_opens())

            async def phone_search():
                inp = pg.get_by_test_id("gm-search").locator("input")
                await inp.fill("beach")
                opts = pg.get_by_test_id("gm-search").get_by_role("option")
                await expect(opts.first).to_be_visible()
                name = (await opts.first.locator("span span").first.inner_text()).strip()
                await opts.first.click()
                await expect(view).to_have_attribute("data-sheet", "half")
                card = pg.get_by_test_id("gm-sheet").locator("section.card-surface").first
                await expect(card).to_contain_text(name)
                await expect(pg.get_by_test_id("gm-sheet").get_by_role("button", name="Route here")).to_be_visible()
                await inp.fill("zzzzqq")
                await expect(pg.get_by_test_id("gm-search")).to_contain_text("No places with that name")
                await pg.get_by_role("button", name="Clear search").click()
            await step("phone: search by name opens the place card in the panel (half height)", phone_search())

            async def phone_sheet():
                h = pg.get_by_test_id("gm-sheet-handle")
                sheet = pg.get_by_test_id("gm-sheet")
                half = (await sheet.bounding_box())["height"]
                await h.click(); await expect(view).to_have_attribute("data-sheet", "full"); await pg.wait_for_timeout(400)
                full = (await sheet.bounding_box())["height"]
                await h.click(); await expect(view).to_have_attribute("data-sheet", "peek"); await pg.wait_for_timeout(400)
                peek = (await sheet.bounding_box())["height"]
                assert peek < half < full, (peek, half, full)
                await expect(sheet).to_be_in_viewport()
            await step("phone: the handle makes the panel small, half and full", phone_sheet())

            async def chips():
                await pg.get_by_test_id("gm-sheet").get_by_role("button", name="Close").first.click()
                await expect(pg.get_by_test_id("gm-sheet-handle")).to_contain_text("nearby")
                chip = pg.get_by_role("button", name=re.compile("^Tourist spots"))
                await expect(chip).to_have_attribute("aria-pressed", "true")
                before = await pg.get_by_test_id("gm-sheet-handle").inner_text()
                await chip.click()
                await expect(chip).to_have_attribute("aria-pressed", "false")
                await expect(pg.get_by_test_id("gm-sheet-handle")).not_to_have_text(before)
                await chip.click()
            await step("filter chips float on the map and still filter", chips())

            async def locate():
                btn = pg.get_by_test_id("gm-locate")
                await btn.click()
                await expect(btn).to_have_attribute("aria-label", "Show my location", timeout=8000)
            await step("locate button turns on GPS", locate())

            async def clean():
                assert not errors, errors[:2]
            await step("phone: no page errors", clean())
            await ctx.close()

            # ---------- wide screen ----------
            ctx, pg, errors = await open_access(b, 1366, 860)

            async def wide():
                view = pg.get_by_test_id("maps-view")
                await expect(view).to_be_visible(timeout=10000)
                sheet = await pg.get_by_test_id("gm-sheet").bounding_box()
                vb = await view.bounding_box()
                assert sheet["width"] <= 410 and sheet["x"] - vb["x"] < 20 and sheet["height"] > vb["height"] * 0.7, (sheet, vb)
                await expect(pg.get_by_test_id("gm-sheet-handle")).to_be_hidden()
                await pg.get_by_test_id("gm-search").locator("input").fill("temple")
                await pg.get_by_test_id("gm-search").get_by_role("option").first.click()
                await pg.get_by_test_id("gm-sheet").get_by_role("button", name="Route here").click()
                await expect(pg.get_by_test_id("gm-sheet").get_by_role("region", name="Directions")).to_be_visible(timeout=10000)
                assert not errors, errors[:2]
            await step("wide screen: left panel over the map; search, then Route here gives directions", wide())
            await ctx.close()
        await b.close()
    ok = sum(1 for _, r in results if r)
    print(f"{ok}/{len(results)} passed")
    raise SystemExit(0 if ok == len(results) else 1)

asyncio.run(run())
