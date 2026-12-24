"""Builds src/data/rameswaramPlaces.js from scripts/data/rameswaram_sources.json, looked up on 25 Dec 2026:
famous spots on Rameswaram (Pamban) island. Positions: Wikidata (CC0) or OpenStreetMap (ODbL), named per place.
Descriptions: the opening sentence of the place's English Wikipedia article (CC BY-SA 4.0), or, for the six spots with
no article, a one-line note from the OpenStreetMap name, marked unverified. Photos: Wikimedia Commons, credited in
src/data/img/places/credits.json (photo files picked by eye; see PHOTO). Run: python3 scripts/build_rameswaram.py"""
import json, re, os
from urllib.parse import unquote
from PIL import Image, ImageOps
S = json.load(open("scripts/data/rameswaram_sources.json")); FILES = S["files"]
SRC_IMG = os.environ.get("RM_IMG", "")   # folder with the downloaded Commons files (only needed to (re)make the jpgs)
PHOTO = {"Ramanathaswamy Temple": "Ramanathaswamy temple7.JPG", "Agni Tirtham": "Agni Tirtham.null.jpg",
         "Dr. A.P.J. Abdul Kalam Memorial": "Front view of APJ Abdul Kalam Memorial .jpg", "Pamban Lighthouse": "Pamban lighthouse, Rameswaram.jpg",
         "Dhanushkodi Beach": "Danushkodi beach.jpg", "Pamban Bridge": "Pamban bridge near rameshwaram.JPG", "Dhanushkodi": "Dhanushkodi buildings.JPG",
         "Dhanushkodi railway station": "Dhanushkodi railway station.jpg", "Arichal Munai": "Arichal Munai.jpg",
         "Gandhamadhana Parvatham": "Arulmigu ramar patam temple.jpg"}
# No article: a plain line from the OpenStreetMap name and tags only. Unverified.
NOTE = {"Gandhamadhana Parvatham": "A hillock north of Rameswaram town with the Ramar Padam shrine on top.",
        "Villoondi Theertham": "A theertham (sacred water spot) by the sea on the road into Rameswaram.",
        "Lakshmana Theertham": "A theertham (sacred tank) in Rameswaram town.",
        "Arichal Munai": "Where the road ends, at the south-eastern tip of the island beyond Dhanushkodi.",
        "House of Kalam": "The A. P. J. Abdul Kalam house and museum in Rameswaram town.",
        "Jada Theertham": "A Shiva temple with a theertham (sacred tank), south of Rameswaram town."}
CAT = {"Ramanathaswamy Temple": "spiritual", "Agni Tirtham": "beach", "Dr. A.P.J. Abdul Kalam Memorial": "heritage", "Kothandaramaswamy Temple": "spiritual",
       "Pamban Lighthouse": "heritage", "Dhanushkodi Beach": "beach", "New Pamban Bridge": "heritage", "Pamban Bridge": "heritage", "Dhanushkodi": "heritage",
       "Dhanushkodi railway station": "heritage", "Gurudwara Guru Nanak Dham": "spiritual", "Gandhamadhana Parvatham": "spiritual",
       "Villoondi Theertham": "spiritual", "Lakshmana Theertham": "spiritual", "Arichal Munai": "nature", "House of Kalam": "heritage", "Jada Theertham": "spiritual"}
GRAD = {"heritage": "from-amber-300 to-rose-400", "spiritual": "from-orange-300 to-yellow-200", "nature": "from-emerald-500 to-lime-300", "beach": "from-sky-500 to-amber-300"}
slug = lambda s: "rm-" + re.sub(r"[^a-z0-9]+", "-", s.lower().replace("'", "").replace("dr. a.p.j.", "apj")).strip("-")
def first_sentence(x):
    x = re.sub(r"\s*\((?:Tamil|pronounced|romanised|romanized|Rāmanātasvāmi)[^()]*(?:\([^()]*\)[^()]*)*\)", "", x or "").replace("  ", " ").strip()
    s = re.split(r"(?<!\bSt\.)(?<!\bDr\.)(?<!\b[A-Z]\.)(?<=[a-z\)]\.)\s+(?=[A-Z])", x)[0]
    return s if len(s) <= 240 else s[:237].rsplit(" ", 1)[0] + "…"
C0 = (9.28, 79.3)
dist = lambda p: ((p["lat"] - C0[0]) ** 2 * 111 ** 2 + (p["lng"] - C0[1]) ** 2 * 109.7 ** 2) ** 0.5
credits_path = "src/data/img/places/credits.json"; credits = json.load(open(credits_path))
out = []
# Ordering only: the main temple first (the deck opens on it), then nearest to the town first.
for i, p in enumerate(sorted(S["places"], key=lambda p: (p["name"] != "Ramanathaswamy Temple", dist(p)))):
    n = p["name"]; sid = slug(n); cat = CAT[n]; jpg = f"src/data/img/places/{sid}.jpg"
    if n in PHOTO:
        f = PHOTO[n]; meta = FILES[f]
        if SRC_IMG and not os.path.exists(jpg):
            im = ImageOps.exif_transpose(Image.open(os.path.join(SRC_IMG, os.path.basename(meta["local"])))).convert("RGB"); im.thumbnail((1100, 1100)); im.save(jpg, quality=82)
        artist = re.sub(r"\s*\(talk\)$", "", meta["artist"]).strip() or "Unknown author"
        artist = re.sub(r"\S+@\S+", "", artist).strip() or "Unknown author"   # no e-mail addresses in the app
        credits[sid] = {"credit": f"{artist} · {meta['licence']}", "link": meta["page"]}
    has_photo = os.path.exists(jpg)
    wiki = p.get("wiki"); desc = first_sentence(p.get("extract")) if p.get("extract") else NOTE[n]
    d = dist(p)
    out.append({
        "id": sid, "name": n, "region": "rameswaram", "category": cat, "collections": [cat],
        "lat": round(p["lat"], 6), "lng": round(p["lng"], 6), "location_approx": False, "location_source": p["loc_src"],
        "address": "Rameswaram" if d <= 4 else f"Rameswaram island, about {round(d)} km from the town",
        "short_desc": desc,
        "website": wiki or p["loc_src"], "website_label": "Read more · en.wikipedia.org" if wiki else "Map · openstreetmap.org", "website_kind": "source",
        "est_spend_inr": None, "tags": [],
        "accessibility": {"wheelchair": "unknown", "step_free_entry": None, "seating": None, "shade": None, "effort": None},
        # Not a measured popularity or peace score: only the deck order above.
        "popularity_score": 80 - i, "peace_score": 5,
        "quiet_hours": "Not listed", "local_vouches": 0, "is_hidden_gem": False, "daily_exposure_cap": None,
        "etiquette_note": None, "story": None, "header_gradient": GRAD[cat],
        "data_status": "unverified", "source_label": "Wikipedia (CC BY-SA 4.0) · Wikidata" if wiki else "OpenStreetMap · Yatra Pulse note", "updated_at": "2026-12-25",
        "photo": {**({"file": PHOTO[n]} if has_photo else {}), "titles": [unquote(wiki.rsplit("/", 1)[1]).replace("_", " ") if wiki else n, n],
                  "query": f"{n} Rameswaram", "match": [w for w in re.findall(r"[a-z]+", n.lower()) if len(w) > 3][:1]},
    })
json.dump(dict(sorted(credits.items())), open(credits_path, "w"), indent=1, ensure_ascii=False)
head = """// Rameswaram places (region pack "rameswaram"). Generated by scripts/build_rameswaram.py: do not edit by hand.
// Famous spots on the island, looked up 25 Dec 2026. Positions: Wikidata (CC0) or OpenStreetMap (© OpenStreetMap contributors, ODbL),
// named per place in location_source. short_desc: the opening of the place's Wikipedia article (CC BY-SA 4.0), or for spots
// with no article a plain note from the OpenStreetMap name (source_label says which). Photos: Wikimedia Commons, credited
// in img/places/credits.json. Spend, access, hours: not known. The deck is ordered nearest-first, not by a measured score.
"""
open("src/data/rameswaramPlaces.js", "w").write(head + "export const places = " + json.dumps(out, indent=1, ensure_ascii=False) + "\n")
print(len(out), "places;", sum(1 for p in out if p["photo"].get("file")), "with photos")
