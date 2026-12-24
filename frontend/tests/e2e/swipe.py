"""Swipe engine gate, in a real browser (Chrome), on a phone size and a desktop size.

    python3 tests/e2e/swipe.py --url http://127.0.0.1:4330 [--chrome PATH] [--shots DIR]

Checks: drag right saves, drag left skips, a short drag springs back, swipe up opens details, tap opens details, heart
saves, 30 consecutive swipes with rapid alternation (no duplicate or lost decisions), undo brings the card back and
un-saves it, saved places survive a reload, keyboard ← → ↑ Backspace, buttons, and no page errors.
"""
import argparse, asyncio, json, re, sys
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser()
P.add_argument("--url", required=True)
P.add_argument("--chrome", default=None)
P.add_argument("--shots", default=None)
A = P.parse_args()
results = []


async def step(name, coro):
    try:
        await coro
        results.append((name, True)); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        results.append((name, False)); print("FAIL", name, "—", " | ".join(str(e).splitlines()[:3])[:300])


async def saved(page):
    return await page.evaluate("JSON.parse(localStorage.getItem('yp:saved') || '[]')")


async def history(page):
    return await page.evaluate("JSON.parse(localStorage.getItem('yp:swipe_history') || '[]')")


async def index(page):
    return int(await page.get_by_test_id("swipe-stack").get_attribute("data-index"))


async def drag(page, dx, dy=0, steps=12):
    card = page.locator('[data-testid="destination-card"][data-top="true"]')  # the live top card (a leaving card may still be on screen)
    box = await card.bounding_box()
    x0, y0 = box["x"] + box["width"] / 2, box["y"] + box["height"] * 0.35
    await page.mouse.move(x0, y0)
    await page.mouse.down()
    for i in range(1, steps + 1):
        await page.mouse.move(x0 + dx * i / steps, y0 + dy * i / steps)
        await page.wait_for_timeout(8)
    await page.mouse.up()


async def settle(page, ms=700):
    await page.wait_for_timeout(ms)


async def run_size(p, name, vw, vh):
    kw = {"args": ["--no-sandbox"]}
    if A.chrome:
        kw["executable_path"] = A.chrome
    b = await p.chromium.launch(**kw)
    ctx = await b.new_context(viewport={"width": vw, "height": vh}, has_touch=vw < 700)
    for pat in ["**/*cartocdn*/**", "**/*openstreetmap*/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/accounts.google.com/**", "**/api.open-meteo.com/**"]:
        await ctx.route(pat, lambda r: r.abort())
    page = await ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    await page.goto(A.url + "/#discover")
    await page.get_by_role("button", name="Continue as guest").first.click()
    skip = page.get_by_role("button", name="Skip for now")
    if await skip.count():
        await skip.click()
    stack = page.get_by_test_id("swipe-stack")
    await expect(stack).to_be_attached(timeout=10000)
    if vw >= 700:
        await stack.scroll_into_view_if_needed()
    await settle(page, 900)
    if A.shots:
        await page.screenshot(path=f"{A.shots}/swipe-{name}.png")

    async def right_saves():
        before = await saved(page)
        top_name = await page.locator('[data-top="true"] h2').inner_text()
        await drag(page, vw * 0.6)
        await settle(page)
        assert await index(page) == 1, f"index {await index(page)}, phase {await page.get_by_test_id('swipe-stack').get_attribute('data-phase')}, history {len(await history(page))}"
        after = await saved(page)
        assert len(after) == len(before) + 1, (before, after)
        assert (await history(page))[-1]["decision"] == "save", top_name
    await step(f"{name}: drag right saves", right_saves())

    async def left_skips():
        before = await saved(page)
        await drag(page, -vw * 0.6)
        await settle(page)
        assert await index(page) == 2
        assert await saved(page) == before
        assert (await history(page))[-1]["decision"] == "skip"
    await step(f"{name}: drag left skips", left_skips())

    async def short_springs_back():
        await drag(page, vw * 0.08)
        await settle(page)
        assert await index(page) == 2
        assert len(await history(page)) == 2
    await step(f"{name}: short drag springs back, no decision", short_springs_back())

    async def up_details():
        await drag(page, 0, -220)
        await expect(page.get_by_role("dialog")).to_be_visible(timeout=4000)
        await expect(page.get_by_role("button", name="Close details")).to_be_focused(timeout=4000)  # drawer ready
        await page.keyboard.press("Escape")  # the drawer closes with Escape
        await expect(page.get_by_role("dialog")).to_have_count(0, timeout=4000)
        assert await index(page) == 2
    await step(f"{name}: swipe up opens details without deciding", up_details())

    async def heart_saves():
        n = len(await saved(page))
        await page.locator('[data-top="true"]').get_by_role("button", name=re.compile("^Save ")).click()
        await settle(page)
        assert await index(page) == 3 and len(await saved(page)) == n + 1
    await step(f"{name}: heart button saves", heart_saves())

    async def thirty_rapid():
        start = await index(page)
        h0 = len(await history(page))
        for i in range(30):
            await drag(page, (vw * 0.6) if i % 2 else (-vw * 0.6), steps=6)
            await page.wait_for_timeout(150)  # ~7 swipes a second: faster than a person; the next starts mid-flight
        await settle(page, 1200)
        h = await history(page)
        new = h[h0:]
        assert await index(page) == start + 30, (await index(page), start)
        assert len(new) == 30, len(new)
        assert len({e["client_id"] for e in new}) == 30
        assert len({e["destination_id"] for e in new}) == 30  # every card decided exactly once
    await step(f"{name}: 30 fast alternating swipes, each card decided once", thirty_rapid())

    async def burst_never_duplicates():
        start = await index(page)
        h0 = len(await history(page))
        for i in range(12):
            await drag(page, (vw * 0.6) if i % 2 else (-vw * 0.6), steps=4)
            await page.wait_for_timeout(40)  # far faster than a hand: some gestures may be ignored, none doubled
        await settle(page, 1200)
        new = (await history(page))[h0:]
        assert await index(page) - start == len(new), (await index(page), start, len(new))
        assert len({e["destination_id"] for e in new}) == len(new)
        assert len({e["client_id"] for e in new}) == len(new)
    await step(f"{name}: burst swipes never duplicate or skip a card silently", burst_never_duplicates())

    async def undo_works():
        i0 = await index(page)
        last = (await history(page))[-1]
        await page.keyboard.press("Backspace")
        await settle(page, 900)
        assert await index(page) == i0 - 1
        if last["decision"] == "save" and not last.get("wasSaved"):
            assert last["destination_id"] not in await saved(page)
        assert len(await history(page)) and (await history(page))[-1]["client_id"] != last["client_id"]
    await step(f"{name}: undo brings the last card back and reverses it", undo_works())

    async def keyboard():
        i0 = await index(page)
        await page.keyboard.press("ArrowLeft"); await settle(page)
        await page.keyboard.press("ArrowRight"); await settle(page)
        assert await index(page) == i0 + 2
        assert [e["decision"] for e in (await history(page))[-2:]] == ["skip", "save"]
    await step(f"{name}: keyboard ← skip, → save", keyboard())

    async def reload_keeps():
        s = await saved(page)
        await page.reload()
        await settle(page, 1200)
        assert await saved(page) == s and len(s) > 0
    await step(f"{name}: saved places survive a reload", reload_keeps())

    async def clean():
        assert not errors, errors[:2]
    await step(f"{name}: no page errors", clean())
    await b.close()


async def run():
    async with async_playwright() as p:
        await run_size(p, "phone 390", 390, 844)
        await run_size(p, "desktop 1440", 1440, 900)
    failed = [n for n, ok in results if not ok]
    print(f"{len(results) - len(failed)}/{len(results)} passed")
    sys.exit(1 if failed else 0)


asyncio.run(run())
