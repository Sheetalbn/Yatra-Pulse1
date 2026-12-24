"""Mahabalipuram region (VITE_FEATURE_REGIONS on): its 53 spots from the team list, no Puducherry data.

    python3 tests/e2e/mahabalipuram.py --url http://127.0.0.1:4332 [--chrome PATH]
"""
import argparse, asyncio, json, re
from pathlib import Path
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser(); P.add_argument("--url", required=True); P.add_argument("--chrome", default=None); A = P.parse_args()
ROOT = Path(__file__).resolve().parents[2]
src = (ROOT / "src/data/mahabalipuramPlaces.js").read_text(encoding="utf-8")
MB = {p["name"] for p in json.loads(src[src.index("["):src.rindex("]") + 1])}
PDY = ["Promenade Beach", "French Colony", "Auroville", "Paradise Beach", "Aurobindo Ashram"]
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
        for label, vp in (("desktop", {"width": 1366, "height": 900}), ("phone", {"width": 390, "height": 844})):
            ctx = await b.new_context(viewport=vp)
            for pat in ["**/*cartocdn*/**", "**/*openstreetmap*/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/accounts.google.com/**"]:
                await ctx.route(pat, lambda r: r.abort())
            await ctx.add_init_script("localStorage.setItem('yp:region', JSON.stringify('mahabalipuram'))")
            page = await ctx.new_page(); errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            await page.goto(A.url + "/#discover")
            await page.get_by_role("button", name="Continue as guest").click()
            await page.wait_for_timeout(2500)

            async def deck():
                h = page.locator("article h2, article [class*='font-serif-display']").first
                await expect(h).to_be_visible(timeout=8000)
                name = (await h.inner_text()).strip().split("\n")[0]
                assert any(name.startswith(n) for n in MB), f"top card {name!r} is not a Mahabalipuram spot"
                body = await page.locator("body").inner_text()
                assert not any(x in body for x in PDY), "a Puducherry place is showing"
            await step(f"{label}: Discover deals Mahabalipuram spots only", deck())

            async def shore():
                assert "Shore Temple" in await page.locator("body").inner_text()
                await expect(page.get_by_test_id("entrance").first).to_contain_text(re.compile("Entrance ₹40|Free entrance|not known"))
            await step(f"{label}: first card shows its entrance line", shore())
            async def walk_map():
                await page.get_by_role("button", name="Yatra Access").first.click()
                await expect(page.get_by_test_id("walk-chip")).to_contain_text("24 stops")
                await expect(page.get_by_test_id("walk-note")).to_contain_text("starting at the Shore Temple")
                stops = await page.locator(".yp-marker").evaluate_all("els => els.filter(e => /^\\d+$/.test(e.textContent.trim()) && /243, 199, 95|#F3C75F/i.test(e.innerHTML)).length")
                assert stops == 24, f"{stops} numbered stops on the map"
                await page.get_by_test_id("walk-chip").click()
                await expect(page.get_by_test_id("walk-note")).to_have_count(0)
            await step(f"{label}: Yatra Access draws the golden heritage walk (24 stops), toggleable", walk_map())
            await step(f"{label}: no page errors", asyncio.sleep(0) if not errors else asyncio.sleep(0, result=(_ for _ in ()).throw(AssertionError(errors[:2]))))
            await ctx.close()
        await b.close()
    print(f"{sum(results)}/{len(results)} passed")
    raise SystemExit(0 if all(results) else 1)

asyncio.run(run())
