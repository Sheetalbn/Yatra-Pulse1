"""Eat guide, browser test (VITE_FEATURE_EAT_GUIDE, with VITE_FEATURE_REGIONS on for the Chennai check).

    python3 tests/e2e/eat.py --url http://127.0.0.1:4306 [--flag on|off] [--chrome PATH]

flag on : Eat tab; spinning table shows a real menu dish with its price and turns; "Set your own table" adds up
          the right total; the menu book turns to a chapter; the one-dish reel gives a typical price only with
          3+ menus; mood cards open a list; Chennai (no menus loaded) shows an honest empty state, no Puducherry
          restaurants; phone width 360 px has no sideways scroll; no page errors.
flag off: no Eat tab and #eat does not open it.
"""
import argparse, asyncio, re, sys
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser()
P.add_argument("--url", required=True)
P.add_argument("--flag", default="on", choices=["on", "off"])
P.add_argument("--chrome", default=None)
A = P.parse_args()
results = []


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
        for pat in ["**/*cartocdn*/**", "**/*openstreetmap*/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/accounts.google.com/**"]:
            await ctx.route(pat, lambda r: r.abort())
        page = await ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto(A.url + "/#discover")
        await page.get_by_role("button", name="Continue as guest").click()
        await page.wait_for_timeout(1000)

        if A.flag == "off":
            async def off():
                assert await page.get_by_role("button", name="Eat", exact=True).count() == 0
                await page.goto(A.url + "/#eat"); await page.wait_for_timeout(800)
                assert await page.get_by_test_id("eat-guide").count() == 0
            await step("flag off: no Eat tab, #eat does not open it", off())
        else:
            async def open_tab():
                await page.get_by_role("button", name="Eat", exact=True).first.click()
                await expect(page.get_by_test_id("eat-guide")).to_be_visible()
                await expect(page.get_by_test_id("eat-hero")).to_contain_text("31 kitchens with menus")
            await step("Eat tab opens the guide (31 Puducherry restaurants with menus)", open_tab())

            async def hero():
                h = page.get_by_test_id("eat-hero")
                first = await page.get_by_test_id("eat-hero-dish").inner_text()
                await expect(h).to_contain_text("₹160")
                await expect(h).to_contain_text("Bistro Restaurant")
                await h.get_by_role("button", name="Next dish").click()
                await expect(page.get_by_test_id("eat-hero-dish")).not_to_have_text(first)
                await expect(h).to_contain_text("02 / 08")
            await step("spinning table: real dish and price, turns to the next", hero())

            async def photos():
                imgs = page.get_by_test_id("eat-table").locator("img")
                await expect(imgs.first).to_be_visible()
                srcs = await imgs.evaluate_all("els => els.map(e => e.getAttribute('src'))")
                assert srcs and all("/assets/" in x or x.startswith("data:") for x in srcs), srcs[:3]
                assert await page.get_by_test_id("eat-photo-credits").locator("li").count() >= 60
            await step("menu dishes show bundled photos, all credited", photos())

            async def table():
                t = page.get_by_test_id("eat-table")
                await t.get_by_role("button", name="Add Gobi 65 to my table").click()
                await t.get_by_role("button", name="Add Gobi 65 to my table").click()
                await t.get_by_role("button", name="Add Guntur Prawns to my table").click()
                await expect(page.get_by_test_id("eat-total")).to_have_text("₹670")
                await t.get_by_role("button", name="Remove one Gobi 65").click()
                await expect(page.get_by_test_id("eat-total")).to_have_text("₹510")
            await step("set your own table: live total 2×160+350, then −160", table())

            async def place_order():
                await page.get_by_test_id("place-order").click()
                sh = page.get_by_test_id("order-sheet")
                await expect(sh.get_by_role("heading", name="How do you want it?")).to_be_visible()
                for m in ("Delivery", "Takeaway", "Dine-in"):
                    await expect(sh.get_by_role("button", name=re.compile("^" + m))).to_be_visible()
                await sh.get_by_role("button", name=re.compile("^Delivery")).click()
                await expect(sh.get_by_role("heading", name="Where do you want to order?")).to_be_visible()
                await sh.get_by_role("button", name=re.compile("^magicpin")).click()
                await expect(sh.get_by_role("heading", name="Order on magicpin")).to_be_visible()
                lines = sh.get_by_test_id("order-lines")
                await expect(lines).to_contain_text("1 × Gobi 65")
                await expect(lines).to_contain_text("1 × Guntur Prawns")
                await expect(sh).to_contain_text("₹510")
                go = sh.get_by_test_id("order-continue")
                await expect(go).to_have_text(re.compile("Continue to magicpin to pay"))
                href = await go.get_attribute("href")
                assert href.startswith("https://magicpin.in/") and "/store/" in href, href
                assert await go.get_attribute("target") == "_blank"
                await sh.get_by_role("button", name="Back").click()
                await expect(sh.get_by_role("heading", name="Where do you want to order?")).to_be_visible()
                await sh.get_by_role("button", name="Back").click()
                await sh.get_by_role("button", name=re.compile("^Dine-in")).click()
                await expect(sh.get_by_role("heading", name="Where do you want to order?")).to_be_visible()
                await page.keyboard.press("Escape")
                await expect(page.get_by_test_id("order-sheet")).to_have_count(0)
                await expect(page.get_by_test_id("eat-total")).to_have_text("₹510")  # the table is unchanged
            await step("place order: mode → app → same dishes → continue to the app's own page to pay", place_order())

            async def all_apps():
                await page.get_by_test_id("hero-order").click()
                sh = page.get_by_test_id("order-sheet")
                await sh.get_by_role("button", name=re.compile("^Delivery")).click()
                await expect(sh.get_by_test_id("order-delivery-status")).to_contain_text(re.compile("Delivery from .+: (Offered|Not offered|Not known)"))
                await expect(sh.get_by_test_id("order-listed")).to_contain_text("magicpin")
                area = sh.get_by_test_id("order-in-area")
                for n in ("Swiggy", "Zomato", "EatSure", "Flyer Eats"):
                    await expect(area.locator(f"[data-app]", has_text=n).first).to_contain_text("Not known if")
                more = sh.get_by_test_id("order-more-apps")
                await more.locator("summary").click()
                await expect(more.locator("[data-app=ratoo]")).to_contain_text("Only serves Thiruppuvanam")
                await expect(more.locator("[data-app=getngo]")).to_contain_text("Only serves Coimbatore")
                await expect(more.locator("[data-app=pickap]")).to_contain_text("No link")
                await expect(more.locator("[data-app=cookr]")).to_contain_text("Serves Puducherry: Not known")
                shown = await sh.locator("[data-app]").count() + await sh.get_by_test_id("order-listed").locator("li").count()
                assert shown == 19, shown   # 18 apps asked for + magicpin; magicpin also appears as the restaurant's page
                for a in await sh.locator("[data-app] a").all():
                    assert (await a.get_attribute("href")).startswith("https://") and await a.get_attribute("target") == "_blank"
                await sh.get_by_role("button", name=re.compile("^magicpin")).click()
                await expect(sh.get_by_test_id("order-lines")).to_contain_text("1 × ")
                await page.keyboard.press("Escape")
                await page.get_by_test_id("eat-book").get_by_test_id("book-order").click()
                await sh.get_by_role("button", name=re.compile("^Delivery")).click()
                await sh.get_by_role("button", name=re.compile("^magicpin")).click()
                await expect(sh).to_contain_text("Choose your dishes on")
                assert await sh.get_by_test_id("order-lines").count() == 0
                await page.keyboard.press("Escape")
                await page.get_by_test_id("reel-order").first.click()
                await expect(page.get_by_test_id("order-sheet")).to_be_visible()
                await page.keyboard.press("Escape")
            await step("Order on a dish, the book and the reel: every app listed with what we know, never guessed", all_apps())

            async def diet():
                sw = page.get_by_test_id("eat-diet")
                await expect(sw.locator("[data-diet=all]")).to_contain_text("All 31")
                await expect(sw.locator("[data-diet=veg]")).to_contain_text("Veg 11")
                await expect(sw.locator("[data-diet=nonveg]")).to_contain_text("Non-veg 20")
                book = page.get_by_test_id("eat-book").get_by_role("combobox")
                await sw.locator("[data-diet=veg]").click()
                opts = await book.locator("option").all_inner_texts()
                assert len(opts) == 11 and "Atherai Veg Restaurant" in opts and "Bistro Restaurant" not in opts, opts
                await expect(page.get_by_test_id("eat-table")).not_to_contain_text("Bistro Restaurant")
                await sw.locator("[data-diet=nonveg]").click()
                opts = await book.locator("option").all_inner_texts()
                assert len(opts) == 20 and "Bistro Restaurant" in opts and "Atherai Veg Restaurant" not in opts, opts
                await page.reload(); await page.wait_for_timeout(1500)
                await expect(page.get_by_test_id("eat-diet").locator("[data-diet=nonveg]")).to_have_attribute("aria-checked", "true")
                await page.get_by_test_id("eat-diet").locator("[data-diet=all]").click()
                assert await page.get_by_test_id("eat-book").get_by_role("combobox").locator("option").count() == 31
            await step("Veg / Non-veg: veg shows only all-veg menus (11), non-veg only menus with non-veg dishes (20); kept on reload", diet())

            async def famous():
                f = page.get_by_test_id("eat-famous")
                await expect(f).to_contain_text("Famous foods of Puducherry")
                cards = f.get_by_test_id("eat-famous-card")
                assert await cards.count() == 5, await cards.count()
                txt = await f.inner_text()
                assert "·" not in txt and "…" not in txt and "—" not in txt, txt
                assert await f.get_by_role("link", name=re.compile("^Source: ")).count() == 5
                for t in await f.get_by_test_id("eat-famous-menus").all_inner_texts():
                    assert re.match(r"^(Not on the menus we have|On \d+ menus? here(, from ₹[\d,]+)?)$", t), t
                sw = page.get_by_test_id("eat-diet")
                await sw.locator("[data-diet=nonveg]").click()
                assert await cards.count() == 2
                await expect(cards.first).to_contain_text("Creole fish curry")
                await expect(f.get_by_test_id("eat-famous-card").filter(has_text="Fresh seafood")).to_contain_text(re.compile(r"On \d+ menus here, from ₹"))
                await f.get_by_test_id("famous-order").first.click()
                await expect(page.get_by_test_id("order-sheet")).to_be_visible()
                await page.keyboard.press("Escape")
                await sw.locator("[data-diet=veg]").click()
                assert await cards.count() == 3
                await expect(f).not_to_contain_text("Creole")
                await sw.locator("[data-diet=all]").click()
                assert await cards.count() == 5
            await step("Famous foods: 5 Puducherry dishes, each with a source and real menu match; follows Veg / Non-veg", famous())

            async def book():
                bk = page.get_by_test_id("eat-book")
                await bk.get_by_role("combobox").select_option(label="#Dilliwaala6")
                await bk.get_by_role("tab", name="Mains & curries").click()
                await expect(bk).to_contain_text("Dal Tadka")
                await expect(bk).to_contain_text("₹275")
            await step("menu book turns to a chapter with real dishes and prices", book())

            async def reel():
                r = page.get_by_test_id("eat-reel")
                await expect(page.get_by_test_id("eat-reel-summary")).to_have_text(re.compile(r"^7 menus list it\. Typical price ₹129\.$"))
                await r.get_by_role("textbox").fill("waffle")
                await expect(page.get_by_test_id("eat-reel-summary")).to_contain_text("so no typical price")
                await r.get_by_role("textbox").fill("zzzz")
                await expect(page.get_by_test_id("eat-reel-summary")).to_contain_text("No Puducherry menu here lists")
            await step("one-dish reel: typical price only with 3+ menus", reel())

            async def mood():
                m = page.get_by_test_id("eat-moods")
                await m.get_by_role("button", name=re.compile("Seafood plates")).first.click()
                await expect(page.get_by_test_id("eat-mood-panel")).to_contain_text("restaurants")
            await step("mood card opens its restaurants", mood())

            async def chennai():
                await page.goto(A.url + "/#explore"); await page.wait_for_timeout(600)
                await page.get_by_role("button", name="Explore Chennai").click()
                await page.goto(A.url + "/#eat"); await page.wait_for_timeout(1500)
                await expect(page.get_by_test_id("eat-guide")).to_be_visible()
                await expect(page.get_by_test_id("eat-saved-copy")).to_contain_text("Saved copy of Chennai menus from IndiaRestros")
                await expect(page.get_by_test_id("eat-credit").first).to_contain_text("IndiaRestros")
                assert await page.get_by_text("Bistro Restaurant").count() == 0
                await expect(page.get_by_test_id("eat-famous")).to_contain_text("Chicken 65")
            await step("Chennai: live source unreachable → its dated IndiaRestros copy, said so, no Puducherry data", chennai())

            async def yercaud():
                await page.goto(A.url + "/#explore"); await page.wait_for_timeout(600)
                await page.get_by_role("button", name="Explore Yercaud").click()
                await page.goto(A.url + "/#eat"); await page.wait_for_timeout(1000)
                await expect(page.get_by_test_id("eat-empty")).to_be_visible()
                await expect(page.get_by_test_id("eat-empty")).to_contain_text("Not known")
                await expect(page.get_by_test_id("eat-famous")).to_contain_text("Yercaud coffee")
                await expect(page.get_by_test_id("eat-famous-menus").first).to_have_text("On menus here: Not known")
                assert await page.get_by_text("Bistro Restaurant").count() == 0
                await page.get_by_role("button", name="See Puducherry menus").click()
                await expect(page.get_by_test_id("eat-guide")).to_be_visible()
            await step("Yercaud without menus anywhere: honest empty state, no Puducherry data", yercaud())

            async def ooty():
                await page.goto(A.url + "/#explore"); await page.wait_for_timeout(600)
                await page.get_by_role("button", name="Explore Ooty").click()
                await page.goto(A.url + "/#eat"); await page.wait_for_timeout(1000)
                await expect(page.get_by_test_id("eat-spots")).to_be_visible()
                await expect(page.get_by_test_id("eat-spot")).to_have_count(19)
                await expect(page.get_by_test_id("eat-famous")).to_contain_text("Ooty varkey")
                await page.get_by_role("radio", name="Budget").click()
                await expect(page.get_by_test_id("eat-spot")).to_have_count(4)
                await expect(page.get_by_test_id("eat-saved-copy")).to_contain_text("Ooty menus")
                assert await page.get_by_text("Bistro Restaurant").count() == 0
                assert await page.get_by_text("I'm travelling with").count() == 0
                await page.goto(A.url + "/#explore"); await page.wait_for_timeout(500)
                await page.get_by_role("button", name="Explore Puducherry").click()
                await page.goto(A.url + "/#eat"); await page.wait_for_timeout(800)
            await step("Ooty: saved menus + 19 food spots (4 budget), no Puducherry menus, no travelling-with bar", ooty())

            async def phone():
                await page.set_viewport_size({"width": 360, "height": 740})
                await page.wait_for_timeout(500)
                assert not await page.evaluate("document.documentElement.scrollWidth > innerWidth")
                await expect(page.get_by_role("navigation", name="Main").last.get_by_role("button", name="Eat")).to_be_visible()
            await step("phone 360 px: no sideways scroll, Eat in the tab bar", phone())

        async def clean():
            assert not errors, errors[:2]
        await step("no page errors", clean())
        await b.close()


asyncio.run(run())
ok = sum(1 for _, r in results if r)
print(f"{ok}/{len(results)} passed")
sys.exit(0 if ok == len(results) else 1)
