"""Travel Safety (VITE_FEATURE_SAFETY), browser test.

    python3 tests/e2e/safety.py --url http://127.0.0.1:4312 [--flag on|off] [--chrome PATH]

flag on : Safety in the sidebar and the phone tab bar; 112 and other numbers are tel: links; location permission
          denied → plain error, nothing invented; permission granted → current location; trusted contacts
          (bad number refused, call + WhatsApp links); reviewed WhatsApp message with the exact text; offline →
          "Last known location", message says LAST KNOWN, nearby list from the saved copy; back online with
          "Keep updating" → current again at the new position; reload keeps the last known location;
          OpenStreetMap down → honest message; phone 360 px has no sideways scroll.
          OpenStreetMap (Overpass) answers are faked inside the test; nothing leaves the machine.
flag off: no Safety entry, #safety opens Discover.
"""
import argparse, asyncio, json, re, sys
from urllib.parse import unquote
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser()
P.add_argument("--url", required=True)
P.add_argument("--flag", default="on", choices=["on", "off"])
P.add_argument("--chrome", default=None)
A = P.parse_args()
results = []
PUDU = {"latitude": 11.9340, "longitude": 79.8300, "accuracy": 18}
MOVED = {"latitude": 11.9420, "longitude": 79.8360, "accuracy": 9}
OSM = {"mode": "ok", "calls": 0}
OVERPASS = {"elements": [
    {"type": "node", "id": 101, "lat": 11.9352, "lon": 79.8312, "tags": {"amenity": "police", "name": "Grand Bazaar Police Station", "addr:street": "Mission Street", "phone": "0413 2336363"}},
    {"type": "node", "id": 102, "lat": 11.9301, "lon": 79.8265, "tags": {"amenity": "police"}},
    {"type": "way", "id": 201, "center": {"lat": 11.9401, "lon": 79.8402}, "tags": {"amenity": "hospital", "name": "Test General Hospital", "emergency": "yes"}},
    {"type": "node", "id": 301, "lat": 11.9500, "lon": 79.8500, "tags": {"amenity": "fire_station", "name": "Test Fire Station"}},
]}


async def step(name, coro):
    try:
        await coro
        results.append((name, True)); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        results.append((name, False)); print("FAIL", name, "—", " | ".join(str(e).splitlines()[:3])[:300])


async def overpass(route):
    OSM["calls"] += 1
    if OSM["mode"] == "down":
        return await route.abort()
    await route.fulfill(status=200, content_type="application/json", body=json.dumps(OVERPASS))


async def new_ctx(b, *, geo, width=1366, height=900):
    kw = {"viewport": {"width": width, "height": height}}
    if geo:
        kw.update(geolocation=PUDU, permissions=["geolocation"])
    ctx = await b.new_context(**kw)
    for pat in ["**/*cartocdn*/**", "**/tile.openstreetmap.org/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/accounts.google.com/**", "**/api.open-meteo.com/**"]:
        await ctx.route(pat, lambda r: r.abort())
    await ctx.route("**/api/interpreter", overpass)
    return ctx


async def enter(page):
    await page.goto(A.url + "/#discover")
    await page.get_by_role("button", name="Continue as guest").first.click()
    await page.wait_for_timeout(800)


async def run():
    async with async_playwright() as p:
        kw = {"args": ["--no-sandbox"]}
        if A.chrome:
            kw["executable_path"] = A.chrome
        b = await p.chromium.launch(**kw)
        errors = []

        if A.flag == "off":
            ctx = await new_ctx(b, geo=False)
            page = await ctx.new_page(); page.on("pageerror", lambda e: errors.append(str(e)))
            await enter(page)

            async def off():
                assert await page.get_by_test_id("nav-safety").count() == 0
                await page.goto(A.url + "/#safety"); await page.wait_for_timeout(800)
                assert await page.get_by_test_id("safety-center").count() == 0
            await step("flag off: no Safety entry, #safety does not open it", off())
        else:
            # ---------------- 1. no location permission ----------------
            ctx = await new_ctx(b, geo=False)
            page = await ctx.new_page(); page.on("pageerror", lambda e: errors.append(str(e)))
            await enter(page)

            async def nav():
                await page.get_by_test_id("nav-safety").click()
                await expect(page.get_by_role("heading", name="Travel Safety")).to_be_visible()
                assert await page.get_by_test_id("call-112").get_attribute("href") == "tel:112"
                await expect(page.get_by_text("1800-11-1363")).to_be_visible()
                await expect(page.get_by_test_id("loc-none")).to_be_visible()
                assert OSM["calls"] == 0, "no map lookup before a location is chosen"
            await step("Safety in the sidebar; 112 and the tourist helpline are tel: links; nothing looked up yet", nav())

            async def denied():
                await page.get_by_test_id("locate").click()
                await expect(page.get_by_test_id("loc-error")).to_contain_text("permission is off")
                assert await page.get_by_test_id("loc-coords").count() == 0
                await expect(page.get_by_test_id("safety-share")).to_contain_text("Get your location first")
            await step("permission denied: plain explanation, no position shown or invented", denied())

            async def centre():
                await page.get_by_test_id("use-centre").click()
                await expect(page.get_by_test_id("near-centre")).to_contain_text("not your position")
                items = page.get_by_test_id("near-item")
                await expect(items).to_have_count(2)
                await expect(items.nth(0)).to_contain_text("Grand Bazaar Police Station")
                await expect(items.nth(1)).to_contain_text("Name not listed")
                await expect(items.nth(1)).to_contain_text("Address not listed")
                await expect(items.nth(1)).to_contain_text("Phone not listed")
                assert await items.nth(0).get_by_role("link", name="0413 2336363").get_attribute("href") == "tel:04132336363"
                href = await items.nth(0).get_by_test_id("near-directions").get_attribute("href")
                assert href.startswith("https://www.google.com/maps/dir/?api=1&destination=11.935200,79.831200"), href
                await page.get_by_role("button", name=re.compile("Hospitals")).click()
                await expect(page.get_by_test_id("near-item").first).to_contain_text("has an emergency department")
            await step("without GPS: search around the region centre only when asked, labelled; OSM facts only", centre())
            await ctx.close()

            # ---------------- 2. permission granted ----------------
            ctx = await new_ctx(b, geo=True)
            page = await ctx.new_page(); page.on("pageerror", lambda e: errors.append(str(e)))
            await enter(page)
            await page.goto(A.url + "/#safety"); await page.wait_for_timeout(800)

            async def live():
                await page.get_by_test_id("locate").click()
                await expect(page.get_by_test_id("loc-badge")).to_contain_text("Current")
                await expect(page.get_by_test_id("loc-coords")).to_have_text("11.93400, 79.83000")
                await expect(page.get_by_test_id("safety-location")).to_contain_text("accurate to about 18 m")
                await expect(page.get_by_test_id("near-item").first).to_be_visible()
            await step("permission granted: current location with time and accuracy; nearby list loads", live())

            async def contacts():
                f = page.get_by_test_id("contact-form")
                await f.get_by_placeholder("Name").fill("Amma")
                await f.get_by_placeholder(re.compile("Phone")).fill("12345")
                await f.get_by_role("button", name="Save").click()
                await expect(page.get_by_test_id("contact-error")).to_contain_text("doesn't look right")
                await f.get_by_placeholder(re.compile("Phone")).fill("98765 43210")
                await f.get_by_placeholder(re.compile("Relation")).fill("Mother")
                await f.get_by_role("button", name="Save").click()
                row = page.get_by_test_id("contact-row")
                await expect(row).to_have_count(1)
                await expect(row).to_contain_text("+91 98765 43210")
                assert await row.get_by_role("link", name="Call Amma").get_attribute("href") == "tel:+919876543210"
                assert await row.get_by_role("link", name="WhatsApp Amma").get_attribute("href") == "https://wa.me/919876543210"
                await f.get_by_placeholder("Name").fill("Ravi")
                await f.get_by_placeholder(re.compile("Phone")).fill("+91 91234 56789")
                await f.get_by_role("button", name="Save").click()
                await expect(row).to_have_count(2)
            await step("trusted contacts: bad number refused; saved with call and WhatsApp links", contacts())

            async def share():
                s = page.get_by_test_id("safety-share")
                await s.get_by_role("checkbox", name="Amma").check()
                await s.get_by_role("checkbox", name="Ravi").check()
                await page.get_by_test_id("review-share").click()
                text = await page.get_by_test_id("share-text").inner_text()
                assert "This is my location at" in text and "LAST KNOWN" not in text, text
                assert "https://www.google.com/maps?q=11.934000,79.830000" in text and "not a live tracker" in text, text
                links = page.get_by_test_id("share-review").get_by_role("link", name=re.compile("^WhatsApp "))
                await expect(links).to_have_count(2)
                href = await links.first.get_attribute("href")
                assert href.startswith("https://wa.me/919876543210?text="), href
                assert unquote(href.split("text=", 1)[1]) == text, "the link carries exactly the reviewed text"
            await step("share: pick contacts, review the exact message, one WhatsApp link per contact", share())

            async def offline():
                await page.get_by_test_id("keep-updating").check()
                await ctx.set_offline(True); await page.wait_for_timeout(600)
                await expect(page.get_by_test_id("loc-offline")).to_be_visible()
                await expect(page.get_by_test_id("loc-badge")).to_contain_text("Last known location")
                await page.get_by_test_id("review-share").click()
                text = await page.get_by_test_id("share-text").inner_text()
                assert "LAST KNOWN location" in text and "I may have moved since" in text, text
                await expect(page.get_by_test_id("share-review")).to_contain_text("You're offline")
                await expect(page.get_by_test_id("near-saved")).to_contain_text("saved on this device")
                await expect(page.get_by_test_id("near-item").first).to_be_visible()
            await step("offline: 'Last known location', never live; message says LAST KNOWN; saved nearby list", offline())

            async def back():
                await ctx.set_geolocation(MOVED)
                await ctx.set_offline(False); await page.wait_for_timeout(500)
                await expect(page.get_by_test_id("loc-badge")).to_contain_text("Current", timeout=8000)
                await expect(page.get_by_test_id("loc-coords")).to_have_text("11.94200, 79.83600")
                assert await page.get_by_test_id("loc-offline").count() == 0
            await step("back online with 'Keep updating': current again, at the new position", back())

            async def reload():
                await page.get_by_test_id("keep-updating").uncheck()
                await page.reload(); await page.wait_for_timeout(900)
                await expect(page.get_by_test_id("loc-badge")).to_contain_text("Last known location")
                await expect(page.get_by_test_id("loc-coords")).to_have_text("11.94200, 79.83600")
                await expect(page.get_by_test_id("contact-row")).to_have_count(2)
            await step("after a reload: last known location (not live) and contacts kept on the device", reload())

            async def osm_down():
                OSM["mode"] = "down"
                await page.evaluate("localStorage.removeItem('yp:safety:nearby')")
                await page.reload(); await page.wait_for_timeout(1500)
                await expect(page.get_by_test_id("near-unavailable")).to_contain_text("could not be reached", timeout=10000)
                await expect(page.get_by_test_id("near-unavailable")).to_contain_text("112")
                assert await page.get_by_test_id("near-item").count() == 0
                OSM["mode"] = "ok"
            await step("OpenStreetMap down and nothing saved: says so, points to 112, lists nothing", osm_down())

            async def forget():
                await page.get_by_role("button", name="Forget saved location").click()
                await expect(page.get_by_test_id("loc-none")).to_be_visible()
                assert await page.evaluate("localStorage.getItem('yp:safety:last')") is None
            await step("'Forget saved location' clears it from the device", forget())
            await ctx.close()

            # ---------------- 3. phone ----------------
            ctx = await new_ctx(b, geo=True, width=360, height=740)
            page = await ctx.new_page(); page.on("pageerror", lambda e: errors.append(str(e)))
            await enter(page)

            async def phone():
                await page.get_by_test_id("nav-safety-mobile").click()
                await expect(page.get_by_role("heading", name="Travel Safety")).to_be_visible()
                await expect(page.get_by_test_id("call-112")).to_be_visible()
                for tab in ("safety", "discover", "plan"):
                    await page.goto(A.url + f"/#{tab}"); await page.wait_for_timeout(700)
                    assert not await page.evaluate("document.documentElement.scrollWidth > innerWidth"), tab
            await step("phone 360 px: Safety one tap from the tab bar, 112 visible, no sideways scroll", phone())
            await ctx.close()

        async def clean():
            assert not errors, errors[:2]
        await step("no page errors", clean())
        await b.close()


asyncio.run(run())
ok = sum(1 for _, r in results if r)
print(f"{ok}/{len(results)} passed")
sys.exit(0 if ok == len(results) else 1)
