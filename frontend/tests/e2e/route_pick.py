"""Trip Plan, Your route: the place search of every stop can be used, including A (it used to sit under the
cards below it, so its results could not be clicked).

    python3 tests/e2e/route_pick.py --url URL [--chrome PATH]
"""
import argparse, asyncio, re
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser()
P.add_argument("--url", required=True)
P.add_argument("--chrome", default=None)
A = P.parse_args()
results = []


async def step(name, coro):
    try:
        await coro
        results.append((name, True)); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        results.append((name, False)); print("FAIL", name, "—", " | ".join(str(e).splitlines()[:3])[:300])


async def open_trip(b, width):
    ctx = await b.new_context(viewport={"width": width, "height": 860})
    for pat in ["**/nominatim*/**", "**/photon*/**", "**/api.open-meteo.com/**", "**/*wikimedia*/**", "**/api.geoapify.com/**"]:
        await ctx.route(pat, lambda r: r.abort())
    pg = await ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    await pg.goto(A.url + "/#discover")
    await pg.get_by_role("button", name="Continue as guest").first.click()
    await pg.wait_for_timeout(600)
    for name in ["Skip for now", "^Puducherry"]:
        bt = pg.get_by_role("button", name=re.compile(name)).first
        if await bt.count():
            await bt.click(); await pg.wait_for_timeout(400)
    await pg.get_by_role("button", name="Trip Plan").first.click()
    await expect(pg.get_by_role("article", name="Stop A")).to_be_visible(timeout=10000)
    return ctx, pg, errors


async def pick(pg, stop, query, want):
    card = pg.get_by_role("article", name=f"Stop {stop}")
    await card.scroll_into_view_if_needed()
    change = card.get_by_role("button", name=re.compile("Change"))
    if await change.count():
        await change.first.click()
    box = card.locator("input[role=combobox]")
    await box.fill(query)
    opt = card.get_by_role("option").filter(has_text=want).first
    await expect(opt).to_be_visible(timeout=6000)
    # a real click (no force): fails if anything covers the list
    await opt.get_by_role("button").click(timeout=4000)
    await expect(card).to_contain_text(want)
    await expect(card.locator("input[role=combobox]")).to_have_count(0)


async def run():
    async with async_playwright() as p:
        kw = {"args": ["--no-sandbox"]}
        if A.chrome:
            kw["executable_path"] = A.chrome
        b = await p.chromium.launch(**kw)
        for width in (1366, 390):
            ctx, pg, errors = await open_trip(b, width)

            async def pick_a():
                await pick(pg, "A", "gandhi", "Gandhi Statue")
            await step(f"{width}px: Start (A) search results can be clicked and A changes", pick_a())

            async def pick_b():
                await pick(pg, "B", "serenity", "Serenity Beach")
                await expect(pg.get_by_role("article", name="Stop A")).to_contain_text("Gandhi Statue")
            await step(f"{width}px: B can be picked after A, A stays", pick_b())

            async def solid():
                card = pg.get_by_role("article", name="Stop A")
                await card.get_by_role("button", name=re.compile("Change")).click()
                await card.locator("input[role=combobox]").fill("beach")
                lst = card.get_by_role("listbox")
                await expect(lst).to_be_visible()
                bg = await lst.evaluate("e => getComputedStyle(e).backgroundColor")
                assert not re.search(r"rgba\([^)]*,\s*0?\.\d+\)", bg), bg
                top = await lst.evaluate("e => { const r = e.getBoundingClientRect(); const el = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height - 4, 80)); return e.contains(el) }")
                assert top, "something covers the list"
                await pg.keyboard.press("Escape")
            await step(f"{width}px: the open list is solid and on top", solid())

            async def clean():
                assert not errors, errors[:2]
            await step(f"{width}px: no page errors", clean())
            await ctx.close()
        await b.close()
    ok = sum(1 for _, r in results if r)
    print(f"{ok}/{len(results)} passed")
    raise SystemExit(0 if ok == len(results) else 1)

asyncio.run(run())
