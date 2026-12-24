"""Builds src/data/kanyakumariPlaces.js from scripts/data/kanyakumari_sources.json, looked up on 25 Dec 2026:
famous spots in and around Kanyakumari. Positions: Wikidata (CC0), Wikipedia or OpenStreetMap (ODbL), named per place.
Descriptions: the opening sentence of the place's English Wikipedia article (CC BY-SA 4.0), or, where there is no usable
opening, a one-line note from the Wikidata description or the OpenStreetMap name, marked unverified. Photos: Wikimedia Commons, credited in
src/data/img/places/credits.json (photo files picked by eye; see PHOTO). Run: python3 scripts/build_kanyakumari.py"""
import json, re, os
from urllib.parse import unquote
from PIL import Image, ImageOps
S = json.load(open("scripts/data/kanyakumari_sources.json")); FILES = S["files"]
SRC_IMG = os.environ.get("KK_IMG", "")   # folder with the downloaded Commons files (only needed to (re)make the jpgs)
PHOTO = {p["name"]: p["file"] for p in S["places"] if p.get("file")}   # picked by eye; Commons files credited below
# No Wikipedia article (or an unusable opening): a plain line from the Wikidata description or the OpenStreetMap name. Unverified.
NOTE = {"Kumari Amman Temple": "The temple of the goddess Kanyakumari (Bhagavathy Amman) at the southern tip of the town.",
        "Gandhi Mandapam": "A memorial to Mahatma Gandhi in Kanyakumari.",
        "Kanyakumari Lighthouse": "A lighthouse in Kanyakumari town.",
        "Kamarajar Mani Mandapam": "The memorial to K. Kamaraj on Beach Road, Kanyakumari.",
        "Triveni Sangam": "The beach at the southern tip, where the three seas meet.",
        "Sunset Point": "A viewpoint on the shore for watching the sunset.",
        "Sanguthurai Beach": "A beach near Nagercoil, west of Kanyakumari.",
        "Thirparappu Falls": "A waterfall at Thirparappu, in the west of the district.",
        "Vattaparai Falls": "A waterfall near Keeriparai, north-west of Nagercoil.",
        "St. Francis Xavier's Cathedral, Kottar": "A Catholic cathedral at Kottar in Nagercoil."}
NOTE_ONLY = {"Vattaparai Falls", "St. Francis Xavier's Cathedral, Kottar"}   # openings unusable: coordinates; cut at "St."
CAT = {"Vivekananda Rock Memorial": "heritage", "Thiruvalluvar Statue": "heritage", "Vattakottai Fort": "heritage", "Swamithope Pathi": "spiritual",
       "Thanumalayan Temple": "spiritual", "St. Francis Xavier's Cathedral, Kottar": "spiritual", "Nagaraja Temple, Nagercoil": "spiritual",
       "Vattaparai Falls": "nature", "Udayagiri Fort": "heritage", "Padmanabhapuram Palace": "heritage", "Mathur Aqueduct": "heritage",
       "Chitharal Jain Monuments": "heritage", "Gandhi Mandapam": "heritage", "Kanyakumari Lighthouse": "heritage", "Our Lady of Ransom Church": "spiritual",
       "Kumari Amman Temple": "spiritual", "Kamarajar Mani Mandapam": "heritage", "Triveni Sangam": "beach", "Sunset Point": "nature",
       "Sanguthurai Beach": "beach", "Thirparappu Falls": "nature"}
GRAD = {"heritage": "from-amber-300 to-rose-400", "spiritual": "from-orange-300 to-yellow-200", "nature": "from-emerald-500 to-lime-300", "beach": "from-sky-500 to-amber-300"}
slug = lambda s: "kk-" + re.sub(r"[^a-z0-9]+", "-", s.lower().replace("'", "")).strip("-")
def first_sentence(x):
    x = re.sub(r"\s*\((?:Tamil|pronounced|romanised|romanized|Rāmanātasvāmi)[^()]*(?:\([^()]*\)[^()]*)*\)", "", x or "").replace("  ", " ").strip()
    s = re.split(r"(?<!\bSt\.)(?<!\bDr\.)(?<!\b[A-Z]\.)(?<=[a-z\)]\.)\s+(?=[A-Z])", x)[0]
    return s if len(s) <= 240 else s[:237].rsplit(" ", 1)[0] + "…"
C0 = (8.0911, 77.5417)
dist = lambda p: ((p["lat"] - C0[0]) ** 2 * 111 ** 2 + (p["lng"] - C0[1]) ** 2 * 109.7 ** 2) ** 0.5
credits_path = "src/data/img/places/credits.json"; credits = json.load(open(credits_path))
out = []
# Ordering only: Vivekananda Rock first (the deck opens on it), then nearest to the town first.
for i, p in enumerate(sorted(S["places"], key=lambda p: (p["name"] != "Vivekananda Rock Memorial", dist(p)))):
    n = p["name"]; sid = slug(n); cat = CAT[n]; jpg = f"src/data/img/places/{sid}.jpg"
    if n in PHOTO:
        f = PHOTO[n]; meta = FILES[f]
        if SRC_IMG and not os.path.exists(jpg):
            im = ImageOps.exif_transpose(Image.open(os.path.join(SRC_IMG, os.path.basename(meta["local"])))).convert("RGB"); im.thumbnail((1100, 1100)); im.save(jpg, quality=82)
        artist = re.sub(r"\s*\(talk\)$", "", meta["artist"]).strip() or "Unknown author"
        artist = re.sub(r"\S+@\S+", "", artist).strip() or "Unknown author"   # no e-mail addresses in the app
        credits[sid] = {"credit": f"{artist} · {meta['licence']}", "link": meta["page"]}
    has_photo = os.path.exists(jpg)
    wiki = p.get("wiki"); desc = NOTE[n] if n in NOTE_ONLY or not p.get("extract") else first_sentence(p["extract"])
    d = dist(p)
    out.append({
        "id": sid, "name": n, "region": "kanyakumari", "category": cat, "collections": [cat],
        "lat": round(p["lat"], 6), "lng": round(p["lng"], 6), "location_approx": False, "location_source": p["loc_src"],
        "address": "Kanyakumari" if d <= 4 else f"About {round(d)} km from Kanyakumari",
        "short_desc": desc,
        "website": wiki or p["loc_src"], "website_label": "Read more · en.wikipedia.org" if wiki else ("Source · wikidata.org" if "wikidata" in p["loc_src"] else "Map · openstreetmap.org"), "website_kind": "source",
        "est_spend_inr": None, "tags": [],
        "accessibility": {"wheelchair": "unknown", "step_free_entry": None, "seating": None, "shade": None, "effort": None},
        # Not a measured popularity or peace score: only the deck order above.
        "popularity_score": 80 - i, "peace_score": 5,
        "quiet_hours": "Not listed", "local_vouches": 0, "is_hidden_gem": False, "daily_exposure_cap": None,
        "etiquette_note": None, "story": None, "header_gradient": GRAD[cat],
        "data_status": "unverified", "source_label": ("Yatra Pulse note · Wikipedia link" if n in NOTE_ONLY else "Wikipedia (CC BY-SA 4.0) · Wikidata") if wiki else ("Wikidata · Yatra Pulse note" if "wikidata" in p["loc_src"] else "OpenStreetMap · Yatra Pulse note"), "updated_at": "2026-12-25",
        "photo": {**({"file": PHOTO[n]} if has_photo else {}), "titles": [unquote(wiki.rsplit("/", 1)[1]).replace("_", " ") if wiki else n, n],
                  "query": f"{n} Kanyakumari", "match": [w for w in re.findall(r"[a-z]+", n.lower()) if len(w) > 3][:1]},
    })
json.dump(dict(sorted(credits.items())), open(credits_path, "w"), indent=1, ensure_ascii=False)
head = """// Kanyakumari places (region pack "kanyakumari"). Generated by scripts/build_kanyakumari.py: do not edit by hand.
// Famous spots in and around Kanyakumari, looked up 25 Dec 2026. Positions: Wikidata (CC0), Wikipedia or OpenStreetMap (ODbL),
// named per place in location_source. short_desc: the opening of the place's Wikipedia article (CC BY-SA 4.0), or a plain
// note from the Wikidata description / OpenStreetMap name (source_label says which). Photos: Wikimedia Commons, credited
// in img/places/credits.json. Spend, access, hours: not known. Vivekananda Rock first, then nearest-first; not a measured score.
"""
open("src/data/kanyakumariPlaces.js", "w").write(head + "export const places = " + json.dumps(out, indent=1, ensure_ascii=False) + "\n")
print(len(out), "places;", sum(1 for p in out if p["photo"].get("file")), "with photos")
