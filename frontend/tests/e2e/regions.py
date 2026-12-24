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
                assert await root.get_by_text("Not surveyed").count() >= 10
                await expect(root.get_by_text("53 places", exact=True)).to_be_visible()  # Mahabalipuram (live)
                await expect(root.get_by_text("27 places", exact=True)).to_be_visible()  # Madurai (live)
                await expect(root.get_by_text("17 places", exact=True)).to_be_visible()  # Rameswaram (live)
                await expect(root.get_by_text("21 places", exact=True)).to_be_visible()  # Kanyakumari (live)
                await expect(root.get_by_text("31 places", exact=True)).to_be_visible()  # Ooty (live)
                await expect(root.get_by_text("24 places", exact=True)).to_be_visible()  # Kodaikanal (live)
                assert await root.get_by_text(re.compile("coming soon|· pack ", re.I)).count() == 0, "coming soon / map pack line still shown"
            await step("Explore lists 12 regions, Puducherry live with its counts", explore())

            async def pick():
                api.clear()
                await page.get_by_role("button", name="Explore Chennai").click()
                cs = page.get_by_test_id("region-coming-soon")
                await expect(cs).to_be_visible()
                await expect(cs.get_by_role("heading", name="Chennai: not surveyed yet")).to_be_visible()
                await expect(cs.get_by_text("Not known")).to_be_visible()
                await expect(page.get_by_role("heading", name="Discover Puducherry")).to_have_count(0)
            await step("Chennai on Discover: not surveyed yet, no Puducherry cards", pick())

            async def plan_price():
                for tab in ("plan", "price"):
                    await page.goto(A.url + f"/#{tab}"); await page.wait_for_timeout(700)
                    await expect(page.get_by_test_id("region-coming-soon")).to_be_visible()
            await step("Chennai on Plan and Price: not surveyed yet", plan_price())

            async def map_overlay():
                await page.goto(A.url + "/#access"); await page.wait_for_timeout(1200)
                ov = page.get_by_test_id("region-not-surveyed")
                await expect(ov).to_be_visible()
                await expect(ov).to_contain_text("0 places surveyed")
                await expect(page.get_by_text("Facilities (0)")).to_be_visible()
            await step("Chennai map: not surveyed, zero facilities", map_overlay())

            async def no_calls():
                bad = [u for u in api if any(s in u for s in DATA_PATHS)]
                assert not bad, bad[:3]
            await step("Chennai sends no data requests to the backend", no_calls())

            async def persists():
                await page.reload(); await page.wait_for_timeout(1200)
                await page.goto(A.url + "/#discover"); await page.wait_for_timeout(800)
                await expect(page.get_by_test_id("region-coming-soon")).to_be_visible()
            await step("choice survives a reload", persists())

            async def back():
                await page.get_by_role("button", name="Back to Puducherry").click()
                await expect(page.get_by_role("heading", name="Discover Puducherry")).to_be_visible()
                await page.goto(A.url + "/#access"); await page.wait_for_timeout(1000)
                assert await page.get_by_test_id("region-not-surveyed").count() == 0
            await step("Back to Puducherry restores the city", back())

            async def phone():
                await page.set_viewport_size({"width": 360, "height": 740})
                for tab in ("explore",):
                    await page.goto(A.url + f"/#{tab}"); await page.wait_for_timeout(800)
                    assert not await page.evaluate("document.documentElement.scrollWidth > innerWidth")
                await page.get_by_role("button", name="Explore Thanjavur").click()
                await expect(page.get_by_test_id("region-coming-soon")).to_be_visible()
                assert not await page.evaluate("document.documentElement.scrollWidth > innerWidth")
                await page.get_by_role("button", name="Back to Puducherry").click()
            await step("phone 360 px: no sideways scroll", phone())

        async def clean():
            assert not errors, errors[:2]
        await step("no page errors", clean())
        await b.close()


asyncio.run(run())
ok = sum(1 for _, r in results if r)
print(f"{ok}/{len(results)} passed")
sys.exit(0 if ok == len(results) else 1)
