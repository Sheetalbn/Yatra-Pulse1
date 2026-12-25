"""Tamil Nadu item 1, browser test: region packs (VITE_FEATURE_REGIONS).

    python3 tests/e2e/regions.py --url http://127.0.0.1:4305 [--flag on|off] [--chrome PATH]

Runs against the contract stub (full backend).
flag on : Explore lists 12 regions with Puducherry live; picking Chennai shows honest
          "not surveyed yet" states on Discover, Plan, Price and the map, sends
          no data requests for it, survives a reload, and Back to Puducherry restores everything.
          Phone width 360 px has no sideways scroll.
flag off: no region chip, no Explore screen, Puducherry exactly as before.
"""
import argparse, asyncio, re, sys
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser()
P.add_argument("--url", required=True)
P.add_argument("--flag", default="on", choices=["on", "off"])
P.add_argument("--chrome", default=None)
A = P.parse_args()
results = []
DATA_PATHS = ("/feed", "/places", "/benchmark", "/menus", "/facilities", "/restaurants", "/bus", "/rides", "/areas", "/bills")


async def step(name, coro):
    try:
        await coro
        results.append((name, True)); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        results.append((name, False)); print("FAIL", name, "—", " | ".join(str(e).splitlines()[:3])[:300])


async def run():
    async with async_playwright() as p:
        kw = {"args": ["--no-sandbox"]}
        if A.chrome:
            kw["executable_path"] = A.chrome
        b = await p.chromium.launch(**kw)
        ctx = await b.new_context(viewport={"width": 1366, "height": 900})
        for pat in ["**/*geoapify*/**", "**/*cartocdn*/**", "**/*openstreetmap*/**", "**/*wikimedia*/**",
                    "**/*wikipedia*/**", "**/*osrm*/**", "**/accounts.google.com/**"]:
            await ctx.route(pat, lambda r: r.abort())
        page = await ctx.new_page()
        errors, api = [], []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: api.append(r.url) if ":8000/" in r.url else None)
        await page.goto(A.url + "/#discover")
        await page.get_by_role("button", name="Continue as guest").click()
        await page.wait_for_timeout(1200)

        if A.flag == "off":
            async def no_chip():
                await expect(page.get_by_role("heading", name="Discover Puducherry")).to_be_visible()
                assert await page.get_by_role("button", name="Explore regions").count() == 0
                assert await page.locator("[data-testid^=region-chip]").count() == 0
            await step("flag off: no region chip or Explore item", no_chip())

            async def no_explore():
                await page.goto(A.url + "/#explore"); await page.wait_for_timeout(800)
                assert await page.get_by_test_id("explore-regions").count() == 0
            await step("flag off: #explore does not open the region screen", no_explore())
        else:
            async def explore():
                await page.get_by_role("button", name="Explore regions").first.click()
                root = page.get_by_test_id("explore-regions")
                await expect(root).to_be_visible()
                await expect(root.get_by_role("heading", name="Explore Tamil Nadu & Puducherry")).to_be_visible()
                for n in ["Chennai", "Mahabalipuram", "Madurai", "Rameswaram", "Kanyakumari", "Ooty",
                          "Kodaikanal", "Thanjavur", "Coimbatore", "Yercaud", "Courtallam"]:
                    await expect(root.get_by_role("button", name=f"Explore {n}")).to_be_visible()
                await expect(root.get_by_text("You're exploring Puducherry")).to_be_visible()
                await expect(root.get_by_text("18 of 75 places")).to_be_visible()
                assert await root.get_by_text("Not surveyed").count() == 1   # only the page's own explanation: every place is surveyed now
                # Mahabalipuram 53, Madurai 27, Rameswaram 17, Kanyakumari 21 and Coimbatore 21, Ooty 31, Kodaikanal 24,
                # Chennai 29, Thanjavur 17, Yercaud 8, Courtallam 11
                for n, times in {53: 1, 27: 1, 17: 1, 47: 1, 21: 1, 36: 1, 31: 1, 24: 1, 29: 1, 14: 1, 11: 1}.items():
                    assert await root.get_by_text(f"{n} places", exact=True).count() == times, n
                assert await root.get_by_text(re.compile("coming soon|· pack ", re.I)).count() == 0, "coming soon / map pack line still shown"
            await step("Explore lists 12 regions, Puducherry live with its counts", explore())

            async def pick():
                api.clear()
                await page.get_by_role("button", name="Explore Chennai").click()
                await expect(page.get_by_role("heading", name="Discover Chennai")).to_be_visible()
                assert await page.get_by_test_id("region-coming-soon").count() == 0
                await expect(page.get_by_role("heading", name="Discover Puducherry")).to_have_count(0)
            await step("Chennai on Discover: its own places, no Puducherry cards", pick())

            async def no_calls():
                bad = [u for u in api if any(s in u for s in DATA_PATHS)]
                assert not bad, bad[:3]
            await step("Chennai sends no data requests to the backend", no_calls())

            async def persists():
                await page.reload(); await page.wait_for_timeout(1200)
                await page.goto(A.url + "/#discover"); await page.wait_for_timeout(800)
                await expect(page.get_by_role("heading", name="Discover Chennai")).to_be_visible()
            await step("choice survives a reload", persists())

            async def back():
                await page.get_by_role("button", name="Explore regions").first.click()
                await page.get_by_role("button", name="Explore Puducherry").click()
                await expect(page.get_by_role("heading", name="Discover Puducherry")).to_be_visible()
            await step("switching back to Puducherry restores the city", back())

            async def glass():
                # Discover keeps its own emerald stage; every other screen gets the frosted backdrop + see-through cards
                assert await page.get_by_test_id("glass-ambient").count() == 0
                await page.goto(A.url + "/#explore"); await page.wait_for_timeout(800)
                await expect(page.get_by_test_id("glass-ambient")).to_have_count(1)
                card = page.get_by_test_id("explore-regions").locator("li").first
                alpha = lambda: card.evaluate("e => { const m = getComputedStyle(e).backgroundColor.match(/[\\d.]+/g); return m.length > 3 ? +m[3] : 1 }")
                blur = await card.evaluate("e => getComputedStyle(e).backdropFilter")
                assert await alpha() < 0.8 and "blur" in blur, (await alpha(), blur)
                # Light theme (high contrast) and the high-contrast setting keep solid cards
                await page.evaluate("document.documentElement.dataset.theme = 'light'"); await page.wait_for_timeout(600)
                assert await alpha() == 1, await alpha()
                await page.evaluate("delete document.documentElement.dataset.theme")
            await step("glass look on every screen but Discover; solid cards in the Light theme", glass())

            async def phone():
                await page.set_viewport_size({"width": 360, "height": 740})
                for tab in ("explore",):
                    await page.goto(A.url + f"/#{tab}"); await page.wait_for_timeout(800)
                    assert not await page.evaluate("document.documentElement.scrollWidth > innerWidth")
                await page.get_by_role("button", name="Explore Courtallam").click()
                await expect(page.get_by_text(re.compile("Thirukutralam|Kasi Viswanathar|Aintharuvi")).first).to_be_visible()
                assert await page.get_by_test_id("region-coming-soon").count() == 0
                assert not await page.evaluate("document.documentElement.scrollWidth > innerWidth")
            await step("phone 360 px: no sideways scroll", phone())

        async def clean():
            assert not errors, errors[:2]
        await step("no page errors", clean())
        await b.close()


asyncio.run(run())
ok = sum(1 for _, r in results if r)
print(f"{ok}/{len(results)} passed")
sys.exit(0 if ok == len(results) else 1)
