"""Swiggy ordering in Eat (VITE_FEATURE_SWIGGY), demo mode only: no real Swiggy calls, no real orders.

    python3 tests/e2e/swiggy.py --url http://127.0.0.1:4309 [--chrome PATH]
Works against the offline build (demo runs in the browser) and against the real backend with SWIGGY_MODE=mock.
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
        for pat in ["**/*cartocdn*/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/accounts.google.com/**", "**/mcp.swiggy.com/**"]:
            await ctx.route(pat, lambda r: r.abort())
        page = await ctx.new_page(); errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto(A.url + "/#eat")
        await page.get_by_role("button", name="Continue as guest").click()
        await page.wait_for_timeout(800)
        await page.get_by_role("button", name="Eat", exact=True).first.click()
        sw = page.get_by_test_id("swiggy-order")

        async def shown():
            await expect(sw).to_be_visible(timeout=10000)
            await expect(sw.get_by_test_id("swiggy-demo-badge")).to_contain_text("Demo mode: not real orders")
        await step("panel in Eat, clearly labelled demo", shown())

        async def search():
            await sw.get_by_role("searchbox").fill("Find chicken biryani under ₹250") if await sw.get_by_role("searchbox").count() else await sw.locator("#swiggy-q").fill("Find chicken biryani under ₹250")
            await sw.get_by_role("button", name="Search").click()
            res = sw.get_by_test_id("swiggy-results")
            await expect(res).to_contain_text("chicken biryani up to ₹250")
            rows = res.get_by_test_id("swiggy-result")
            await expect(rows.first).to_be_visible()
            prices = [int(x) for x in re.findall(r"₹(\d+)\n", "\n".join(await rows.locator("p.font-bold").all_inner_texts()) + "\n")]
            assert prices and all(x <= 250 for x in prices), prices
            assert all("(demo)" in t for t in await rows.locator("p.text-xs").all_inner_texts())
        await step("plain-words search: only dishes within ₹250, all from the (demo) source", search())

        async def cart():
            rows = sw.get_by_test_id("swiggy-results").get_by_test_id("swiggy-result")
            await rows.first.get_by_role("button", name=re.compile("^Add ")).click()
            c = sw.get_by_test_id("swiggy-cart")
            await expect(c.get_by_test_id("swiggy-to-pay")).to_have_text(re.compile(r"₹\d+"))
            await rows.first.get_by_role("button", name=re.compile("^One more ")).click()
            await expect(c).to_contain_text("2 × ")
            bill = await c.get_by_test_id("swiggy-bill").inner_text()
            assert "Delivery" in bill and "Taxes" in bill and "To pay" in bill
        await step("cart shows Swiggy's bill: items, delivery, taxes, to pay", cart())

        async def replace():
            rows = sw.get_by_test_id("swiggy-results").get_by_test_id("swiggy-result")
            n = await rows.count()
            first_r = await rows.nth(0).locator("p.text-xs").inner_text()
            other = None
            for i in range(n):
                if (await rows.nth(i).locator("p.text-xs").inner_text()).split("\n")[0] != first_r.split("\n")[0]:
                    other = i; break
            assert other is not None, "need dishes from two restaurants"
            await rows.nth(other).get_by_role("button", name=re.compile("^Add ")).click()
            dlg = page.get_by_role("alertdialog")
            await expect(dlg).to_contain_text("A cart holds one restaurant")
            await dlg.get_by_role("button", name="Keep my cart").click()
            await expect(sw.get_by_test_id("swiggy-cart")).to_contain_text("2 × ")
        await step("adding from another restaurant asks before clearing the cart", replace())

        async def confirm_and_place():
            c = sw.get_by_test_id("swiggy-cart")
            total = await c.get_by_test_id("swiggy-to-pay").inner_text()
            await c.get_by_test_id("swiggy-review").click()
            box = c.get_by_test_id("swiggy-confirm")
            await expect(box).to_contain_text("Your order will be delivered to:")
            await expect(box.get_by_test_id("swiggy-place")).to_be_disabled()
            await box.get_by_test_id("swiggy-agree").check()
            await box.get_by_test_id("swiggy-place").dblclick()
            card = sw.get_by_test_id("swiggy-orders").get_by_test_id("swiggy-order-card")
            await expect(card).to_have_count(1)
            await expect(card).to_contain_text("Demo order: not real")
            await expect(card).to_contain_text(re.compile(r"Order MOCK-\d+"))
            await expect(card).to_contain_text(total)
            await expect(card).to_have_attribute("data-status", re.compile("CONFIRMED|PREPARING"))
            await expect(c).to_contain_text("Add a dish to start.")
        await step("explicit yes required; one order only (double click); stored with its total; labelled demo", confirm_and_place())

        async def from_sheet():
            t = page.get_by_test_id("eat-table")
            await t.get_by_role("button", name="Add Gobi 65 to my table").click()
            await page.get_by_test_id("place-order").click()
            await page.get_by_test_id("order-sheet").get_by_role("button", name=re.compile("^Delivery")).click()
            await page.get_by_test_id("order-in-app").click()
            await expect(sw.locator("#swiggy-q")).to_have_value(re.compile("^Gobi 65 "))
            await expect(sw.get_by_test_id("swiggy-results")).to_be_visible(timeout=8000)
        await step("Order → 'Order here with Swiggy' searches Swiggy right away", from_sheet())

        async def phone():
            await page.set_viewport_size({"width": 360, "height": 800}); await page.wait_for_timeout(300)
            sw_ = await page.evaluate("document.documentElement.scrollWidth")
            assert sw_ <= 361, sw_
        await step("phone 360 px: no sideways scroll", phone())
        await step("no page errors", asyncio.sleep(0) if not errors else asyncio.sleep(0, result=(_ for _ in ()).throw(AssertionError(errors[:2]))))
        await b.close()
    print(f"{sum(results)}/{len(results)} passed")
    raise SystemExit(0 if all(results) else 1)

asyncio.run(run())
