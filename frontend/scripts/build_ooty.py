"""Builds src/data/ootyPlaces.js from scripts/data/ooty_sources.json, looked up on 25 Dec 2026:
famous spots in and around Ooty (Udhagamandalam), Coonoor and the Nilgiris. Positions: Wikidata (CC0), Wikipedia or OpenStreetMap (ODbL), named per place.
Descriptions: the opening sentence of the place's English Wikipedia article (CC BY-SA 4.0), or, where there is no usable
opening, a one-line note from the Wikidata description or the OpenStreetMap name, marked unverified. Photos: Wikimedia Commons, credited in
src/data/img/places/credits.json (photo files picked by eye; see PHOTO). Run: python3 scripts/build_ooty.py"""
import json, re, os
from urllib.parse import unquote, urlparse
from PIL import Image, ImageOps
S = json.load(open("scripts/data/ooty_sources.json")); FILES = S["files"]
# The team's research sheet (ooty_tourist_spots_research.xlsx, 25 Dec 2026): adds 8 places and, for the 12 already here,
# its Popular / Underrated label and practical note. Positions for the 8 new ones: OpenStreetMap or Wikidata (per place).
T = json.load(open("scripts/data/ooty_team_sheet.json")); FILES.update(T["files"]); TEAM = {}
for r in T["rows"]:
    name = T["match"].get(r["place"], r["place"]); TEAM[name] = r
    if r["place"] in T["new"]:
        n = T["new"][r["place"]]
        S["places"].append({"key": n["loc_src"], "name": r["place"], "lat": n["lat"], "lng": n["lng"], "loc_src": n["loc_src"], "file": n.get("file"), "team_only": True, "cat": n["cat"]})
SRC_IMG = os.environ.get("OT_IMG", "")   # folder with the downloaded Commons files (only needed to (re)make the jpgs)
PHOTO = {p["name"]: p["file"] for p in S["places"] if p.get("file")}   # picked by eye; Commons files credited below
# No Wikipedia article: a plain line from the OpenStreetMap name and address only. Unverified.
NOTE = {"Pine Forest": "A pine forest on the Ooty–Gudalur road.",
        "Tea Museum": "The Tea Museum on the Ooty–Kotagiri road.",
        "Thread Garden": "Thread Garden on Lake Road, beside Ooty Lake."}
NOTE_ONLY = set()
CAT = {**{n: v["cat"] for n, v in T["new"].items()}, "Ooty Lake": "nature", "Government Botanical Garden": "nature", "Government Rose Garden": "nature", "Doddabetta": "nature",
       "St. Stephen's Church, Udhagamandalam": "spiritual", "The Fernhills Palace, Ooty": "heritage", "Stone House, Ooty": "heritage",
       "Kamaraj Sagar Dam": "nature", "Kalhatty Falls": "nature", "Pykara": "nature", "Emerald Lake, Ooty": "nature", "Avalanche Lake, Nilgiris": "nature",
       "Nilgiri Mountain Railway": "heritage", "Sim's Park, Coonoor": "nature", "Dolphin's Nose, Coonoor": "nature", "Lamb's Rock": "nature",
       "Catherine Falls": "nature", "Needle Rock View Point": "nature", "Mukurthi National Park": "nature", "Mudumalai National Park": "nature",
       "Pine Forest": "nature", "Tea Museum": "experience", "Thread Garden": "experience"}
GRAD = {"heritage": "from-amber-300 to-rose-400", "spiritual": "from-orange-300 to-yellow-200", "nature": "from-emerald-500 to-lime-300", "experience": "from-orange-600 to-amber-200"}
slug = lambda s: "ot-" + re.sub(r"[^a-z0-9]+", "-", s.lower().replace("'", "")).strip("-")
def first_sentence(x):
    x = re.sub(r"\s*\((?:Tamil|IPA|pronounced|romanised|romanized|Rāmanātasvāmi)[^()]*(?:\([^()]*\)[^()]*)*\)", "", x or "").replace("  ", " ").strip()
    s = re.split(r"(?<!\bSt\.)(?<!\bDr\.)(?<!\b[A-Z]\.)(?<=[a-z0-9\)]\.)\s+(?=[A-Z])", x)[0]
    return s if len(s) <= 240 else s[:237].rsplit(" ", 1)[0] + "…"
C0 = (11.4086, 76.6939)
dist = lambda p: ((p["lat"] - C0[0]) ** 2 * 111 ** 2 + (p["lng"] - C0[1]) ** 2 * 109.7 ** 2) ** 0.5
credits_path = "src/data/img/places/credits.json"; credits = json.load(open(credits_path))
out = []
# Ordering only: the Botanical Garden first (the deck opens on it), then nearest to the town first.
for i, p in enumerate(sorted(S["places"], key=lambda p: (p["name"] != "Government Botanical Garden", dist(p)))):
    n = p["name"]; sid = slug(n); cat = CAT[n]; jpg = f"src/data/img/places/{sid}.jpg"
    if n in PHOTO:
        f = PHOTO[n]; meta = FILES[f]
        if SRC_IMG and not os.path.exists(jpg):
            im = ImageOps.exif_transpose(Image.open(os.path.join(SRC_IMG, os.path.basename(meta["local"])))).convert("RGB"); im.thumbnail((1100, 1100)); im.save(jpg, quality=82)
        artist = re.sub(r"\s*\(talk\)$", "", meta["artist"]).strip() or "Unknown author"
        artist = re.sub(r"\S+@\S+", "", artist).strip() or "Unknown author"   # no e-mail addresses in the app
        credits[sid] = {"credit": f"{artist} · {meta['licence']}", "link": meta["page"]}
    has_photo = os.path.exists(jpg)
    team = TEAM.get(n); wiki = p.get("wiki")
    desc = NOTE.get(n) if n in NOTE_ONLY or not p.get("extract") else first_sentence(p["extract"])
    if team and not p.get("extract") and n not in NOTE_ONLY: desc = team["why"].rstrip(".") + "."   # no Wikipedia article: the team's "why go"
    hidden = bool(team) and team["category"].startswith("Underrated")
    d = dist(p)
    out.append({
        "id": sid, "name": n, "region": "ooty", "category": cat, "collections": [cat],
        "lat": round(p["lat"], 6), "lng": round(p["lng"], 6), "location_approx": False, "location_source": p["loc_src"],
        "address": "Ooty" if d <= 4 else f"About {round(d)} km from Ooty",
        "short_desc": desc,
        "website": wiki or (team["source"] if team else p["loc_src"]),
        "website_label": "Read more · en.wikipedia.org" if wiki else ("Read more · " + urlparse(team["source"]).hostname.removeprefix("www.") if team else None) or ("Source · wikidata.org" if "wikidata" in p["loc_src"] else "Map · openstreetmap.org"), "website_kind": "source",
        "est_spend_inr": None, "tags": (["hidden-gem"] if hidden else ["popular"]) if team else [],
        "accessibility": {"wheelchair": "unknown", "step_free_entry": None, "seating": None, "shade": None, "effort": None},
        # Not a measured popularity or peace score: only the deck order above.
        "popularity_score": 80 - i, "peace_score": (8 if hidden else 4) if team else 5,
        "quiet_hours": "Not listed", "local_vouches": 0, "is_hidden_gem": hidden, "daily_exposure_cap": None,
        "etiquette_note": team["notes"] if team else None, "story": None, "header_gradient": GRAD[cat],
        "data_status": "unverified", "source_label": ("Yatra Pulse note · Wikipedia link" if n in NOTE_ONLY else "Wikipedia (CC BY-SA 4.0) · Wikidata") if wiki else "Yatra Pulse team list" if team else ("Wikidata · Yatra Pulse note" if "wikidata" in p["loc_src"] else "OpenStreetMap · Yatra Pulse note"), "updated_at": "2026-12-25",
        "photo": {**({"file": PHOTO[n]} if has_photo else {}), "titles": [unquote(wiki.rsplit("/", 1)[1]).replace("_", " ") if wiki else n, n],
                  "query": f"{n} Ooty", "match": [w for w in re.findall(r"[a-z]+", n.lower()) if len(w) > 3][:1]},
    })
json.dump(dict(sorted(credits.items())), open(credits_path, "w"), indent=1, ensure_ascii=False)
head = """// Ooty places (region pack "ooty"). Generated by scripts/build_ooty.py: do not edit by hand.
// Famous spots in and around Ooty, Coonoor and the Nilgiris, looked up 25 Dec 2026. Positions: Wikidata (CC0) or OpenStreetMap
// (© OpenStreetMap contributors, ODbL), named per place in location_source. short_desc: the opening of the place's Wikipedia
// article (CC BY-SA 4.0), or for spots with no article a plain note from the OpenStreetMap name (source_label says which).
// Photos: Wikimedia Commons, credited in img/places/credits.json. Spend, access, hours: not known.
// Team sheet (25 Dec 2026): 8 extra places, Popular / Underrated labels and practical notes ("Good to know").
// The Botanical Garden first, then nearest-first; not a measured score.
"""
open("src/data/ootyPlaces.js", "w").write(head + "export const places = " + json.dumps(out, indent=1, ensure_ascii=False) + "\n")
print(len(out), "places;", sum(1 for p in out if p["photo"].get("file")), "with photos")
