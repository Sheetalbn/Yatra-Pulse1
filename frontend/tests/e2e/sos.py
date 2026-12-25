"""Emergency keyword / SOS (VITE_FEATURE_SOS_KEYWORD with VITE_FEATURE_SAFETY), browser test.

    python3 tests/e2e/sos.py --url http://127.0.0.1:4313 [--flag on|off] [--chrome PATH]

The browser's speech recognition, audio and vibration are replaced by fakes inside the page, so the test can
"say" words and see whether the siren started. Nothing leaves the machine.

flag on : common keyword refused; keyword saved; listening; a sentence with the keyword → 5 s countdown, Cancel
          stops it with no siren; again → after the countdown: siren on, Call 112 is a tel:112 link, the screen says
          the police have NOT been contacted, GPS read, WhatsApp / SMS links carry the message with the location;
          Stop siren; end. Silent → no siren. Typed keyword works. A browser without speech recognition says so.
          Phone 360 px: no sideways scroll.
flag off: no SOS card on the Safety screen.
"""
import argparse, asyncio, re, sys
from urllib.parse import unquote
from playwright.async_api import async_playwright, expect

P = argparse.ArgumentParser()
P.add_argument("--url", required=True)
P.add_argument("--flag", default="on", choices=["on", "off"])
P.add_argument("--chrome", default=None)
A = P.parse_args()
results = []
PUDU = {"latitude": 11.9340, "longitude": 79.8300, "accuracy": 18}

FAKES = """
window.__siren = { starts: 0, stops: 0 };
window.__vib = [];
navigator.vibrate = (p) => { window.__vib.push(p); return true };
class FakeOsc { constructor(){ this.frequency = { setValueAtTime(){}, linearRampToValueAtTime(){}, cancelScheduledValues(){} }; this.type='' }
  connect(n){ return n } start(){ window.__siren.starts++ } stop(){ window.__siren.stops++ } }
class FakeGain { constructor(){ this.gain = { value: 1 } } connect(n){ return n } }
class FakeAC { constructor(){ this.state='running'; this.currentTime=0; this.destination={} } resume(){} createOscillator(){ return new FakeOsc() } createGain(){ return new FakeGain() } }
window.AudioContext = FakeAC; window.webkitAudioContext = FakeAC;
window.__recs = [];
if (!window.__noSpeech) {
  window.webkitSpeechRecognition = class { start(){ window.__recs.push(this) } abort(){ this.aborted = true } };
  window.SpeechRecognition = undefined;
} else { window.webkitSpeechRecognition = undefined; window.SpeechRecognition = undefined; }
window.__say = (text) => {
  const r = window.__recs.filter((x) => !x.aborted).pop();
  if (!r) return false;
  r.onresult({ resultIndex: 0, results: [[{ transcript: text }]] });
  return true;
};
"""


async def step(name, coro):
    try:
        await coro
        results.append((name, True)); print("PASS", name)
    except Exception as e:  # noqa: BLE001
        results.append((name, False)); print("FAIL", name, "—", " | ".join(str(e).splitlines()[:3])[:300])


async def new_ctx(b, *, width=1366, height=900, speech=True):
    ctx = await b.new_context(viewport={"width": width, "height": height}, geolocation=PUDU, permissions=["geolocation"])
    for pat in ["**/*cartocdn*/**", "**/tile.openstreetmap.org/**", "**/*wikimedia*/**", "**/*wikipedia*/**", "**/api.open-meteo.com/**", "**/api/interpreter"]:
        await ctx.route(pat, lambda r: r.abort())
    await ctx.add_init_script(("window.__noSpeech = true;" if not speech else "") + FAKES)
    return ctx


async def enter(page):
    await page.goto(A.url + "/#discover")
    await page.get_by_role("button", name="Continue as guest").first.click()
    await page.wait_for_timeout(800)
    await page.evaluate("location.hash = '#safety'")
    await page.wait_for_timeout(900)


async def run():
    async with async_playwright() as p:
        kw = {"args": ["--no-sandbox"]}
        if A.chrome:
            kw["executable_path"] = A.chrome
        b = await p.chromium.launch(**kw)
        errors = []
        ctx = await new_ctx(b)
        page = await ctx.new_page(); page.on("pageerror", lambda e: errors.append(str(e)))
        await enter(page)

        if A.flag == "off":
            async def off():
                await expect(page.get_by_test_id("safety-center")).to_be_visible()
                assert await page.get_by_test_id("safety-sos").count() == 0
            await step("flag off: no SOS card", off())
        else:
            sos = page.get_by_test_id("safety-sos")

            async def setup():
                await expect(sos).to_be_visible()
                await expect(sos.get_by_test_id("sos-details")).to_contain_text("mobile number missing")
                await sos.get_by_test_id("sos-keyword").fill("okay")
                await sos.get_by_role("button", name="Save").click()
                await expect(sos.get_by_role("status").first).to_contain_text("everyday talk")
                await sos.get_by_test_id("sos-keyword").fill("Blue Mango")
                await sos.get_by_role("button", name="Save").click()
                await expect(sos.get_by_role("status").first).to_contain_text("Keyword saved")
                c = page.get_by_test_id("contact-form")
                await c.get_by_placeholder("Name").fill("Amma")
                await c.get_by_placeholder(re.compile("Phone")).fill("98765 43210")
                await c.get_by_role("button", name="Save").click()
                await expect(page.get_by_test_id("safety-contacts")).to_contain_text("Amma")
            await step("common word refused; keyword and a trusted contact saved; guest is told the number is missing", setup())

            async def listen_cancel():
                await sos.get_by_test_id("sos-listen").click()
                await expect(sos.get_by_test_id("sos-mic")).to_contain_text("Listening for")
                assert await page.evaluate("window.__say('the bus is late')")
                await page.wait_for_timeout(300)
                assert await page.get_by_test_id("sos-alert").count() == 0, "an ordinary sentence started the alert"
                assert await page.evaluate("window.__say('please, BLUE mango! now')")
                al = page.get_by_test_id("sos-alert")
                await expect(al).to_contain_text("Emergency alert in")
                await al.get_by_test_id("sos-cancel").click()
                await expect(al).to_have_count(0)
                assert await page.evaluate("window.__siren.starts") == 0, "siren started before the countdown ended"
            await step("listening; other words ignored; keyword (any case, with punctuation) → countdown; Cancel → no siren", listen_cancel())

            async def alert():
                await page.wait_for_timeout(600)
                assert await page.evaluate("window.__say('blue mango')")
                al = page.get_by_test_id("sos-alert")
                await expect(al.get_by_test_id("sos-call")).to_be_visible(timeout=8000)
                assert await al.get_by_test_id("sos-call").get_attribute("href") == "tel:112"
                await expect(al.get_by_test_id("sos-not-sent")).to_contain_text("Police have not been contacted")
                assert await page.evaluate("window.__siren.starts") == 1
                assert len(await page.evaluate("window.__vib")) >= 1
                await expect(al.get_by_test_id("sos-location")).to_contain_text("Location found", timeout=8000)
                wa = await al.get_by_test_id("sos-contacts").get_by_role("link", name="WhatsApp").get_attribute("href")
                sms = await al.get_by_test_id("sos-contacts").get_by_role("link", name="SMS").get_attribute("href")
                assert wa.startswith("https://wa.me/919876543210?text="), wa
                assert sms.startswith("sms:+919876543210?body="), sms
                body = unquote(wa.split("text=", 1)[1])
                assert body.startswith("EMERGENCY:") and "https://www.google.com/maps?q=11.934000,79.830000" in body, body
                assert "police" not in body.lower() or "call 112" in body.lower(), body
                await al.get_by_test_id("sos-siren").click()
                assert await page.evaluate("window.__siren.stops") >= 1
                await al.get_by_test_id("sos-end").click()
                await expect(al).to_have_count(0)
            await step("after 5 s: siren + vibration, Call 112 (tel:112), 'police not contacted', GPS, WhatsApp/SMS with location; Stop siren; end", alert())

            async def silent_typed():
                await sos.get_by_test_id("sos-listen").click()   # stop listening
                await sos.get_by_test_id("sos-silent").check()
                before = await page.evaluate("window.__siren.starts")
                await sos.get_by_test_id("sos-typed").fill("blue man")
                assert await page.get_by_test_id("sos-alert").count() == 0
                await sos.get_by_test_id("sos-typed").fill("blue mango")
                al = page.get_by_test_id("sos-alert")
                await expect(al.get_by_test_id("sos-call")).to_be_visible(timeout=8000)
                await page.wait_for_timeout(500)
                assert await page.evaluate("window.__siren.starts") == before, "siren sounded in Silent mode"
                await al.get_by_test_id("sos-end").click()
                await sos.get_by_test_id("sos-silent").uncheck()
                await sos.get_by_test_id("sos-button").click()
                await expect(page.get_by_test_id("sos-alert")).to_contain_text("Emergency alert in")
                await page.keyboard.press("Escape")
                await expect(page.get_by_test_id("sos-alert")).to_have_count(0)
            await step("Silent: no siren; typed keyword triggers (part of it doesn't); SOS button; Escape cancels the countdown", silent_typed())

            async def reload_keeps():
                await page.reload(); await page.wait_for_timeout(900)
                await expect(page.get_by_test_id("sos-keyword")).to_have_value("Blue Mango")
            await step("keyword kept on this device after reload", reload_keeps())

            ctx2 = await new_ctx(b, speech=False)
            p2 = await ctx2.new_page(); p2.on("pageerror", lambda e: errors.append(str(e)))
            await enter(p2)

            async def unsupported():
                s2 = p2.get_by_test_id("safety-sos")
                await s2.get_by_test_id("sos-keyword").fill("blue mango")
                await s2.get_by_role("button", name="Save").click()
                await s2.get_by_test_id("sos-listen").click()
                await expect(s2.get_by_test_id("sos-mic")).to_contain_text("can't listen")
            await step("browser without speech recognition: says so, points to SOS button and typing", unsupported())
            await ctx2.close()

            ctx3 = await new_ctx(b, width=360, height=780)
            p3 = await ctx3.new_page(); p3.on("pageerror", lambda e: errors.append(str(e)))
            await enter(p3)

            async def phone():
                await expect(p3.get_by_test_id("safety-sos")).to_be_visible()
                assert not await p3.evaluate("document.documentElement.scrollWidth > innerWidth")
                await p3.get_by_test_id("sos-button").click()
                await expect(p3.get_by_test_id("sos-cancel")).to_be_visible()
                assert not await p3.evaluate("document.documentElement.scrollWidth > innerWidth")
            await step("phone 360 px: no sideways scroll, alert fits", phone())
            await ctx3.close()

        await step("no page errors", asyncio.sleep(0) if not errors else asyncio.sleep(0, result=(_ for _ in ()).throw(AssertionError(errors[:2]))))
        await b.close()
    ok = sum(1 for _, r in results if r)
    print(f"{ok}/{len(results)} passed")
    sys.exit(0 if ok == len(results) else 1)


asyncio.run(run())
