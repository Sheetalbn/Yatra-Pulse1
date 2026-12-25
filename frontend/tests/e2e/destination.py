"""'Where's this trip?' page after login (VITE_FEATURE_DEST_PICKER, with regions and trip suggestions on).

    python3 tests/e2e/destination.py --url http://127.0.0.1:4311 [--chrome PATH]
"""
import argparse, asyncio, re
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser(); P.add_argument("--url", required=True); P.add_argument("--chrome", default=None); A = P.parse_args()
results = []


async def step(name, coro):
    try:
        await coro; results.append(True); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        results.append(False); print("FAIL", name, "—", " | ".join(str(e).splitlines()[:3])[:300])


async def run():
    async with async_playwright() as p:
        kw = {"args": ["--no-sandbox"]}
        if A.chrome: kw["executable_path"] = A.chrome
        b = await p.chromium.launch(**kw)
        ctx = await b.new_context(viewport={"width": 1366, "height": 900})
        for pat in ["**/*cartocdn*/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/accounts.google.com/**", "**/api.open-meteo.com/**"]:
            await ctx.route(pat, lambda r: r.abort())
        page = await ctx.new_page(); errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto(A.url + "/")
        await page.get_by_role("button", name="Continue as guest").click()
        await page.get_by_role("button", name="Skip for now").click()
        dp = page.get_by_test_id("destination-picker")

        async def shown():
            await expect(dp.get_by_role("heading", name="Where's this trip?")).to_be_visible()
            assert await dp.locator("[data-testid^=dest-]").count() == 12
            for rid in ("puducherry", "chennai", "madurai", "rameswaram", "mahabalipuram"):
                await expect(dp.get_by_test_id(f"dest-{rid}")).to_be_visible()
            await expect(dp.get_by_test_id("dest-mahabalipuram")).to_contain_text("53 places to explore")
            await expect(dp.get_by_test_id("dest-chennai")).to_contain_text("29 places to explore")
            assert await dp.get_by_test_id("dest-chennai").locator("img").count() == 1
            assert await dp.get_by_test_id("dest-puducherry").locator("img").count() == 1
        await step("after login: a page of every place (photo tile + name), with honest coverage", shown())

        async def pick():
            await dp.get_by_test_id("dest-mahabalipuram").click()
            await expect(page.get_by_test_id("destination-picker")).to_have_count(0)
            await expect(page.locator("article").first).to_contain_text(re.compile("Shore Temple|Pancha Rathas|Arjuna"), timeout=8000)
        await step("choosing Mahabalipuram opens Discover with its places", pick())

        async def plan():
            await page.get_by_role("button", name="Trip Plan").first.click()
            await expect(page.get_by_role("region", name="Your trip")).to_contain_text("Trip to Mahabalipuram")
            assert await page.get_by_role("heading", name="Where’s this trip?").count() == 0, "the form is still on Trip Plan"
            assert await page.get_by_role("form", name="Plan a new trip").count() == 0
            await expect(page.get_by_text(re.compile("Suggested for you", re.I)).first).to_be_visible()
            hs = await page.evaluate("[...document.querySelectorAll('main h1, main h2')].map(h => h.textContent.trim())")
            want = ["Trip Plan", "How much would you like to spend on food?", "Who’s going?", "Your route", "Suggested for you"]
            idx = [next(i for i, h in enumerate(hs) if h == w) for w in want]
            assert idx == sorted(idx), hs
        await step("Trip Plan: no 'Where's this trip?' form; trip and suggestions for the chosen place", plan())

        async def change():
            await page.get_by_role("button", name="Change place").click()
            await expect(page.get_by_test_id("destination-picker")).to_be_visible()
            await page.get_by_test_id("dest-puducherry").click()
            await page.get_by_role("button", name="Trip Plan").first.click()
            await expect(page.get_by_role("region", name="Your trip")).to_contain_text("Trip to Puducherry")
        await step("'Change place' brings the page back; Puducherry switches the trip", change())

        async def reload():
            await page.reload(); await page.wait_for_timeout(800)
            assert await page.get_by_test_id("destination-picker").count() == 0
        await step("a reload in the same sign-in doesn't ask again", reload())

        async def phone():
            await page.set_viewport_size({"width": 360, "height": 800})
            await page.get_by_role("button", name="Change place").click()
            await expect(page.get_by_test_id("destination-picker")).to_be_visible()
            w = await page.evaluate("document.documentElement.scrollWidth")
            assert w <= 361, w
        await step("phone 360 px: the page fits, no sideways scroll", phone())
        await step("no page errors", asyncio.sleep(0) if not errors else asyncio.sleep(0, result=(_ for _ in ()).throw(AssertionError(errors[:2]))))
        await b.close()
    print(f"{sum(results)}/{len(results)} passed")
    raise SystemExit(0 if all(results) else 1)

asyncio.run(run())
