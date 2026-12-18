"""
End-to-end smoke test for the Yatra Pulse frontend (all four abstract features).

    pip install playwright && playwright install chromium     # once
    npm run build && npx vite preview --port 4173 &            # app
    python tests/e2e/smoke.py --url http://localhost:4173 --expect live|sample|mixed|offline|error

--expect is what the Data source pill should say for this run:
  offline  VITE_API_MODE=mock
  live     backend (or tests/contract-stub) fully up
  mixed    some endpoints missing on the backend
  sample   auto mode with no backend at all
  error    VITE_API_MODE=live with no backend (error screens must show, app must not crash)
Exit code 0 = all checks passed.
"""
import argparse, asyncio, json, re, sys
from pathlib import Path
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser()
P.add_argument("--url", default="http://localhost:4173")
P.add_argument("--expect", default="offline", choices=["live", "sample", "mixed", "offline", "error"])
P.add_argument("--chrome", default=None, help="path to a Chrome/Chromium binary (optional)")
P.add_argument("--shots", default=None, help="folder for screenshots (optional)")
ARGS = P.parse_args()

results = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f"  — {detail}" if detail and not ok else ""))


async def step(name, coro):
    try:
        await coro
        check(name, True)
    except Exception as e:  # noqa: BLE001
        check(name, False, " | ".join(str(e).splitlines()[:4])[:400])


async def shot(page, name):
    if ARGS.shots:
        await page.screenshot(path=f"{ARGS.shots}/{ARGS.expect}-{name}.png")


async def goto_tab(page, name):
    await page.get_by_role("button", name=re.compile("^" + re.escape(name) + r"\s*\d*$")).locator("visible=true").first.click()
    await page.wait_for_timeout(700)


REAL = None

async def run():
    async with async_playwright() as p:
        launch = {"args": ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]}
        if ARGS.chrome:
            launch["executable_path"] = ARGS.chrome
        browser = await p.chromium.launch(**launch)
        ctx = await browser.new_context(viewport={"width": 1366, "height": 900})
        # Keep the test independent of third-party map/route/model servers.
        for pat in ["**/*cloudfront*/**", "**/*geoapify*/**", "**/*cartocdn*/**", "**/*openstreetmap*/**", "**/*osrm*/**", "**/*openrouteservice*/**"]:
            await ctx.route(pat, lambda r: r.abort())
        # Place photos: answer Wikipedia / Commons with a fixed test photo.
        photo = (Path(__file__).parent / "fixtures" / "bill.jpg").read_bytes()
        async def wiki(route):
            u = route.request.url
            if "upload.wikimedia.org" in u:
                return await route.fulfill(content_type="image/jpeg", body=photo)
            if "en.wikipedia.org" in u:
                return await route.fulfill(content_type="application/json", body=json.dumps({"query": {"pages": [{"title": "Promenade Beach", "pageimage": "Test.jpg"}]}}))
            return await route.fulfill(content_type="application/json", body=json.dumps({"query": {"pages": [{"title": "File:Test.jpg", "index": 1, "imageinfo": [{
                "mime": "image/jpeg", "width": 1200, "height": 900, "thumburl": "https://upload.wikimedia.org/t/test.jpg", "url": "https://upload.wikimedia.org/t/test.jpg",
                "descriptionurl": "https://commons.wikimedia.org/wiki/File:Test.jpg", "extmetadata": {"Artist": {"value": "E2E Photographer"}, "LicenseShortName": {"value": "CC BY 4.0"}}}]}]}}))
        for pat in ["**/en.wikipedia.org/**", "**/commons.wikimedia.org/**", "**/upload.wikimedia.org/**"]:
            await ctx.route(pat, wiki)
        # Google / Facebook: stand-in SDKs (real ones need the team's client IDs and a real account)
        GSI = "window.google={accounts:{oauth2:{initTokenClient:function(c){return{requestAccessToken:function(){setTimeout(function(){c.callback({access_token:'fake-google-token'})},30)}}}}}};"
        FBJS = ("window.FB={init:function(){},login:function(cb){setTimeout(function(){cb({authResponse:{accessToken:'fake-fb-token'}})},30)},"
                "api:function(p,o,cb){cb({name:'Farah Facebook',email:'farah@example.com',picture:{data:{url:''}}})}};"
                "setTimeout(function(){window.fbAsyncInit&&window.fbAsyncInit()},0);")
        await ctx.route("**/accounts.google.com/gsi/client*", lambda r: r.fulfill(content_type="text/javascript", body=GSI))
        await ctx.route("**/connect.facebook.net/**", lambda r: r.fulfill(content_type="text/javascript", body=FBJS))
        await ctx.route("**/www.googleapis.com/oauth2/v3/userinfo*", lambda r: r.fulfill(content_type="application/json", body=json.dumps({"name": "Gita Google", "email": "gita@gmail.com", "picture": ""})))
        global REAL
        REAL = ARGS.expect in ("live", "mixed")
        page = await ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto(ARGS.url + "/#discover")
        await page.wait_for_timeout(1500)

        # ---------- 0. Sign-in page comes first ----------
        await step("sign-in page shown on first visit", expect(page.get_by_role("heading", name="Sign in")).to_be_visible(timeout=8000))
        await page.get_by_role("form", name="Sign in").get_by_role("button", name="Sign in").click()
        await step("empty sign-in asks for a valid email", expect(page.get_by_role("alert")).to_contain_text("valid email"))
        await page.get_by_role("button", name="Create account").click()
        await page.wait_for_timeout(700)
        await step("panel slides to Create account", expect(page.get_by_role("heading", name="Create account")).to_be_visible())
        await page.locator("#d-up-name").fill("Asha Test")
        await page.locator("#d-up-email").fill("asha@example.com")
        await page.locator("#d-up-password").fill("short")
        await page.get_by_role("form", name="Create account").get_by_role("button", name="Create account").click()
        await step("short password is refused", expect(page.get_by_role("alert")).to_contain_text("8 characters"))
        await page.locator("#d-up-password").fill("travel-pondy-2026")
        await page.get_by_role("form", name="Create account").get_by_role("button", name="Create account").click()
        if ARGS.expect == "error":
            await step("sign-up shows the server error", expect(page.get_by_role("alert")).to_be_visible(timeout=10000))
            await page.get_by_role("button", name="Continue as guest").click()
            await step("guest can continue into the app", expect(page.locator("aside").get_by_text("Guest")).to_be_visible(timeout=8000))
        else:
            await step("signed in: sidebar shows the account", expect(page.locator("aside").get_by_text("Asha Test")).to_be_visible(timeout=10000))
            if REAL:
                await step("server account shows its email", expect(page.locator("aside").get_by_text("asha@example.com")).to_be_visible())
            else:
                await step("sample account is labelled as such", expect(page.locator("aside").get_by_text(re.compile("Sample account"))).to_be_visible())
        await page.wait_for_timeout(1500)

        # ---------- data source pill: hidden unless the server has a problem ----------
        pill = page.locator("aside").get_by_role("button", name=re.compile("Server problem"))
        if ARGS.expect == "error":
            await step("server-problem pill shown", expect(pill).to_be_visible(timeout=8000))
        else:
            await step("no Demo/Sample labels in the sidebar", expect(page.locator("aside").get_by_text(re.compile("demo|sample data", re.I))).to_have_count(0))

        if ARGS.expect == "error":
            await step("discover shows an error with Try again", expect(page.get_by_text("Couldn't load places")).to_be_visible(timeout=10000))
            await step("retry button present", expect(page.get_by_role("button", name="Try again").first).to_be_visible())
            await goto_tab(page, "Fair Price")
            await step("fair price shows load error", expect(page.get_by_text("Couldn't load price ranges")).to_be_visible(timeout=10000))
            await goto_tab(page, "Yatra Access")
            await step("map shows load error", expect(page.get_by_text("Couldn't load the map data")).to_be_visible(timeout=10000))
            await goto_tab(page, "Trip Plan")
            await step("trip plan shows load error", expect(page.get_by_text(re.compile("load the trip planner"))).to_be_visible(timeout=10000))
            await goto_tab(page, "Saved")
            await step("saved (empty) still renders", expect(page.get_by_text("Nothing saved yet")).to_be_visible(timeout=5000))
            await goto_tab(page, "Ask away")
            await step("Ask away shows a clear error without the server", expect(page.get_by_text(re.compile("load Ask away"))).to_be_visible(timeout=8000))
            await page.locator("aside").get_by_role("button", name="Profile settings").click()
            await step("guest sees the sign-in prompt on Profile settings", expect(page.get_by_text("You’re exploring as a guest")).to_be_visible(timeout=5000))
            await shot(page, "error")
            check("no uncaught page errors", not errors, "; ".join(errors[:3]))
            await browser.close()
            return

        # ---------- 1. Swipe-based discovery ----------
        await step("hero + deck render", expect(page.get_by_role("button", name="Start swiping")).to_be_visible())
        await step("a place card is shown", expect(page.locator("article").first).to_be_visible(timeout=8000))
        await step("card links to the official website", expect(page.get_by_role("link", name=re.compile("Official site")).first).to_have_attribute("href", re.compile("^https://")))
        await step("place card shows a real photo with its credit", expect(page.get_by_text("Photo: E2E Photographer · CC BY 4.0").first).to_be_visible(timeout=8000))
        await shot(page, "discover")
        clock = page.get_by_role("timer").first
        await step("live clock shows Puducherry time", expect(clock).to_have_attribute("aria-label", re.compile(r"^Puducherry time \d{1,2}:\d{2}:\d{2} (AM|PM)")))
        t1 = await clock.inner_text()
        await page.wait_for_timeout(1300)
        await step("clock ticks every second", expect(clock).not_to_have_text(t1, timeout=3000))
        await page.get_by_role("button", name="Save this place (right arrow key)").click()
        await page.wait_for_timeout(900)
        await step("save increments Saved badge", expect(page.locator("aside nav").get_by_role("button", name=re.compile("Saved\\s*1"))).to_be_visible())
        await page.keyboard.press("ArrowLeft")
        await page.wait_for_timeout(700)
        await page.keyboard.press("ArrowUp")
        await page.wait_for_timeout(900)
        await step("flip shows report history on the card back", expect(page.get_by_role("heading", name="Report history").first).to_be_visible())
        await page.keyboard.press("ArrowUp")
        await page.wait_for_timeout(600)
        await page.get_by_role("tab", name="Quiet & Local").click()
        await page.wait_for_timeout(1200)
        await step("quiet mode shows peace score", expect(page.get_by_text("Peace").first).to_be_visible())
        await page.get_by_role("button", name="Toilets & prices").last.click()
        await page.wait_for_timeout(1200)
        drawer = page.get_by_role("dialog").last
        await step("details drawer shows nearest essentials", expect(drawer.get_by_text("Nearest essentials")).to_be_visible())
        await step("details drawer names the price source", expect(drawer.get_by_text(re.compile("estimate|Verified|Community|Unverified", re.I)).first).to_be_visible())
        await step("no 'Demo' wording in the drawer", expect(drawer.get_by_text(re.compile(r"\bdemo\b", re.I))).to_have_count(0))

        # ---------- 3. Access-first routing (from the card) ----------
        await drawer.get_by_role("button", name="Get there").click()
        await page.wait_for_timeout(2500)
        await step("Get there opens the map tab", expect(page).to_have_url(re.compile("#access$")))
        await step("walking directions panel shown", expect(page.get_by_role("region", name="Directions")).to_be_visible(timeout=10000))
        await step("dark map shows route info (time, distance, arrive)", expect(page.get_by_text("Arrive", exact=True)).to_be_visible(timeout=8000))
        await step("map credit is under the map, not on it", expect(page.locator("main").get_by_text(re.compile("(Powered by Geoapify|Map data) .*© OpenStreetMap contributors"))).to_be_visible())
        await step("no Leaflet / Geoapify words on the map", expect(page.locator(".leaflet-control-attribution")).to_have_count(0))
        await step("route can be cleared from the map", expect(page.get_by_role("button", name="Clear route")).to_be_visible())
        await shot(page, "route")
        await page.get_by_role("tab", name=re.compile("^Facilities")).click()
        await page.get_by_role("button", name=re.compile("Accessible Toilet, Bharathi Park")).first.click()
        await page.wait_for_timeout(1000)
        await step("closed facility shows reroute banner", expect(page.get_by_role("button", name="Route to alternative")).to_be_visible())
        await page.get_by_role("button", name="Route to alternative").click()
        await page.wait_for_timeout(2000)
        await step("route to alternative draws directions", expect(page.get_by_role("region", name="Directions")).to_contain_text(re.compile("min")))

        # ---------- 3b. Restaurant menus with dish photos ----------
        await page.get_by_role("tab", name=re.compile("^Places & stores")).click()
        await page.get_by_role("button", name=re.compile("Atherai Veg Restaurant")).first.click()
        await page.wait_for_timeout(700)
        await page.get_by_role("button", name=re.compile(r"See menu · \d+ dishes")).first.click()
        menu = page.get_by_role("dialog", name="Atherai Veg Restaurant menu")
        await step("restaurant menu opens from the map", expect(menu).to_be_visible(timeout=5000))
        await step("menu lists dishes with prices", expect(menu.get_by_role("list", name="Dishes")).to_contain_text("Masala Dosai"))
        await step("menu shows the price", expect(menu).to_contain_text("₹84"))
        await step("menu says photos are of a similar dish", expect(menu).to_contain_text("similar dish"))
        await menu.get_by_role("radio", name="Veg", exact=True).click()
        await step("veg filter keeps veg dishes", expect(menu.get_by_role("list", name="Dishes")).to_contain_text("Pongal"))
        await shot(page, "menu")
        await menu.get_by_role("button", name="Close menu").click()
        await step("menu closes", expect(menu).to_have_count(0))

        # ---------- 3c. Structured accessibility facts (plan §1.2–1.4) ----------
        facts = page.get_by_role("region", name="Accessibility facts for Atherai Veg Restaurant")
        await step("place shows an accessibility facts panel", expect(facts).to_be_visible(timeout=5000))
        await step("facts panel shows last confirmed date and is not a certification", expect(facts).to_contain_text(re.compile(r"Last confirmed:[\s\S]*not an official certification")))
        await facts.get_by_role("button", name=re.compile("^Show all 12 facts")).click()
        await step("unknown facts are shown as Not known", expect(facts.get_by_role("button", name=re.compile(r"^Lift \(and working\)[\s\S]*Not known"))).to_be_visible())
        await facts.get_by_role("button", name=re.compile(r"^Lift \(and working\)")).click()
        await step("unknown fact explains missing data is not a verdict", expect(facts).to_contain_text("does not mean it is accessible or not accessible"))
        await facts.get_by_role("button", name="I know this").click()
        await facts.get_by_role("radio", name="No", exact=True).check()
        await facts.get_by_placeholder(re.compile("ramp is steep")).fill("E2E: no lift")
        await facts.get_by_role("button", name="Send report").click()
        await step("accessibility report is saved and queued", expect(facts.get_by_role("status")).to_contain_text("saved", timeout=5000))
        await step("reported fact now shows No, unverified", expect(facts.get_by_role("button", name=re.compile(r"^Lift \(and working\)[\s\S]*Unverified[\s\S]*No"))).to_be_visible())
        await shot(page, "access-facts")

        # ---------- 4. Community reports ----------
        await page.get_by_role("tab", name=re.compile("^Facilities")).click()
        await page.get_by_role("button", name=re.compile("Public Toilet near Gandhi Statue")).first.click()
        await page.wait_for_timeout(700)
        await page.get_by_role("button", name="Report issue").first.click()
        dlg = page.get_by_role("dialog")
        await dlg.get_by_role("button", name="Closed", exact=True).click()
        await dlg.get_by_placeholder("e.g. Locked since morning").fill("E2E test report")
        await dlg.get_by_role("button", name="Next").click()
        await dlg.get_by_role("button", name="Submit report").click()
        await step("report confirmation shows verification progress", expect(dlg.get_by_text(re.compile("% verified"))).to_be_visible(timeout=8000))
        await step("reported facility stays selected after the report", expect(page.get_by_role("region", name="Public Toilet near Gandhi Statue", exact=True)).to_be_visible())
        await shot(page, "report")
        await dlg.get_by_role("button", name="See report history").click()
        await page.wait_for_timeout(1200)
        await step("report history lists the new report", expect(page.get_by_text("E2E test report").first).to_be_visible(timeout=8000))
        await step("history URL is #history", expect(page).to_have_url(re.compile("#history$")))

        # ---------- Saved trip ----------
        await page.get_by_role("tab", name="My trip").click()
        await page.wait_for_timeout(1200)
        await step("saved trip shows Comfort Score", expect(page.get_by_text("Comfort Score")).to_be_visible(timeout=8000))
        await step("saved places show a photo with the category symbol", expect(page.locator("li img[src*='upload.wikimedia.org']").first).to_be_visible(timeout=8000))

        # ---------- 2. Scan Before You Pay ----------
        await goto_tab(page, "Fair Price")
        await page.get_by_role("radio", name=re.compile("Town bus")).click()
        await page.get_by_role("radio", name="I know the km").click()
        await page.get_by_label("Distance (km)").fill("7")
        await page.get_by_placeholder("e.g. 150").fill("15")
        await page.get_by_role("button", name="Check this price").click()
        await step("Fair Price has no Tickets or Shopping", expect(page.get_by_role("button", name=re.compile("^(Tickets|Shopping)$"))).to_have_count(0))
        await step("bus fare verdict", expect(page.get_by_text("Within Expected Range").first).to_be_visible(timeout=8000))
        await page.get_by_role("button", name="Food & Drink").click()
        await page.get_by_placeholder("e.g. 150").fill("400")
        await page.get_by_role("button", name="Check this price").click()
        await step("food price verdict shows source", expect(page.get_by_text(re.compile("Based on \\d+ price"))).to_be_visible(timeout=8000))
        await page.get_by_role("tab", name="Scan Bill").click()
        await page.get_by_text("Seaside dinner").click()
        await step("sample bill flags service charge", expect(page.get_by_text(re.compile("Service charge: Optional"))).to_be_visible(timeout=10000))
        await step("sample bill flags inflated line", expect(page.get_by_text("Above usual").first).to_be_visible())
        await page.locator('input[type=file]:not([capture])').set_input_files("tests/e2e/fixtures/bill.jpg")
        await step("uploaded photo shows EXIF-stripped preview", expect(page.get_by_text(re.compile("EXIF stripped"))).to_be_visible(timeout=10000))
        reading = "Read from your photo" if ARGS.expect == "live" else "Example reading"
        await step(f"uploaded bill is read ({reading})", expect(page.get_by_text(re.compile(reading)).first).to_be_visible(timeout=15000))
        await page.get_by_role("button", name="Type the bill in myself").click()
        await page.get_by_label("Item name").first.fill("Filter Coffee")
        await page.get_by_label("Amount in rupees").first.fill("200")
        await page.wait_for_timeout(1200)
        await step("typed bill line is checked", expect(page.get_by_text("Above usual").first).to_be_visible(timeout=8000))
        await shot(page, "bill")

        # ---------- navigation ----------
        await page.go_back()
        await page.wait_for_timeout(600)
        await step("browser Back returns to the previous tab", expect(page).to_have_url(re.compile("#(saved|history)$")))
        await goto_tab(page, "Discover")
        await page.get_by_role("button", name="Group Swipe").first.click()
        await step("group swipe opens", expect(page.get_by_role("button", name="Create a group")).to_be_visible())
        await page.get_by_role("button", name="Back").click()

        # ---------- 5. Trip Plan: group size, food budget, legs, ride apps ----------
        await goto_tab(page, "Trip Plan")
        await step("trip plan opens on #plan", expect(page).to_have_url(re.compile("#plan$")))
        await page.get_by_role("button", name="Family of 4").click()
        await page.get_by_label("Then go to (B)").fill("White Town")
        await page.get_by_role("option").filter(has_text="White Town").first.click()
        await step("short leg A→B recommends walking", expect(page.get_by_role("radiogroup", name="How to get from A to B").get_by_role("radio", name=re.compile("^Walk.*Best for 4"))).to_have_attribute("aria-checked", "true", timeout=10000))
        await step("metro is shown as not available", expect(page.get_by_role("radio", name=re.compile("^Metro")).first).to_be_disabled())
        await step("area guide lists famous things and food", expect(page.get_by_text(re.compile("Must-try food", re.I)).first).to_be_visible())
        await page.get_by_text("Eat here").first.click()
        await page.get_by_role("radio", name=re.compile("^Premium")).click()
        await step("premium restaurants suggested and marked unverified", expect(page.get_by_text("Villa Shanti (Suffren Street)")).to_be_visible())
        await page.get_by_role("button", name="Add stop C").click()
        await page.get_by_label("Then go to (C)").fill("Paradise")
        await page.get_by_role("option").filter(has_text="Paradise").first.click()
        await step("family of 4 on a long leg gets a cab", expect(page.get_by_role("radiogroup", name="How to get from B to C").get_by_role("radio", name=re.compile("^Cab \\(4 seats\\)"))).to_have_attribute("aria-checked", "true", timeout=10000))
        await page.get_by_role("radiogroup", name="How to get from B to C").get_by_role("radio", name=re.compile("^Town bus")).click()
        await step("bus option says which bus to take and when", expect(page.get_by_role("region", name="Which bus to take")).to_contain_text(re.compile("22A[\\s\\S]*Chunnambar[\\s\\S]*(next around|First bus|No bus)"), timeout=8000))
        booking = page.get_by_role("region", name="Book a bus ticket").first
        await step("bus booking links shown (redBus / TNSTC)", expect(booking.get_by_role("link", name=re.compile("redBus"))).to_have_attribute("href", re.compile(r"^https://www\.redbus\.in/")))
        await page.get_by_role("radiogroup", name="How to get from B to C").get_by_role("radio", name=re.compile("^Cab \\(4 seats\\)")).click()
        await page.get_by_role("button", name="Compare ride apps").nth(1).click()
        await step("ride apps compared (Uber, Ola, Rapido)", expect(page.get_by_role("list", name="Ride app prices")).to_contain_text(re.compile("Uber[\\s\\S]*Ola|Ola[\\s\\S]*Uber"), timeout=8000))
        await step("trip total for the group with time", expect(page.get_by_test_id("trip-total")).to_contain_text(re.compile("Total for 4 people[\\s\\S]*Whole trip", re.I)))
        await page.get_by_role("button", name="One more person").click()
        await step("group of 5 needs 2 cabs", expect(page.get_by_role("list", name="Ride app prices")).to_contain_text("2 needed", timeout=8000))
        await shot(page, "trip-plan")

        # ---------- 5b. Ask away (public Q&A, no private messages) ----------
        await goto_tab(page, "Ask away")
        await step("Ask away starts empty, no made-up example posts", expect(page.get_by_text(re.compile("No questions yet"))).to_be_visible(timeout=8000))
        await step("no 'Example traveller' posts", expect(page.locator("main").get_by_text(re.compile("Example traveller|^Example$", re.I))).to_have_count(0))
        await page.get_by_role("button", name="Ask a question").click()
        await page.get_by_label("Your question").fill("Any wheelchair taxi in Pondy? call me 9876543210")
        await step("phone numbers are blocked (public only)", expect(page.get_by_role("form", name="Ask a question").get_by_role("alert")).to_contain_text("public answers only"))
        await page.get_by_label("Your question").fill("Where can I hire a wheelchair-friendly taxi near White Town?")
        await page.get_by_role("button", name="Post question").click()
        await step("new question opens as a thread", expect(page.get_by_role("heading", name="Where can I hire a wheelchair-friendly taxi near White Town?")).to_be_visible(timeout=8000))
        await page.get_by_label("Your answer").fill("Ask at the Tourist Info Centre on Beach Road; they keep a list.")
        await page.get_by_role("button", name="Post answer").click()
        await step("answer appears in the thread", expect(page.get_by_role("list", name="Answers")).to_contain_text("Tourist Info Centre", timeout=8000))
        qcard = page.get_by_role("article", name="Question")
        await qcard.get_by_role("button", name="Downvote").click()
        await step("downvote is recorded", expect(qcard.get_by_role("button", name="Downvote")).to_have_attribute("aria-pressed", "true", timeout=5000))
        await qcard.get_by_role("button", name="Upvote").click()
        await step("upvote replaces the downvote", expect(qcard.get_by_role("button", name="Upvote")).to_have_attribute("aria-pressed", "true", timeout=5000))
        await page.get_by_role("button", name="All questions").click()
        await page.get_by_role("tab", name="New").click()
        await step("newest question first in New", expect(page.get_by_role("list", name="Questions").locator("h3").first).to_contain_text("wheelchair-friendly taxi", timeout=8000))

        # ---------- 5c. Themes ----------
        await page.locator("aside").get_by_role("radio", name="Dark").click()
        await step("dark theme applied", expect(page.locator("html")).to_have_attribute("data-theme", "dark"))
        await page.locator("aside").get_by_role("radio", name="Light").click()
        await step("light theme applied", expect(page.locator("html")).to_have_attribute("data-theme", "light"))
        await page.locator("aside").get_by_role("radio", name="Default").click()
        await step("default theme restores Ivory & Emerald", expect(page.locator("html")).not_to_have_attribute("data-theme", re.compile(".+")))

        # ---------- 6. Profile settings ----------
        await page.locator("aside").get_by_role("button", name="Profile settings").click()
        await step("profile settings page opens", expect(page.get_by_role("heading", name="Profile settings")).to_be_visible(timeout=8000))
        await page.locator("#pf-name").fill("Asha Kumar")
        await page.get_by_role("region", name="Photo and name").get_by_role("button", name="Save").click()
        await step("new name shows in the sidebar", expect(page.locator("aside").get_by_text("Asha Kumar")).to_be_visible(timeout=8000))
        personal = page.get_by_role("region", name="Personal details")
        await personal.get_by_label("Age", exact=True).fill("28")
        await personal.get_by_label("Gender", exact=True).select_option("Female")
        await personal.get_by_label("Nationality", exact=True).select_option("India")
        await personal.get_by_label("Emergency contact name").fill("Ravi Kumar")
        await personal.get_by_label("Emergency contact mobile").fill("98765 11111")
        await personal.get_by_role("button", name="Save details").click()
        await step("personal details saved (age, gender, nationality, emergency contact)", expect(personal.get_by_text("Personal details saved")).to_be_visible(timeout=8000))
        await page.reload()
        await step("profile still opens after a reload (no blank page)", expect(page.get_by_role("heading", name="Profile settings")).to_be_visible(timeout=10000))
        personal = page.get_by_role("region", name="Personal details")
        await step("age kept after reload", expect(personal.get_by_label("Age", exact=True)).to_have_value("28", timeout=8000))
        await step("nationality kept after reload", expect(personal.get_by_label("Nationality", exact=True)).to_have_value("India"))
        contact = page.get_by_role("region", name="Email and mobile number")
        await page.locator("#pf-phone").fill("12345")
        await contact.get_by_role("button", name="Save").nth(1).click()
        await step("bad mobile number is refused", expect(contact.get_by_role("alert")).to_contain_text("10-digit"))
        await page.locator("#pf-phone").fill("98765 43210")
        await contact.get_by_role("button", name="Save").nth(1).click()
        if REAL:
            await step("server asks for the SMS code", expect(contact.get_by_text(re.compile("6-digit code"))).to_be_visible(timeout=8000))
            await page.locator("#pf-code").fill("123456")
            await contact.get_by_role("button", name="Confirm").click()
            await step("mobile number confirmed and verified", expect(contact.get_by_text("Mobile number confirmed")).to_be_visible(timeout=8000))
        else:
            await step("mobile number saved (+91 added)", expect(contact.get_by_text("Mobile number saved")).to_be_visible(timeout=8000))
            await step("number stored with +91", expect(page.locator("#pf-phone")).to_have_value("+919876543210"))
        await page.locator("#pf-email").fill("asha.new@example.com")
        await contact.get_by_role("button", name="Save").first.click()
        await step("email change handled", expect(contact.get_by_text(re.compile("confirmation link" if REAL else "Email saved"))).to_be_visible(timeout=8000))
        prefs = page.get_by_role("region", name="Travel preferences")
        await prefs.get_by_role("button", name="Wheelchair").click()
        await prefs.get_by_role("button", name="Save preferences").click()
        await step("travel preferences saved", expect(prefs.get_by_text("Preferences saved")).to_be_visible(timeout=8000))
        await page.get_by_role("button", name="Standard", exact=True).first.click()
        # ---------- accessibility profile, display settings, data (plan §1.5, §3.2, §8) ----------
        ap = page.get_by_role("region", name="Accessibility profile")
        await step("accessibility profile says it is optional", expect(ap).to_contain_text("Optional"))
        await ap.get_by_role("checkbox", name="Lift (and working)").check()
        await ap.get_by_role("button", name="Save my needs").click()
        await step("accessibility needs saved", expect(ap.get_by_role("status")).to_contain_text("Saved"))
        disp = page.get_by_role("region", name="Display and motion")
        await disp.get_by_role("radio", name=re.compile("Large$")).click()
        await step("large text applies to the page", expect(page.locator("html")).to_have_attribute("style", re.compile("font-size: 115%")))
        await disp.get_by_role("switch", name="Reduce motion").click()
        await step("reduce motion applies", expect(page.locator("html")).to_have_class(re.compile("yp-reduce-motion")))
        await disp.get_by_role("radio", name=re.compile("Standard$")).click()
        await disp.get_by_role("switch", name="Reduce motion").click()
        data = page.get_by_role("region", name="Your data and offline reports")
        await step("outbox counts are shown", expect(data.get_by_test_id("outbox-status")).to_contain_text("waiting to send"))
        async with page.expect_download() as dl:
            await data.get_by_role("button", name="Export my data").click()
        d = await dl.value
        exported = json.loads(Path(await d.path()).read_text())
        check("export has my data and no sign-in token", "yp:access-reqs" in exported["data"] and "token" not in json.dumps(exported.get("data", {}).get("yp:auth", {})), str(list(exported["data"].keys()))[:200])
        await disp.get_by_role("switch", name="Show Discover as a list").click()
        await goto_tab(page, "Discover")
        await step("list view replaces swiping", expect(page.get_by_role("region", name="Places list")).to_be_visible(timeout=8000))
        await step("list view says how needs are met", expect(page.get_by_role("region", name="Places list")).to_contain_text("For your needs"))
        await page.get_by_role("region", name="Places list").get_by_role("button", name=re.compile("^Save$")).first.click()
        await step("list view saves with a button", expect(page.get_by_role("region", name="Places list").get_by_role("button", name="Saved").first).to_be_visible())
        await page.get_by_role("button", name="Switch to cards").click()
        await step("back to cards", expect(page.get_by_role("button", name="Start swiping")).to_be_visible(timeout=8000))
        await page.context.set_offline(True)
        await page.evaluate("window.dispatchEvent(new Event('offline'))")
        await step("offline banner explains saved data and queued reports", expect(page.get_by_test_id("offline-banner")).to_contain_text("offline"))
        await page.context.set_offline(False)
        await page.evaluate("window.dispatchEvent(new Event('online'))")
        await page.locator("aside").get_by_role("button", name="Profile settings").click()
        await page.wait_for_timeout(800)
        methods = page.get_by_role("region", name="Sign-in methods")
        await methods.get_by_role("button", name="Connect").first.click()
        await step("Google connected to the account", expect(methods.get_by_text("Google connected")).to_be_visible(timeout=8000))
        await shot(page, "profile")
        await page.locator("aside").get_by_role("button", name="Sign out").click()
        await step("sign out returns to the sign-in page", expect(page.get_by_role("heading", name="Sign in")).to_be_visible(timeout=8000))
        await page.wait_for_timeout(600)
        await step("no Facebook sign-in button", expect(page.get_by_role("button", name="Facebook")).to_have_count(0))
        await page.get_by_role("form", name="Sign in").get_by_role("button", name="Google").click()
        await step("signed in with Google", expect(page.locator("aside").get_by_text("Gita Google")).to_be_visible(timeout=10000))
        await goto_tab(page, "Discover")

        # ---------- phone: full-screen swipe screen ----------
        await page.set_viewport_size({"width": 390, "height": 844})
        await goto_tab(page, "Discover")
        await page.wait_for_timeout(1200)
        await step("phone: full-screen card with Save button", expect(page.get_by_role("button", name="Save (right arrow)")).to_be_visible(timeout=8000))
        await step("phone: normal header hidden on Discover", expect(page.locator("header").filter(has=page.get_by_role("button", name="Report an issue"))).to_be_hidden())
        await page.get_by_role("button", name="Save (right arrow)").click()
        await page.wait_for_timeout(900)
        await page.get_by_role("button", name="Filters and access needs").click()
        await page.get_by_role("button", name="Senior & Visual Assist").click()
        await page.get_by_role("button", name="Show places").click()
        await page.wait_for_timeout(1200)
        await step("phone: filters sheet applies needs", expect(page.get_by_text(re.compile("Works for|tiring|not wheelchair|hard going")).first).to_be_visible(timeout=8000))
        await page.get_by_role("button", name=re.compile("^Reports and info")).first.click()
        await page.wait_for_timeout(900)
        await step("phone: flip shows report history", expect(page.get_by_role("heading", name="Report history").first).to_be_visible())
        await page.get_by_role("button", name="Flip back").first.click()
        await page.wait_for_timeout(700)
        await page.get_by_role("button", name="Get there, show the route").first.click()
        await page.wait_for_timeout(1500)
        await step("phone: Get there opens the map", expect(page).to_have_url(re.compile("#access$")))
        await shot(page, "phone")

        # ---------- mobile layout ----------
        await page.set_viewport_size({"width": 360, "height": 780})
        for tab in ["Discover", "Fair Price", "Trip Plan", "Yatra Access", "Saved"]:
            await goto_tab(page, tab)
            sw = await page.evaluate("document.documentElement.scrollWidth")
            check(f"no horizontal scroll at 360px on {tab}", sw <= 360, f"scrollWidth={sw}")
        await shot(page, "mobile")

        check("no uncaught page errors", not errors, "; ".join(errors[:3]))
        await browser.close()


asyncio.run(run())
failed = [r for r in results if not r[1]]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed ({ARGS.expect})")
sys.exit(1 if failed else 0)
