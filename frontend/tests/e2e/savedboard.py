"""Saved trip as a pin board (VITE_FEATURE_SAVED_BOARD), browser test.

    python3 tests/e2e/savedboard.py --url URL [--flag on|off] [--chrome PATH]

flag on : 7 saved places show as pinned cards with their names, kind-of-place cards and the trip card; the stops
          list matches; tapping a card opens it with Directions / Show on map / Remove; the timeline hides later
          stops; dragging a card moves it and the spot is kept after a reload; lock stops dragging; List shows the
          old list; Remove takes the place off; phone has no sideways scroll; no page errors.
flag off: the old list, no board.
"""
import argparse, asyncio, json, re
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser()
P.add_argument("--url", required=True)
P.add_argument("--flag", default="on", choices=["on", "off"])
P.add_argument("--chrome", default=None)
A = P.parse_args()
IDS = ["eden-beach", "manakula-vinayagar-temple", "cycle-white-town", "starbucks-white-town", "sea-boating", "auroville-matrimandir", "mangrove-forest-boating"]
results = []


async def step(name, coro):
    try:
        await coro
        results.append((name, True)); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        results.append((name, False)); print("FAIL", name, "—", " | ".join(str(e).splitlines()[:3])[:300])


async def open_saved(b, width=1366, height=900):
    ctx = await b.new_context(viewport={"width": width, "height": height})
    await ctx.add_init_script(f"if (!sessionStorage.getItem('seeded')) {{ localStorage.setItem('yp:saved', JSON.stringify({json.dumps(IDS)})); sessionStorage.setItem('seeded', '1') }}")
    for pat in ["**/*wikimedia*/**", "**/*wikipedia*/**", "**/api.open-meteo.com/**", "**/api.geoapify.com/**", "**/nominatim*/**"]:
        await ctx.route(pat, lambda r: r.abort())
    pg = await ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    await pg.goto(A.url + "/#discover")
    await pg.get_by_role("button", name="Continue as guest").first.click()
    await pg.wait_for_timeout(700)
    await pg.evaluate("location.hash = '#saved'")
    await pg.wait_for_timeout(1500)
    return ctx, pg, errors


async def run():
    async with async_playwright() as p:
        kw = {"args": ["--no-sandbox"]}
        if A.chrome:
            kw["executable_path"] = A.chrome
        b = await p.chromium.launch(**kw)
        ctx, pg, errors = await open_saved(b)
        if A.flag == "off":
            async def off():
                await expect(pg.get_by_role("heading", name="Saved trip")).to_be_visible(timeout=8000)
                assert await pg.get_by_test_id("saved-board").count() == 0
                assert await pg.get_by_test_id("saved-layout").count() == 0
            await step("flag off: the old list, no board", off())
        else:
            board = pg.get_by_test_id("saved-board")

            async def shows():
                await expect(board).to_be_visible(timeout=8000)
                await expect(pg.get_by_test_id("board-card")).to_have_count(7)
                await expect(pg.get_by_test_id("board-stop")).to_have_count(7)
                await expect(pg.get_by_test_id("board-stop").first).to_contain_text("Stop 1: Eden Beach")
                await expect(board.locator('[data-node="trip"]')).to_contain_text("7 stops")
                await expect(board.locator('[data-node^="cat:"]')).to_have_count(5)
                await expect(board.locator('[data-node="cat:beach"]')).to_contain_text("2 places")
                await expect(pg.get_by_test_id("board-tracker").locator("circle")).to_have_count(7)
                txt = await board.inner_text()
                assert not re.search("[·…—]", txt), "dots in board text"
            await step("7 saved places as pinned cards, kind-of-place cards, trip card, stops list, route tracker", shows())

            async def open_card():
                await pg.get_by_test_id("board-card").filter(has_text="Manakula").click()
                d = pg.get_by_test_id("board-detail")
                await expect(d).to_contain_text("Stop 2: Manakula")
                for name in ["Directions", "Show on map", "Remove"]:
                    await expect(d.get_by_role("button", name=name)).to_be_visible()
                await d.get_by_role("button", name="Close").click()
                await expect(d).to_have_count(0)
                await pg.get_by_test_id("board-stop").nth(3).click()
                await expect(pg.get_by_test_id("board-detail")).to_contain_text("Stop 4")
                await pg.get_by_test_id("board-detail").get_by_role("button", name="Close").click()
            await step("tap a card (or a stop in the list) to open it with Directions, Show on map, Remove", open_card())

            async def timeline():
                sl = pg.get_by_test_id("board-timeline")
                await sl.fill("3")
                await expect(pg.get_by_test_id("board-card")).to_have_count(3)
                await expect(pg.get_by_test_id("board-showing")).to_have_text("Showing stops 1 to 3")
                await sl.fill("7")
                await expect(pg.get_by_test_id("board-card")).to_have_count(7)
            await step("timeline shows only the first stops", timeline())

            async def dragging():
                await board.locator('[role=application]').scroll_into_view_if_needed()
                node = board.locator('[data-node="trip"]')
                before = await node.bounding_box()
                x, y = before["x"] + before["width"] / 2, before["y"] + 30
                await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.move(x + 80, y + 50, steps=6); await pg.mouse.up()
                after = await node.bounding_box()
                assert after["x"] - before["x"] > 40 and after["y"] - before["y"] > 25, (before, after)
                await pg.get_by_test_id("board-lock").click()
                b2 = await node.bounding_box()
                await pg.mouse.move(b2["x"] + 60, b2["y"] + 30); await pg.mouse.down(); await pg.mouse.move(b2["x"] + 160, b2["y"] + 30, steps=6); await pg.mouse.up()
                pos_locked = json.loads(await pg.evaluate("localStorage.getItem('yp:board-pos')") or "{}")
                await pg.get_by_test_id("board-lock").click()
                pos = json.loads(await pg.evaluate("localStorage.getItem('yp:board-pos')") or "{}")
                assert "trip" in pos and pos == pos_locked, (pos, pos_locked)  # locked: the drag panned the board, the card's spot didn't change
                await pg.reload(); await pg.wait_for_timeout(600)
                await pg.evaluate("location.hash = '#saved'"); await pg.wait_for_timeout(1200)
                pos2 = json.loads(await pg.evaluate("localStorage.getItem('yp:board-pos')") or "{}")
                assert pos2.get("trip") == pos["trip"]
            await step("drag a card to move it; lock stops it; the spot is kept after a reload", dragging())

            async def list_and_remove():
                await pg.get_by_test_id("saved-layout").get_by_role("radio", name="List").click()
                assert await pg.get_by_test_id("saved-board").count() == 0
                await expect(pg.get_by_role("button", name=re.compile("^Remove Eden Beach"))).to_be_visible()
                await pg.get_by_test_id("saved-layout").get_by_role("radio", name="Pin board").click()
                await pg.get_by_test_id("board-card").filter(has_text="Sea boat").click()
                await pg.get_by_test_id("board-detail").get_by_role("button", name="Remove").click()
                await expect(pg.get_by_test_id("board-card")).to_have_count(6)
            await step("List shows the old list; Remove takes a place off the board", list_and_remove())

            async def phone():
                c2, m, errs = await open_saved(b, 360, 780)
                await expect(m.get_by_test_id("saved-board")).to_be_visible(timeout=8000)
                sw = await m.evaluate("document.documentElement.scrollWidth")
                assert sw <= 361, sw
                assert not errs, errs[:2]
                await c2.close()
            await step("phone 360 px: board fits, no sideways scroll", phone())

            async def clean():
                assert not errors, errors[:2]
            await step("no page errors", clean())
        await ctx.close()
        await b.close()
    ok = sum(1 for _, r in results if r)
    print(f"{ok}/{len(results)} passed")
    raise SystemExit(0 if ok == len(results) else 1)

asyncio.run(run())
