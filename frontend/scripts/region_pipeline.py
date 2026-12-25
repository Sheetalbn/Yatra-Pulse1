"""Region pipeline: finds a region's places from verified open sources and builds the app's data for it.

  python3 scripts/region_pipeline.py discover <region>   # Wikidata: places with an English Wikipedia article in the region's district
  python3 scripts/region_pipeline.py osm <region>        # OpenStreetMap: lesser-known spots that carry their own photo or description
  python3 scripts/region_pipeline.py enrich <region>     # Wikipedia openings + Commons photo licences (resumable)
  python3 scripts/region_pipeline.py photos <region>     # downloads the photos (resumable)
  python3 scripts/region_pipeline.py build <region>      # writes src/data/<id>Places.js, credits, the region pack, src/regions/generated.js
  python3 scripts/region_pipeline.py all <region>        # every step in order

Sources and rules (the same ones the hand-built regions follow):
- Places: Wikidata (CC0), items in India within the region's radius (none whose description names another state), with an
  English Wikipedia article and a sightseeing kind (temple, fort, beach, falls, museum ...). OpenStreetMap (ODbL) adds named viewpoints, falls and
  attractions that have no Wikipedia article (at most 8, those with a photo or description first): labelled lesser-known.
- Text: the opening sentence of the Wikipedia article (CC BY-SA 4.0), or the OpenStreetMap description tag, or for a
  spot with neither only what its map tags say ("A viewpoint near Yercaud, marked on OpenStreetMap."). Nothing is guessed. Spend, hours, access and ratings stay unknown ("Not known").
- Photos: Wikimedia Commons only, licences CC0 / public domain / CC BY / CC BY-SA, credited per file. Maps, plans, logos,
  drawings and SVGs are skipped by name; scripts/review/<id>.json drops a place or rejects a photo after a look at
  scripts/cache/<id>/sheet.jpg (kept in Git, so a re-run keeps the decisions).
- Team sheet (optional, scripts/data/<id>_team_sheet.json, from the team's research spreadsheet): Popular / Underrated labels and
  practical notes for places already found, places it adds (positioned from OpenStreetMap, text = the sheet's line, labelled
  "Yatra Pulse team list"), photos picked by eye, and the rows left out with the reason (no map position, a road, ...).
- Order: places covered by more Wikipedia languages first (a public, checkable measure), lesser-known spots after.
Network etiquette: one request at a time, a real contact in the User-Agent, back-off on 429, batched API calls."""
import html, json, math, os, re, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))           # frontend/
REGIONS = os.environ.get("YP_REGIONS_DIR") or os.path.join(os.path.dirname(ROOT), "regions")
UA = "YatraPulse/1.0 (https://github.com/Sheetalbn/Yatra-Pulse1) region-pipeline"
CFG = {  # radius in km around the pack's map centre; district = Wikidata label of the district the places must be in
    "chennai": {"radius": 22, "district": "Chennai district", "max": 30, "prefix": "ch", "osm": False},  # city map tags are too noisy
    "thanjavur": {"radius": 18, "district": "Thanjavur district", "max": 25, "prefix": "tj", "kind_cap": 14},
    "coimbatore": {"radius": 35, "district": "Coimbatore district", "max": 25, "prefix": "cb"},
    "yercaud": {"radius": 14, "district": "Salem district", "max": 25, "prefix": "yc"},
    "courtallam": {"radius": 12, "district": "Tenkasi district", "max": 25, "prefix": "ct"},
}
KINDS = {  # kind keyword in the Wikidata class label or description -> app category
    "temple": "spiritual", "church": "spiritual", "cathedral": "spiritual", "basilica": "spiritual", "mosque": "spiritual", "dargah": "spiritual",
    "shrine": "spiritual", "gurdwara": "spiritual", "monastery": "spiritual", "museum": "heritage", "palace": "heritage", "fort": "heritage",
    "memorial": "heritage", "monument": "heritage", "mausoleum": "heritage", "tomb": "heritage", "lighthouse": "heritage", "gallery": "heritage",
    "archaeological": "heritage", "heritage": "heritage", "statue": "heritage", "library": "heritage", "observatory": "heritage", "planetarium": "heritage",
    "beach": "beach", "lake": "nature", "waterfall": "nature", "falls": "nature", "park": "nature", "garden": "nature", "zoo": "nature",
    "viewpoint": "nature", "peak": "nature", "hill": "nature", "mountain": "nature", "dam": "nature", "reservoir": "nature", "cave": "nature",
    "sanctuary": "nature", "forest": "nature", "aquarium": "experience", "amusement": "experience", "tourist attraction": "experience",
}
NOT_SIGHTS = ("school", "college", "university", "station", "hospital", "company", "office", "stadium", "constituency", "district", "taluk",
              "ward", "neighbourhood", "neighborhood", "village", "town", "city", "suburb", "hotel", "court", "bank", "road", "street",
              "airport", "port", "institute", "organization", "organisation", "diocese", "parish", "cemetery", "theatre", "cinema", "mall",
              "residential", "headquarters", "building in", "ministry", "secretariat", "assembly",
              "it park", "tech park", "software", "diocese", "mountain pass", "hotel chain", "hotel company")
GRAD = {"heritage": "from-amber-300 to-rose-400", "spiritual": "from-orange-300 to-yellow-200", "nature": "from-emerald-500 to-lime-300",
        "beach": "from-sky-500 to-amber-300", "experience": "from-orange-600 to-amber-200"}
OTHER_STATE = re.compile(r"\b(Kerala|Karnataka|Andhra|Puducherry|Sri Lanka)\b")
GENERIC = re.compile(r"^(the )?(view ?point|viewpoint|valley view|sunset point|sunrise point|cave|caves|waterfalls?|falls|temple|park|attraction|tourist spot|selfie point)s?$", re.I)
FREE_LICENCE = re.compile(r"^(CC0|CC BY(-SA)? [\d.]+|Public domain)$", re.I)
NOT_A_PHOTO = re.compile(r"\b(map|plan|logo|seal|emblem|diagram|locator|location|sketch|drawing|coat of arms|flag|stamp|svg)\b|\.(svg|gif|tiff?)$", re.I)


def cache(rid, name=None):
    d = os.path.join(ROOT, "scripts", "cache", rid); os.makedirs(d, exist_ok=True)
    return os.path.join(d, name) if name else d


def load(path, default=None):
    return json.load(open(path)) if os.path.exists(path) else default


def save(path, data):
    json.dump(data, open(path, "w"), indent=1, ensure_ascii=False)


def get(url, data=None, raw=False, tries=6):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, "Accept": "application/json"})
            body = urllib.request.urlopen(req, timeout=90).read()
            return body if raw else json.loads(body)
        except Exception as e:  # 429 / busy / network: back off and retry
            print("  retry", getattr(e, "code", e), url[:80], flush=True); time.sleep(min(60, 8 * (i + 1)))
    raise SystemExit("gave up on " + url[:120])


def pack(rid):
    return json.load(open(os.path.join(REGIONS, rid, "region.json")))


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * math.cos(math.radians(a[0])))


def in_state(lat, lng):
    """State of a point, from OpenStreetMap's reverse geocoder (Nominatim; at most one request a second)."""
    time.sleep(1.1)
    r = get("https://nominatim.openstreetmap.org/reverse?" + urllib.parse.urlencode({"lat": lat, "lon": lng, "format": "json", "zoom": 5}), tries=3)
    return (r.get("address") or {}).get("state")


def kind_of(text):
    t = text.lower()
    if any(w in t for w in NOT_SIGHTS) and not any(k in t for k in ("temple", "fort", "palace", "museum", "beach", "falls", "church", "lake")):
        return None
    for k, cat in KINDS.items():
        if k in t: return cat
    return None


# ---------------------------------------------------------------- discover (Wikidata)
def discover(rid):
    c = CFG[rid]; ctr = pack(rid)["map"]["center"]
    q = """SELECT ?item ?itemLabel ?itemDescription ?coord ?image ?article ?links (GROUP_CONCAT(DISTINCT ?tl; separator=", ") AS ?types) WHERE {
      SERVICE wikibase:around { ?item wdt:P625 ?coord . bd:serviceParam wikibase:center "Point(%f %f)"^^geo:wktLiteral . bd:serviceParam wikibase:radius "%d" . }
      ?item wdt:P17 wd:Q668 .
      ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> .
      ?item wikibase:sitelinks ?links .
      OPTIONAL { ?item wdt:P18 ?image }
      OPTIONAL { ?item wdt:P31 ?type . ?type rdfs:label ?tl . FILTER(LANG(?tl) = "en") }
      SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
    } GROUP BY ?item ?itemLabel ?itemDescription ?coord ?image ?article ?links""" % (ctr["lng"], ctr["lat"], c["radius"])
    r = get("https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": q, "format": "json"}))
    seen = {}
    for b in r["results"]["bindings"]:
        qid = b["item"]["value"].rsplit("/", 1)[1]
        if qid in seen: continue
        types, desc = b.get("types", {}).get("value", ""), b.get("itemDescription", {}).get("value", "")
        cat = kind_of(types) or kind_of(desc)
        if not cat or OTHER_STATE.search(desc): continue
        lng, lat = map(float, b["coord"]["value"][6:-1].split())
        seen[qid] = {"key": qid, "name": b["itemLabel"]["value"], "lat": lat, "lng": lng, "cat": cat, "types": types, "wd_desc": desc,
                     "links": int(b["links"]["value"]), "article": b["article"]["value"],
                     "image": urllib.parse.unquote(b["image"]["value"].rsplit("/", 1)[1]) if b.get("image") else None,
                     "loc_src": "https://www.wikidata.org/wiki/" + qid, "dist": round(km((lat, lng), (ctr["lat"], ctr["lng"])), 1)}
    rows, per_kind = [], {}
    for p in sorted(seen.values(), key=lambda p: -p["links"]):   # most-covered first; at most kind_cap (default 6) of one kind
        k = next((w for w in KINDS if w in (p["types"] + " " + p["wd_desc"]).lower()), p["cat"])
        if per_kind.get(k, 0) >= c.get("kind_cap", 6) or len(rows) >= c["max"]: continue
        per_kind[k] = per_kind.get(k, 0) + 1; rows.append(p)
    save(cache(rid, "discover.json"), rows); print(rid, "discover:", len(seen), "sights,", len(rows), "kept")


# ---------------------------------------------------------------- osm (OpenStreetMap, lesser-known spots)
def osm(rid):
    c = CFG[rid]; ctr = pack(rid)["map"]["center"]; rad = int(c["radius"] * 1000)
    if not c.get("osm", True): save(cache(rid, "osm.json"), []); print(rid, "osm: off for this region"); return
    q = "[out:json][timeout:60];(" + "".join(
        f'nwr(around:{rad},{ctr["lat"]},{ctr["lng"]})[{t}][name][!wikidata][!wikipedia];' for t in
        ('tourism~"^(viewpoint|attraction)$"', 'natural="waterfall"', 'waterway="waterfall"')) + ");out center tags;"
    r = None
    for host in ("https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"):
        try: r = get(host, data=urllib.parse.urlencode({"data": q}).encode(), tries=2); break
        except SystemExit: continue
    if r is None: print(rid, "osm: Overpass unavailable, skipped"); save(cache(rid, "osm.json"), []); return
    rows, P = [], pack(rid)
    for e in r["elements"]:
        t = e.get("tags", {}); cen = e.get("center", e); name = t.get("name:en") or t.get("name")
        if not name or not re.match(r"[A-Z]", name) or GENERIC.match(name.strip()): continue
        img = t.get("wikimedia_commons", ""); water = t.get("natural") == "waterfall" or t.get("waterway") == "waterfall"
        if not (water or t.get("tourism") == "viewpoint" or img.startswith("File:") or t.get("description")): continue  # a bare "attraction" tag is too loose
        what = "A waterfall" if water else "A viewpoint" if t.get("tourism") == "viewpoint" else "A local sight"
        d = km((cen["lat"], cen["lon"]), (ctr["lat"], ctr["lng"]))
        # Text: the map's own description tag, else only what the tags say (kind + place), marked as a map note.
        note = (t.get("description") or "").strip() or f"{what} {'in' if d <= 4 else 'near'} {P['name']}, marked on OpenStreetMap."
        rows.append({"key": f'{e["type"]}/{e["id"]}', "name": name, "lat": cen["lat"], "lng": cen["lon"],
                     "cat": "nature" if water or t.get("tourism") == "viewpoint" else "experience", "osm_desc": note,
                     "image": img[5:] if img.startswith("File:") else None, "lesser_known": True,
                     "rank": (not img.startswith("File:"), not t.get("description"), not (water or t.get("tourism") == "viewpoint"), d),
                     "loc_src": f'https://www.openstreetmap.org/{e["type"]}/{e["id"]}', "dist": round(d, 1)})
    names = set(); keep = []
    for x in sorted(rows, key=lambda x: x["rank"]):   # photo first, then description, then viewpoints/falls, then nearest; at most 8
        k = re.sub(r"[^a-z]", "", x["name"].lower())
        if k in names or len(keep) >= 8: continue
        if in_state(x["lat"], x["lng"]) != "Tamil Nadu": continue   # border regions: a spot across the state line is not this region's
        names.add(k); x.pop("rank"); keep.append(x)
    rows = keep
    save(cache(rid, "osm.json"), rows); print(rid, "osm:", len(rows), "lesser-known spots")


# ---------------------------------------------------------------- enrich (Wikipedia + Commons)
def enrich(rid):
    rows = load(cache(rid, "discover.json"), []) + load(cache(rid, "osm.json"), [])
    out = load(cache(rid, "enrich.json"), {"extracts": {}, "pageimages": {}, "files": {}})
    titles = [urllib.parse.unquote(p["article"].rsplit("/", 1)[1]).replace("_", " ") for p in rows if p.get("article")]
    todo = [t for t in titles if t not in out["extracts"]]
    for i in range(0, len(todo), 20):
        chunk = todo[i:i + 20]
        r = get("https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode({"action": "query", "format": "json", "prop": "extracts|pageimages",
                "exintro": 1, "explaintext": 1, "exsentences": 2, "exlimit": 20, "piprop": "name", "pilimit": 20, "redirects": 1, "titles": "|".join(chunk)}))
        red = {}
        for n in r["query"].get("normalized", []) + r["query"].get("redirects", []): red[n["from"]] = n["to"]
        pages = {p["title"]: p for p in r["query"]["pages"].values()}
        for t in chunk:
            pg = pages.get(red.get(red.get(t, t), red.get(t, t)), {})
            out["extracts"][t] = pg.get("extract"); out["pageimages"][t] = pg.get("pageimage")
        save(cache(rid, "enrich.json"), out); time.sleep(1)
    files = set()
    for p in rows:
        if p.get("image"): files.add(p["image"])
        t = urllib.parse.unquote(p["article"].rsplit("/", 1)[1]).replace("_", " ") if p.get("article") else None
        if t and out["pageimages"].get(t): files.add(out["pageimages"][t].replace("_", " "))
    todo = sorted(f for f in files if f not in out["files"])
    for i in range(0, len(todo), 40):
        r = get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({"action": "query", "format": "json", "prop": "imageinfo",
                "iiprop": "url|extmetadata", "iiurlwidth": 1100, "titles": "|".join("File:" + f for f in todo[i:i + 40])}))
        norm = {n["to"]: n["from"] for n in r["query"].get("normalized", [])}
        for pg in r["query"]["pages"].values():
            f = norm.get(pg["title"], pg["title"])[5:]
            if "imageinfo" not in pg: out["files"][f] = None; continue
            ii = pg["imageinfo"][0]; em = ii.get("extmetadata", {})
            artist = re.sub(r"<[^>]+>", "", html.unescape(em.get("Artist", {}).get("value", ""))).strip()
            artist = re.sub(r"^This Photo was taken by ([^.]+)\..*$", r"\1", artist, flags=re.S)
            artist = re.sub(r"^No machine-readable author provided\. (\S+?)(~\w+)? assumed.*$", r"\1", artist, flags=re.S)
            artist = re.sub(r"\s*\(talk\)$", "", re.sub(r"\S+@\S+", "", artist)).strip()[:80]
            out["files"][f] = {"licence": em.get("LicenseShortName", {}).get("value", ""), "artist": artist,
                               "thumb": ii.get("thumburl"), "page": ii["descriptionurl"]}
        save(cache(rid, "enrich.json"), out); time.sleep(1)
    print(rid, "enrich:", sum(1 for v in out["extracts"].values() if v), "openings,", sum(1 for v in out["files"].values() if v), "photo files")


def pick_photo(p, E):
    """The place's own photo (Wikidata P18 / OSM tag), else the article's lead image; free licence and a real photo only."""
    t = urllib.parse.unquote(p["article"].rsplit("/", 1)[1]).replace("_", " ") if p.get("article") else None
    for f in [p.get("image"), (E["pageimages"].get(t) or "").replace("_", " ") if t else None]:
        m = E["files"].get(f) if f else None
        if m and m.get("thumb") and FREE_LICENCE.match(m["licence"]) and not NOT_A_PHOTO.search(f): return f, m
    return None, None


def slug(prefix, s):
    return prefix + "-" + re.sub(r"[^a-z0-9]+", "-", re.sub(r"\(.*?\)", "", s).lower().replace("'", "").replace("’", "")).strip("-")


# ---------------------------------------------------------------- photos
def photos(rid, budget=150):
    rows = load(cache(rid, "discover.json"), []) + load(cache(rid, "osm.json"), []); E = load(cache(rid, "enrich.json"))
    d = cache(rid, "img"); os.makedirs(d, exist_ok=True); t0 = time.time()
    for p in rows:
        f, m = pick_photo(p, E)
        out = os.path.join(d, slug(CFG[rid]["prefix"], p["name"]) + ".jpg")
        if not f or os.path.exists(out): continue
        if time.time() - t0 > budget: print("  paused (time budget): run photos again"); return
        open(out, "wb").write(get(m["thumb"], raw=True)); time.sleep(1)
    print(rid, "photos: done")


def first_sentence(x):
    x = re.sub(r"\s*\((?:Tamil|IPA|pronounced|romanised|romanized|Sanskrit|lit\.)[^()]*(?:\([^()]*\)[^()]*)*\)", "", x or "").replace("  ", " ").strip()
    s = re.split(r"(?<!\bSt\.)(?<!\bDr\.)(?<!\bMt\.)(?<!\b[A-Z]\.)(?<=[a-z0-9\)]\.)\s+(?=[A-Z])", x)[0]
    if re.search(r"\b(St|Dr|Mt)\.$", s) or len(s) < 25: return None   # cut at an abbreviation, or too thin to show
    return s if len(s) <= 240 else s[:237].rsplit(" ", 1)[0] + "…"


# ---------------------------------------------------------------- build
def build(rid):
    from PIL import Image, ImageOps, ImageDraw
    c = CFG[rid]; P = pack(rid); ctr = (P["map"]["center"]["lat"], P["map"]["center"]["lng"]); E = load(cache(rid, "enrich.json"))
    review = load(os.path.join(ROOT, "scripts", "review", rid + ".json"), {"reject_photo": [], "drop": []})
    rows = load(cache(rid, "discover.json"), []) + load(cache(rid, "osm.json"), [])
    credits_path = os.path.join(ROOT, "src/data/img/places/credits.json"); credits = json.load(open(credits_path))
    out, seen_names, thumbs = [], set(), []
    # the team's research sheet, if there is one (scripts/data/<id>_team_sheet.json): a Popular / Underrated label and a practical note
    # for places already here, and the places it adds (position from OpenStreetMap, text = the sheet's line, photo picked by eye)
    team_p = os.path.join(ROOT, "scripts", "data", rid + "_team_sheet.json"); T = load(team_p, None); TEAM = {}
    if T:
        for r in T["rows"]:
            if r["place"] in T["match"]: TEAM.setdefault(T["match"][r["place"]], r)
            elif r["place"] in T["new"]:
                n = T["new"][r["place"]]; TEAM[n["name"]] = r
                rows.append({"name": n["name"], "lat": n["lat"], "lng": n["lng"], "loc_src": n["loc_src"], "cat": n["cat"], "team_file": n.get("file"), "team_added": True, "team_text": n.get("text"), "team_article": n.get("article"),
                             "dist": km((n["lat"], n["lng"]), ctr), "lesser_known": r["category"].startswith("Underrated")})
    rows.sort(key=lambda p: (bool(p.get("lesser_known")), -p.get("links", 0), p["dist"]))
    for p in rows:
        sid = slug(c["prefix"], p["name"])
        if sid in seen_names or sid in review["drop"]: continue
        t = urllib.parse.unquote(p["article"].rsplit("/", 1)[1]).replace("_", " ") if p.get("article") else None
        team = TEAM.get(p["name"])
        desc = first_sentence(E["extracts"].get(t)) if t else (p.get("osm_desc") or "").strip() or None
        if p.get("team_added"): desc = p.get("team_text") or team["why"].rstrip(".") + "."   # Wikipedia opening if the sheet's place has an article        # added by the team's sheet: its own line, marked as such
        if not desc: continue                                      # nothing verified to say: leave it out
        seen_names.add(sid)
        tf = p.get("team_file") or (T or {}).get("photos", {}).get(p["name"]) if not (p.get("team_added") and not p.get("team_file")) else None    # photo picked by eye from the team sheet's file list
        f, m = (tf, T["files"][tf]) if tf else pick_photo(p, E); src_img = os.path.join(cache(rid, "img"), sid + ".jpg"); jpg = os.path.join(ROOT, "src/data/img/places", sid + ".jpg")
        try:
            im = ImageOps.exif_transpose(Image.open(src_img)).convert("RGB") if f and sid not in review["reject_photo"] and os.path.exists(src_img) else None
        except Exception:   # a broken or partial download: no photo for this place (delete it from cache/img and run photos again)
            im = None
        if im is not None:
            im.thumbnail((1100, 1100)); im.save(jpg, quality=82)
            credits[sid] = {"credit": f"{m['artist'] or 'Unknown author'} · {m['licence']}", "link": m["page"]}
            th = im.copy(); th.thumbnail((240, 170)); thumbs.append((sid, th))
        elif os.path.exists(jpg):
            os.remove(jpg); credits.pop(sid, None)
        has = os.path.exists(jpg); lk = team["category"].startswith("Underrated") if team else bool(p.get("lesser_known")); d = km((p["lat"], p["lng"]), ctr)
        added = bool(p.get("team_added"))
        out.append({
            "id": sid, "name": p["name"], "region": rid, "category": p["cat"], "collections": [p["cat"]],
            "lat": round(p["lat"], 6), "lng": round(p["lng"], 6), "location_approx": False, "location_source": p["loc_src"],
            "address": P["name"] if d <= 4 else f"About {round(d)} km from {P['name']}",
            "short_desc": desc, "website": (p.get("team_article") or team.get("source") or p["loc_src"]) if added else p.get("article") or p["loc_src"],
            "website_label": ("Read more · " + urllib.parse.urlparse(p.get("team_article") or team.get("source") or p["loc_src"]).hostname.removeprefix("www.")) if added else "Read more · en.wikipedia.org" if p.get("article") else "Map · openstreetmap.org", "website_kind": "source",
            "est_spend_inr": None, "tags": (["hidden-gem"] if lk else ["popular"] if team["category"].startswith("Popular") else []) if team else ["hidden-gem"] if lk else [],
            "accessibility": {"wheelchair": "unknown", "step_free_entry": None, "seating": None, "shade": None, "effort": None},
            "popularity_score": 80 - len(out), "peace_score": 8 if lk else 4,
            "quiet_hours": "Not listed", "local_vouches": 0, "is_hidden_gem": lk, "daily_exposure_cap": None,
            "etiquette_note": team["notes"] if team else None, "story": None, "header_gradient": GRAD[p["cat"]],
            "data_status": "unverified", "source_label": ("Wikipedia (CC BY-SA 4.0) · Yatra Pulse team list" if p.get("team_article") else "Yatra Pulse team list") if added else "OpenStreetMap · lesser-known" if p.get("lesser_known") else "Wikipedia (CC BY-SA 4.0) · Wikidata",
            "updated_at": time.strftime("%Y-%m-%d"),
            "photo": {**({"file": f} if has else {}), "titles": [t or p["name"], p["name"]], "query": f"{p['name']} {P['name']}",
                      "match": [w for w in re.findall(r"[a-z]+", p["name"].lower()) if len(w) > 3][:1]},
        })
    for sid in review["drop"]:   # a dropped place leaves no photo or credit behind
        j = os.path.join(ROOT, "src/data/img/places", sid + ".jpg")
        if os.path.exists(j): os.remove(j)
        credits.pop(sid, None)
    json.dump(dict(sorted(credits.items())), open(credits_path, "w"), indent=1, ensure_ascii=False)
    head = f"""// {P['name']} places (region pack "{rid}"). Generated by scripts/region_pipeline.py on {time.strftime('%d %b %Y')}: do not edit by hand.
// Places: Wikidata (CC0), in {c['district']}, each with an English Wikipedia article; plus lesser-known OpenStreetMap spots (ODbL)
// that carry their own photo or description. short_desc: the opening of the Wikipedia article (CC BY-SA 4.0) or the OSM description.
// Photos: Wikimedia Commons (free licences only), credited in img/places/credits.json. Spend, access, hours, ratings: not known.
// Order: places covered by more Wikipedia languages first, lesser-known spots after; not a measured popularity score.
""" + (f"""// Team sheet (scripts/data/{rid}_team_sheet.json): Popular / Underrated labels and notes ("Good to know"); {len(T['new'])} places added from it,
// positioned from OpenStreetMap, text = the sheet's line ("Yatra Pulse team list"). Left out, with reasons: see not_added there.
""" if T else "")
    js = os.path.join(ROOT, f"src/data/{rid}Places.js")
    open(js, "w").write(head + "export const places = " + json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    # region pack: live, places available, map window that holds every place
    lats = [p["lat"] for p in out] + [ctr[0]]; lngs = [p["lng"] for p in out] + [ctr[1]]
    S, N, W, Ea = round(min(lats) - 0.03, 3), round(max(lats) + 0.03, 3), round(min(lngs) - 0.03, 3), round(max(lngs) + 0.03, 3)
    P.update(pack_version=time.strftime("%Y.%m.%d"), status="live")
    P["map"]["bounds"] = [[S, W], [N, Ea]]; P["map"]["search_rect"] = {"west": W, "south": S, "east": Ea, "north": N}
    P["map"]["provenance"]["note"] = "Centre is Wikidata's coordinate (P625). The map area is a viewing window around the places, not an official boundary."
    P["transport"] = {"status": "not_known", "provenance": {"source": None, "source_url": None, "as_of": time.strftime("%Y-%m-%d"),
                      "verification": "not_known", "licence": None, "note": f"No ride, bus or auto prices collected for {P['name']} yet: the app shows no estimates."}}
    P["datasets"]["places"] = {"status": "available", "location": f"frontend:src/data/{rid}Places.js#places", "provenance": {
        "source": "Wikidata and OpenStreetMap (places, positions); Wikipedia (descriptions); Wikimedia Commons (photos)", "source_url": "https://www.wikidata.org/",
        "as_of": time.strftime("%Y-%m-%d"), "verification": "unverified", "licence": "Wikidata CC0; OpenStreetMap ODbL; Wikipedia text CC BY-SA 4.0; photos credited per file",
        "note": f"{len(out)} places from scripts/region_pipeline.py. Each place links its source. Spend, access, hours and ratings are not known."}}
    json.dump(P, open(os.path.join(REGIONS, rid, "region.json"), "w"), indent=2, ensure_ascii=False); open(os.path.join(REGIONS, rid, "region.json"), "a").write("\n")
    idx_p = os.path.join(REGIONS, "index.json"); idx = json.load(open(idx_p))
    for e in idx["regions"]:
        if e["id"] == rid: e["status"] = "live"; e["pack_version"] = P["pack_version"]
    json.dump(idx, open(idx_p, "w"), indent=2, ensure_ascii=False); open(idx_p, "a").write("\n")
    write_generated()
    if thumbs:  # contact sheet for a quick look: anything wrong goes into scripts/review/<id>.json and build runs again
        cols = 6; sheet = Image.new("RGB", (240 * cols, 190 * math.ceil(len(thumbs) / cols)), "white"); dr = ImageDraw.Draw(sheet)
        for i, (sid, th) in enumerate(thumbs):
            x, y = (i % cols) * 240, (i // cols) * 190; sheet.paste(th, (x, y)); dr.text((x + 2, y + 174), sid[:38], fill="black")
        sheet.save(cache(rid, "sheet.jpg"), quality=80)
    print(rid, "build:", len(out), "places,", sum(1 for p in out if p["photo"].get("file")), "with photos,", sum(p["is_hidden_gem"] for p in out), "lesser-known")


def write_generated():
    ids = sorted(r for r in CFG if os.path.exists(os.path.join(ROOT, f"src/data/{r}Places.js")))
    lines = ["// Regions built by scripts/region_pipeline.py (regenerated on every build: do not edit by hand)."]
    lines += [f"import {{ places as {r} }} from '../data/{r}Places.js'" for r in ids]
    lines += ["", "export const GENERATED = { " + ", ".join(ids) + " }", ""]
    open(os.path.join(ROOT, "src/regions/generated.js"), "w").write("\n".join(lines))


if __name__ == "__main__":
    step, rid = sys.argv[1], sys.argv[2]
    if rid not in CFG: raise SystemExit("unknown region: " + rid + " (known: " + ", ".join(CFG) + ")")
    steps = {"discover": discover, "osm": osm, "enrich": enrich, "photos": photos, "build": build}
    for s in (list(steps) if step == "all" else [step]): steps[s](rid)
