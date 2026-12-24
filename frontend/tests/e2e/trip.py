"""Home town + From → To trip + suggestions, browser test (VITE_FEATURE_TRIP_SUGGEST).

    python3 tests/e2e/trip.py --url http://127.0.0.1:4307 [--flag on|off] [--chrome PATH]

The weather service is replaced by fixed answers (rainy / dry / unreachable), so results never depend on the network.
flag on : after "Continue as guest" the home-town step shows (empty refused, Skip-able); the home town is in Profile
          settings; Trip Plan starts with From (prefilled) → To, date and time; a past date is refused; rain hides
          open-air places; saved beaches + dry evening put a beach first; unreachable weather says "not known";
          New trip asks again; phone width has no sideways scroll; no page errors.
flag off: no home-town step and no trip start card.
"""
import argparse, asyncio, json, re, sys
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser()
P.add_argument("--url", required=True)
P.add_argument("--flag", default="on", choices=["on", "off"])
P.add_argument("--chrome", default=None)
A = P.parse_args()
results = []
WEATHER = {"mode": "rain"}


async def step(name, coro):
    try:
        await coro
        results.append((name, True)); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        results.append((name, False)); print("FAIL", name, "—", " | ".join(str(e).splitlines()[:3])[:300])


async def weather(route):
    if WEATHER["mode"] == "down":
        return await route.abort()
    rain, temp = (85, 26) if WEATHER["mode"] == "rain" else (5, 28)
    await route.fulfill(status=200, content_type="application/json",
                        body=json.dumps({"hourly": {"temperature_2m": [temp] * 24, "precipitation_probability": [rain] * 24}}))


async def run():
    async with async_playwright() as p:
        kw = {"args": ["--no-sandbox"]}
        if A.chrome:
            kw["executable_path"] = A.chrome
        b = await p.chromium.launch(**kw)
        ctx = await b.new_context(viewport={"width": 1366, "height": 900})
        for pat in ["**/*cartocdn*/**", "**/*openstreetmap*/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/accounts.google.com/**"]:
            await ctx.route(pat, lambda r: r.abort())
        await ctx.route("**/api.open-meteo.com/**", weather)
        page = await ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto(A.url + "/#discover")
        await page.get_by_role("button", name="Continue as guest").first.click()
        await page.wait_for_timeout(800)
        home = page.get_by_role("form", name="Your home town")

        if A.flag == "off":
            async def off():
                assert await home.count() == 0
                await expect(page.locator("aside").first).to_be_visible()
                await page.goto(A.url + "/#plan"); await page.wait_for_timeout(1000)
                assert await page.get_by_role("form", name="Plan a new trip").count() == 0
            await step("flag off: no home-town step, no trip start", off())
        else:
            async def ask():
                await expect(home).to_be_visible()
                await home.get_by_role("button", name=re.compile("Continue")).click()
                await expect(home.get_by_role("alert")).to_contain_text("home town")
                await page.get_by_label("Home town (native place)").fill("Chennai")
                await home.get_by_role("button", name=re.compile("Continue")).click()
                await expect(page.locator("aside").first).to_be_visible(timeout=8000)
            await step("home-town step after sign-in: empty refused, Chennai saved", ask())

            async def profile():
                await page.locator("aside").first.get_by_role("button", name="Profile settings").click()
                await expect(page.get_by_role("form", name="Home town").get_by_label("Home town (native place)")).to_have_value("Chennai")
            await step("home town shown in Profile settings", profile())

            form = page.get_by_role("form", name="Plan a new trip")

            async def start():
                await page.goto(A.url + "/#plan")
                await expect(form).to_be_visible(timeout=8000)
                await expect(form.get_by_label("From")).to_have_value("Chennai")
                await expect(form.get_by_label("To")).to_have_value("puducherry")
                await form.get_by_label("Trip date").fill("2020-01-01")
                await form.get_by_role("button", name=re.compile("Show suggestions")).click()
                await expect(form.get_by_role("alert")).to_contain_text("today or a later date")
            await step("Trip Plan starts with From (home town) → To; a past date is refused", start())

            async def rainy():
                WEATHER["mode"] = "rain"
                from datetime import date
                await form.get_by_label("Trip date").fill(date.today().isoformat())
                await form.get_by_label("Start sightseeing at").fill("06:00")
                await form.get_by_role("button", name=re.compile("Show suggestions")).click()
                trip = page.get_by_role("region", name="Your trip")
                await expect(trip).to_contain_text("Chennai")
                await expect(trip).to_contain_text("Puducherry")
                await expect(page.get_by_text(re.compile("85% chance of rain"))).to_be_visible(timeout=8000)
                cards = page.get_by_test_id("suggestion")
                await expect(cards.first).to_be_visible(timeout=8000)
                assert await cards.filter(has_text=re.compile(r"\bBeach\b")).count() == 0, "beach suggested in heavy rain"
                await expect(cards.filter(has_text="rain is likely (85%)").first).to_be_visible()
            await step("rain likely: no open-air places, reasons name the rain", rainy())

            async def liked_evening():
                WEATHER["mode"] = "dry"
                await page.evaluate("localStorage.setItem('yp:saved', JSON.stringify(['promenade-beach','paradise-beach']))")
                await page.reload(); await page.wait_for_timeout(800)
                await page.get_by_role("button", name="Change trip").click()
                await form.get_by_label("Start sightseeing at").fill("18:00")
                await form.get_by_role("button", name=re.compile("Show suggestions")).click()
                first = page.get_by_test_id("suggestion").first
                await expect(first).to_contain_text("Beach", timeout=8000)
                await expect(first).to_contain_text("You saved 2 beaches")
                await expect(page.get_by_text(re.compile("Picked from the 2 places you saved"))).to_be_visible()
            await step("saved beaches + dry evening → a beach first, reason says why", liked_evening())

            async def down():
                WEATHER["mode"] = "down"
                await page.get_by_role("button", name="Change trip").click()
                await form.get_by_label("Start sightseeing at").fill("10:00")
                await form.get_by_role("button", name=re.compile("Show suggestions")).click()
                await expect(page.get_by_text(re.compile("Weather: not known"))).to_be_visible(timeout=12000)
                await expect(page.get_by_test_id("suggestion").first).to_be_visible()
            await step("weather unreachable → 'Weather: not known', suggestions still shown", down())

            async def new_trip():
                await page.get_by_role("button", name="New trip").click()
                await expect(form).to_be_visible()
                await expect(form.get_by_label("From")).to_have_value("Chennai")
            await step("New trip asks From → To again, home town prefilled", new_trip())

            async def phone():
                m = await ctx.new_page()
                await m.set_viewport_size({"width": 360, "height": 780})
                await m.goto(A.url + "/#plan"); await m.wait_for_timeout(1500)
                await expect(m.get_by_role("form", name="Plan a new trip")).to_be_visible()
                assert await m.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
                await m.close()
            await step("phone 360 px: no sideways scroll", phone())

            async def skip():
                g = await (await b.new_context()).new_page()
                await g.goto(A.url + "/#discover")
                await g.get_by_role("button", name="Continue as guest").first.click()
                await g.get_by_role("button", name="Skip for now").click()
                await expect(g.locator("aside").first).to_be_visible(timeout=8000)
            await step("home-town step can be skipped", skip())

        async def clean():
            assert not errors, errors[:2]
        await step("no page errors", clean())
        await b.close()
    failed = [n for n, ok in results if not ok]
    print(f"{len(results) - len(failed)}/{len(results)} passed")
    sys.exit(1 if failed else 0)


asyncio.run(run())
