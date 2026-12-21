"""Improvement 1, browser test: the app's friendly 429 state (VITE_FEATURE_RATE_LIMIT_UI).

    python3 tests/e2e/ratelimit.py --url http://127.0.0.1:4304 [--flag on|off] [--chrome PATH]

Needs the contract stub with STUB_LIMITED=feed,reports STUB_RETRY_AFTER=4.
flag on : banner with countdown, Try again held until the wait ends, report kept and queued.
flag off: today's behaviour: an error with the server's text, no banner.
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
        for pat in ["**/*geoapify*/**", "**/*cartocdn*/**", "**/*openstreetmap*/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/*osrm*/**"]:
            await ctx.route(pat, lambda r: r.abort())
        page = await ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto(A.url + "/#discover")
        await page.get_by_role("button", name="Continue as guest").click()
        await page.wait_for_timeout(1500)
        banner = page.get_by_test_id("rate-limit-banner")
        if A.flag == "on":
            await step("429: calm banner with a countdown", expect(banner).to_contain_text(re.compile(r"Please wait \d+ seconds?")))
            await step("429: screen readers get one polite sentence", expect(banner.get_by_role("status")).to_have_text(re.compile("Please wait a moment")))
            held = page.get_by_role("button", name=re.compile(r"Try again in \d+ seconds?")).first
            await step("429: Try again is held during the wait", expect(held).to_be_disabled())
            await page.wait_for_timeout(5000)
            await step("after the wait: banner goes away", expect(banner).to_have_count(0))
            await step("after the wait: Try again is usable", expect(page.get_by_role("button", name="Try again").first).to_be_enabled())
            # A report sent while rate limited is kept and queued, not lost.
            await page.get_by_role("button", name=re.compile(r"^Yatra Access")).locator("visible=true").first.click()
            await page.wait_for_timeout(1500)
            await page.get_by_role("tab", name=re.compile("^Facilities")).click()
            await page.get_by_role("button", name=re.compile("Public Toilet near Gandhi Statue")).first.click()
            await page.wait_for_timeout(700)
            await page.get_by_role("button", name="Report issue").first.click()
            dlg = page.get_by_role("dialog")
            await dlg.get_by_role("button", name="Closed", exact=True).click()
            await dlg.get_by_role("button", name="Next").click()
            await dlg.get_by_role("button", name="Submit report").click()
            await step("report while limited: accepted and kept", expect(dlg.get_by_text(re.compile("% verified"))).to_be_visible(timeout=8000))
            await step("report while limited: waiting to send", expect(page.get_by_test_id("offline-banner")).to_contain_text("waiting to send", timeout=8000))
            held_item = await page.evaluate("JSON.parse(localStorage.getItem('yp:outbox')||'[]').filter(i=>i.status==='pending').map(i=>Boolean(i.next_try_at))")
            await step("outbox holds it until Retry-After", asyncio.sleep(0) if held_item and all(held_item) else asyncio.sleep(0, result=1/0))
        else:
            await step("flag off: no banner", expect(banner).to_have_count(0))
            await step("flag off: plain error as before", expect(page.get_by_role("button", name="Try again").first).to_be_enabled(timeout=8000))
        await step("no page errors", asyncio.sleep(0) if not errors else asyncio.sleep(0, result=1/0))
        await b.close()


asyncio.run(run())
bad = [n for n, ok in results if not ok]
print(f"{len(results) - len(bad)}/{len(results)} passed")
sys.exit(1 if bad else 0)
