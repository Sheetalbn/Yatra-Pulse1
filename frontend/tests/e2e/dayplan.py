"""Plan my day (VITE_FEATURE_DAY_PLAN, with regions on): saved Mahabalipuram places scheduled by part of day,
with packing tips from a faked Open-Meteo forecast (rainy and cold, then unreachable).

    python3 tests/e2e/dayplan.py --url http://127.0.0.1:4333 [--flag on|off] [--chrome PATH]
"""
import argparse, asyncio, json, re
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser(); P.add_argument("--url", required=True); P.add_argument("--flag", default="on"); P.add_argument("--chrome", default=None)
A = P.parse_args()
SAVED = ["mb-shore-temple", "mb-pancha-rathas", "mb-arjunas-penance", "mb-india-seashell-museum", "mb-mahabalipuram-beach", "mb-lighthouse"]
results = []


async def step(name, coro):
    try:
        await coro; results.append(True); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        results.append(False); print("FAIL", name, "—", " | ".join(str(e).splitlines()[:3])[:300])


def forecast(rainy_cold):
    temps = [14 if h < 9 else 22 for h in range(24)] if rainy_cold else [27] * 24
    rain = [75 if 13 <= h < 17 else 10 for h in range(24)] if rainy_cold else [5] * 24
    return json.dumps({"hourly": {"time": [f"x{h}" for h in range(24)], "temperature_2m": temps, "precipitation_probability": rain}})


async def run():
    async with async_playwright() as p:
        kw = {"args": ["--no-sandbox"]}
        if A.chrome: kw["executable_path"] = A.chrome
        b = await p.chromium.launch(**kw)
        ctx = await b.new_context(viewport={"width": 1366, "height": 900})
        mode = {"v": "rainy"}
        async def meteo(route):
            if mode["v"] == "down": return await route.abort()
            await route.fulfill(status=200, content_type="application/json", body=forecast(mode["v"] == "rainy"))
        await ctx.route("**/api.open-meteo.com/**", meteo)
        for pat in ["**/*cartocdn*/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/accounts.google.com/**"]:
            await ctx.route(pat, lambda r: r.abort())
        await ctx.add_init_script(f"localStorage.setItem('yp:region', JSON.stringify('mahabalipuram')); localStorage.setItem('yp:saved', JSON.stringify({json.dumps(SAVED)}))")
        page = await ctx.new_page(); errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto(A.url + "/#saved")
        await page.get_by_role("button", name="Continue as guest").click()
        await page.wait_for_timeout(1200)
        await page.get_by_role("button", name="Saved").first.click()
        await page.wait_for_timeout(1500)

        if A.flag == "off":
            async def off(): assert await page.get_by_test_id("day-planner").count() == 0
            await step("flag off: no Plan my day panel", off())
        else:
            dp = page.get_by_test_id("day-planner")
            async def plan():
                await expect(dp).to_be_visible()
                await dp.get_by_test_id("dayplan-go").click()
                tips = dp.get_by_test_id("dayplan-tips")
                await expect(tips.locator("[data-kind=rain]")).to_contain_text("umbrella or a raincoat: up to 75% chance of rain")
                await expect(tips.locator("[data-kind=cold]")).to_contain_text("jacket")
                await expect(dp.get_by_test_id("dayplan-slot-morning")).to_be_visible()
                names = await dp.locator("li li p.font-bold").all_inner_texts()
                assert len(names) + (await dp.get_by_test_id("dayplan-unplaced").count()) >= 5, names
                aft = await dp.get_by_test_id("dayplan-slot-afternoon").inner_text() if await dp.get_by_test_id("dayplan-slot-afternoon").count() else ""
                assert "Mahabalipuram Beach" not in aft, "open-air beach put in the rainy afternoon"
                assert "India Seashell Museum" in aft, "indoor museum should take the rainy afternoon"
                await expect(dp).to_contain_text(re.compile("Weather: Open-Meteo"))
            await step("rainy, cold day: umbrella + jacket tips; open-air out of the wet afternoon, museum in it", plan())

            async def fine():
                mode["v"] = "fine"
                await dp.get_by_test_id("dayplan-go").click()
                await expect(dp.get_by_test_id("dayplan-tips").locator("[data-kind=fine]")).to_be_visible()
                assert await dp.get_by_test_id("dayplan-tips").locator("[data-kind=rain]").count() == 0
            await step("fine day: no umbrella or jacket", fine())

            async def down():
                mode["v"] = "down"
                await dp.get_by_test_id("dayplan-go").click()
                await expect(dp.get_by_test_id("dayplan-tips").locator("[data-kind=unknown]")).to_be_visible()
                await expect(dp).to_contain_text("could not be reached")
                await expect(dp.get_by_test_id("dayplan-slot-morning")).to_be_visible()
            await step("weather service down: honest 'no forecast', plan still made", down())

            async def phone():
                await page.set_viewport_size({"width": 360, "height": 800})
                await page.wait_for_timeout(400)
                sw = await page.evaluate("document.documentElement.scrollWidth")
                assert sw <= 361, f"sideways scroll at 360 px ({sw})"
            await step("phone 360 px: no sideways scroll", phone())
        await step("no page errors", asyncio.sleep(0) if not errors else asyncio.sleep(0, result=(_ for _ in ()).throw(AssertionError(errors[:2]))))
        await b.close()
    print(f"{sum(results)}/{len(results)} passed")
    raise SystemExit(0 if all(results) else 1)

asyncio.run(run())
