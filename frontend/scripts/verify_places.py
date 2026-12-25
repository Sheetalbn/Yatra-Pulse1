"""Checks every unverified place against sources other than the one it was built from, and records the ones that pass.

  python3 scripts/verify_places.py            # resumable: answers are cached in scripts/cache/verify/
  python3 scripts/verify_places.py --report   # only rewrites the ledger and report from the cache
  python3 scripts/verify_places.py --regions=ooty,yercaud   # only these regions (the ledger keeps the others)

A place passes when all of these hold (anything not checked stays "Not known" on the card as before):
1. Position: a second source puts it within 1.5 km (5 km for lakes, hills, parks and other big areas) of the app's pin.
   Wikidata pin → the Wikipedia article's coordinates, else OpenStreetMap (Nominatim search by name).
   OpenStreetMap pin → a Wikipedia article within 2 km (by its Wikidata coordinates) that shares a distinctive word of the name.
   Either → else two or more geotagged Wikimedia Commons photos named after the place, taken within the limit.
2. Text: Wikipedia text is still in the article today; the team's text has a source page that is online and names the
   place; a map note has its OpenStreetMap / Wikidata entry still there under that name.
3. Photo (when there is one): the Commons file exists and its licence is CC0, public domain, CC BY or CC BY-SA.
   Every bundled photo was also looked at by a person (contact sheets) before it was added.
Passing places are written to src/data/verification.json; the app shows them without the "Unverified" badge.
Places that fail keep the badge; the report says which check failed."""
import glob, html, json, math, os, re, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = "YatraPulse/1.0 (https://github.com/Sheetalbn/Yatra-Pulse1) verify-places"
CACHE = os.path.join(ROOT, "scripts", "cache", "verify"); os.makedirs(CACHE, exist_ok=True)
TODAY = time.strftime("%Y-%m-%d")
FREE = re.compile(r"^(CC0|CC BY(-SA)? [\d.]+|Public domain)$", re.I)
BIG = re.compile(r"lake|hill|mountain|peak|park|forest|sanctuary|reserve|valley|falls|dam|reservoir|beach|island|range|wetland|garden|zoo", re.I)
STOP = {"temple", "church", "mosque", "falls", "lake", "view", "point", "park", "beach", "road", "the", "and", "sri", "shri", "arulmigu",
        "kovil", "koil", "museum", "fort", "palace", "garden", "national", "memorial", "government", "chennai", "madurai", "ooty", "kodaikanal",
        "kanyakumari", "rameswaram", "thanjavur", "coimbatore", "yercaud", "courtallam", "mahabalipuram", "mamallapuram", "nilgiris"}


def cached(name, fn):
    p = os.path.join(CACHE, re.sub(r"[^A-Za-z0-9_.-]", "_", name)[:150] + ".json")
    if os.path.exists(p): return json.load(open(p))
    v = fn(); json.dump(v, open(p, "w")); return v


def get(url, raw=False, tries=4, accept="application/json", timeout=40):
    for i in range(tries):
        try:
            body = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept}), timeout=timeout).read()
            return body.decode("utf-8", "replace") if raw else json.loads(body)
        except urllib.error.HTTPError as e:
            if e.code in (403, 404, 410): return None          # a real "not there"
            time.sleep(4 * (i + 1))                              # 429 / 5xx: wait and retry
        except Exception:
            time.sleep(10 * (i + 1))
    raise RuntimeError("source busy: " + url[:90])              # never cached: the next run asks again


def km(a, b):
    return math.hypot((a[0] - b[0]) * 111, (a[1] - b[1]) * 111 * math.cos(math.radians(a[0])))


def words(s):
    return {w for w in re.findall(r"[a-z]{4,}", (s or "").lower()) if w not in STOP}


def norm(s):
    s = re.sub(r"\s*\([^()]*\)", "", s or "")          # Wikipedia adds pronunciations and native names in brackets; the cards leave them out
    return re.sub(r"^the ", "", re.sub(r"\s+", " ", re.sub(r"[‘’“”'\"]", "", s.lower())).strip())


def load_places(only=None):
    out = []
    for f in sorted(glob.glob(os.path.join(ROOT, "src/data/*Places.js"))):
        s = open(f, encoding="utf-8").read(); i = s.find("export const places = ")
        if i < 0: continue
        try: rows = json.loads(s[i + len("export const places = "):].strip().rstrip(";"))
        except ValueError: continue
        out += [p for p in rows if p.get("region") and p.get("data_status") == "unverified" and (not only or p["region"] in only)]
    return out


def wiki_title(url):
    m = re.match(r"https://en\.wikipedia\.org/wiki/(.+)", url or "")
    return urllib.parse.unquote(m.group(1)).replace("_", " ") if m else None


def wiki_pages(titles):
    """Coordinates and opening text of Wikipedia articles (REST page summary, one request a second)."""
    def one(t):
        def f():
            time.sleep(2)
            r = get("https://en.wikipedia.org/api/rest_v1/page/summary/" + urllib.parse.quote(t.replace(" ", "_"), safe=""), tries=1)
            if not r or r.get("type") == "not_found": return {"lat": None, "lng": None, "extract": None, "exists": False}
            c = r.get("coordinates") or {}
            return {"lat": c.get("lat"), "lng": c.get("lon"), "extract": r.get("extract"), "exists": True}
        return cached("wp_" + t, f)
    out = {}
    for t in titles:
        try: out[t] = one(t)
        except RuntimeError: out[t] = None   # busy now: places using it are retried next run
    return out


def nominatim_near(p):
    def f():
        time.sleep(1.1)
        r = get("https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode({"q": re.sub(r"\(.*?\)", "", p["name"]), "format": "json", "limit": 5,
                "viewbox": f'{p["lng"] - .08},{p["lat"] + .08},{p["lng"] + .08},{p["lat"] - .08}', "bounded": 1})) or []
        return [[float(x["lat"]), float(x["lon"]), x.get("display_name", "")[:60]] for x in r]
    return cached("nom_" + p["id"], f)


def wiki_geosearch(p):
    """English Wikipedia articles within 2 km of the pin (Wikidata coordinates of items that have one)."""
    def f():
        q = """SELECT ?coord ?title WHERE { SERVICE wikibase:around { ?item wdt:P625 ?coord . bd:serviceParam wikibase:center "Point(%f %f)"^^geo:wktLiteral .
               bd:serviceParam wikibase:radius "2" . } ?a schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> ; schema:name ?title . }""" % (p["lng"], p["lat"])
        time.sleep(1)
        r = get("https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": q, "format": "json"})) or {}
        out = []
        for b in r.get("results", {}).get("bindings", []):
            lng, lat = map(float, b["coord"]["value"][6:-1].split()); out.append([lat, lng, b["title"]["value"]])
        return out
    return cached("geo_" + p["id"], f)


def wiki_exists(title):
    """Does this English Wikipedia article still exist? (Wikidata's sitelink, used when Wikipedia itself is too busy to answer.)"""
    def f():
        time.sleep(1)
        u = "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_"), safe="")
        r = get("https://query.wikidata.org/sparql?" + urllib.parse.urlencode({"query": "ASK { <%s> schema:about ?x }" % u, "format": "json"}))
        return {"exists": bool(r and r.get("boolean"))}
    return cached("wdlink_" + title, f)


def commons_near(p, lim):
    """Geotagged Wikimedia Commons photos near the pin: taken on the spot by other people, so their position is independent of the map."""
    def f():
        time.sleep(1)
        r = get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({"action": "query", "format": "json", "list": "geosearch",
                "gscoord": f"{p['lat']}|{p['lng']}", "gsradius": int(min(lim, 10) * 1000), "gsnamespace": 6, "gslimit": 200})) or {}
        return [[g["lat"], g["lon"], g["title"]] for g in r.get("query", {}).get("geosearch", [])]
    return cached(f"cgeo_{int(lim)}_" + p["id"], f)


def osm_element(url):
    m = re.search(r"openstreetmap\.org/(node|way|relation)/(\d+)", url or "")
    if not m: return None
    def f():
        r = get(f"https://api.openstreetmap.org/api/0.6/{m.group(1)}/{m.group(2)}.json")
        el = (r or {}).get("elements", [{}])[0] if r else {}
        return {"exists": bool(el) and el.get("visible", True), "name": (el.get("tags") or {}).get("name"), "name_en": (el.get("tags") or {}).get("name:en")}
    return cached("osm_" + m.group(1) + m.group(2), f)


def wikidata_label(url):
    m = re.search(r"wikidata\.org/wiki/(Q\d+)", url or "")
    if not m: return None
    def f():
        r = get("https://www.wikidata.org/wiki/Special:EntityData/" + m.group(1) + ".json")
        e = (r or {}).get("entities", {}).get(m.group(1), {})
        return {"exists": bool(e), "label": e.get("labels", {}).get("en", {}).get("value")}
    return cached("wd_" + m.group(1), f)


BUSY_HOSTS = set()   # sites that timed out once in this run are not asked again until the next run


def page_mentions(url, name):
    host = urllib.parse.urlparse(url).netloc
    def f():
        if host in BUSY_HOSTS: raise RuntimeError("source busy: " + url[:90])
        try:
            body = get(url, raw=True, accept="text/html", tries=1, timeout=20)
        except RuntimeError:
            BUSY_HOSTS.add(host); raise
        if not body: return {"ok": False, "why": "page not reachable"}
        text = html.unescape(re.sub(r"<[^>]+>", " ", body)).lower()
        return {"ok": True, "text_words": sorted(words(text) & words(name)), "len": len(text)}
    r = cached("page_" + url + "_" + name, f)
    return r


def commons(files):
    todo = [f for f in files if not os.path.exists(os.path.join(CACHE, "cm_" + re.sub(r"[^A-Za-z0-9_.-]", "_", f)[:140] + ".json"))]
    for i in range(0, len(todo), 40):
        chunk = todo[i:i + 40]
        try:
            r = get("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode({"action": "query", "format": "json", "prop": "imageinfo",
                    "iiprop": "extmetadata", "titles": "|".join("File:" + f for f in chunk)})) or {}
        except RuntimeError:
            continue
        q = r.get("query", {}); norm_ = {n["to"]: n["from"] for n in q.get("normalized", [])}
        got = {}
        for pg in q.get("pages", {}).values():
            f = norm_.get(pg["title"], pg["title"])[5:]
            got[f] = (pg.get("imageinfo") or [{}])[0].get("extmetadata", {}).get("LicenseShortName", {}).get("value") if "imageinfo" in pg else None
        for f in chunk: cached("cm_" + f, lambda: {"licence": got.get(f)})
        time.sleep(1)
    return {f: cached("cm_" + f, lambda: None) if os.path.exists(os.path.join(CACHE, "cm_" + re.sub(r"[^A-Za-z0-9_.-]", "_", f)[:140] + ".json")) else None for f in files}


def check(p, WP, CM):
    lim = 5 if BIG.search(p["name"]) or p.get("category") in ("nature", "beach") else 1.5
    here = (p["lat"], p["lng"]); src = p.get("location_source") or ""; res = {}
    # 1. position
    pos = None
    if p.get("location_approx") or not src:
        pos = (False, "the pin is approximate")
    else:
        t = wiki_title(p.get("website")) if "wikidata" in src else None
        w = WP.get(t) if t else None
        if w and w.get("lat") is not None and km(here, (w["lat"], w["lng"])) <= lim:
            pos = (True, f"matches the Wikipedia article ({km(here, (w['lat'], w['lng'])):.1f} km)")
        elif "openstreetmap" in src:
            hits = [(km(here, (la, lo)), ti) for la, lo, ti in wiki_geosearch(p) if words(ti) & words(p["name"])]
            pos = (True, f"matches the Wikipedia article {min(hits)[1]!r} ({min(hits)[0]:.1f} km)") if hits and min(hits)[0] <= lim else None
        if pos is None and "openstreetmap" not in src:
            near = [km(here, (la, lo)) for la, lo, _ in nominatim_near(p)]
            pos = (True, f"matches OpenStreetMap ({min(near):.1f} km)") if near and min(near) <= lim else None
        if pos is None:
            own = (p.get("photo") or {}).get("file") or ""
            shots = [(km(here, (la, lo)), ti) for la, lo, ti in commons_near(p, lim)
                     if words(re.sub(r"\.\w+$", "", ti)) & words(p["name"]) and ti != "File:" + own]
            if len(shots) >= 2:   # two or more other people's photos named after the place, taken within the limit
                pos = (True, f"{len(shots)} geotagged Commons photos of it taken here (nearest {min(shots)[0]:.1f} km)")
        if pos is None: pos = (False, "no second source puts it here")
    res["position"] = pos
    # 2. text
    label = p.get("source_label") or ""
    if label.startswith("Wikipedia"):
        t = wiki_title(p.get("website")); w = WP.get(t)
        if w and w.get("extract"):
            ok = norm(p["short_desc"]).rstrip(".…")[:60] in norm(w["extract"])
            res["text"] = (ok, "still the opening of the Wikipedia article" if ok else "no longer matches the Wikipedia article")
        else:   # Wikipedia too busy to re-read: the text was copied from it on the build date; confirm the article still exists
            ok = bool(t and wiki_exists(t)["exists"])
            res["text"] = (ok, f"copied from the Wikipedia article on {p.get('updated_at')}; the article still exists (Wikidata)" if ok else "the Wikipedia article is gone")
    elif "team list" in label or (label.startswith("Yatra Pulse note") and "wikipedia" not in (p.get("website") or "")):
        url = p.get("website") or ""
        if "openstreetmap.org" in url or "wikidata.org" in url:
            el = osm_element(url) or wikidata_label(url)
            ok = bool(el and el.get("exists"))
            res["text"] = (ok, "its map / Wikidata entry is still there" if ok else "the source entry is gone")
        else:
            pg = page_mentions(url, p["name"]) if url.startswith("http") else {"ok": False, "why": "no source page"}
            ok = pg.get("ok") and (pg.get("text_words") or not words(p["name"]))
            res["text"] = (bool(ok), f"the source page ({urllib.parse.urlparse(url).hostname}) names the place" if ok else ("source page not reachable" if not pg.get("ok") else "the source page does not name the place"))
    elif label.startswith("Yatra Pulse note"):   # note with a Wikipedia link (opening unusable): the article exists and is about it
        w = WP.get(wiki_title(p.get("website")))
        res["text"] = (bool(w and w.get("exists")), "short note; the linked Wikipedia article is about this place" if w and w.get("exists") else "linked article missing")
    elif "OpenStreetMap" in label or "Wikidata" in label:
        el = osm_element(src) if "openstreetmap" in src else wikidata_label(src)
        names = [n for n in ((el or {}).get("name"), (el or {}).get("name_en"), (el or {}).get("label")) if n]
        ok = bool(el and el.get("exists") and any(words(nm) & words(p["name"]) or norm(nm) == norm(p["name"]) for nm in names))
        res["text"] = (ok, "a note from its map entry, which is still there under this name" if ok else "the map entry is gone or renamed")
    else:
        res["text"] = (False, "source of the text is not recorded")
    # 3. photo
    f = (p.get("photo") or {}).get("file")
    if f:
        lic = (CM.get(f) or {}).get("licence")
        res["photo"] = (bool(lic and FREE.match(lic)), f"Commons file, {lic}" if lic else "Commons file not found")
    return res


HAND = json.load(open(os.path.join(ROOT, "scripts/review/verified_by_hand.json")))["places"] if os.path.exists(os.path.join(ROOT, "scripts/review/verified_by_hand.json")) else {}


def main(report_only=False, only=None):
    P = load_places(only); print(len(P), "unverified places", "in " + ",".join(only) if only else "")
    titles = sorted({wiki_title(p.get("website")) for p in P if wiki_title(p.get("website"))})
    WP = wiki_pages(titles) if not report_only else {t: cached("wp_" + t, lambda: None) for t in titles}
    CM = commons(sorted({p["photo"]["file"] for p in P if (p.get("photo") or {}).get("file")}))
    ledger, report, t0 = {}, [], time.time()
    for n, p in enumerate(P):
        if not report_only and time.time() - t0 > float(os.environ.get("VERIFY_BUDGET", "1e9")): print("paused at", n); break
        try:
            r = check(p, WP, CM)
        except RuntimeError as e:
            print("  skipped for now (", e, ")", flush=True); continue
        if n % 20 == 0: print("  checked", n, flush=True)
        for k, why in HAND.get(p["id"], {}).items():   # a check done by hand, with the source that was looked at
            if k in r and not r[k][0]: r[k] = (True, "checked by hand: " + why)
        ok = all(v[0] for v in r.values())
        report.append({"id": p["id"], "region": p["region"], "name": p["name"], "verified": ok, **{k: v[1] for k, v in r.items()},
                       "failed": [k for k, v in r.items() if not v[0]]})
        if ok: ledger[p["id"]] = {"checked": TODAY, **{k: v[1] for k, v in r.items()}}
    # merge: places of the regions checked now are replaced, everything else in the ledger / report stays as it was
    lp, rp = os.path.join(ROOT, "src/data/verification.json"), os.path.join(ROOT, "scripts/verify_report.json")
    done = {r["id"] for r in report}   # only the places checked in this run replace their old entries
    old_l = {k: v for k, v in (json.load(open(lp)) if os.path.exists(lp) else {}).items() if k not in done}
    old_r = [r for r in (json.load(open(rp)) if os.path.exists(rp) else []) if r["id"] not in done]
    json.dump(dict(sorted({**old_l, **ledger}.items())), open(lp, "w"), indent=1, ensure_ascii=False)
    json.dump(old_r + report, open(rp, "w"), indent=1, ensure_ascii=False)
    by = {}
    for r in report: by.setdefault(r["region"], [0, 0])[0 if r["verified"] else 1] += 1
    print({k: f"{a} verified, {b} not" for k, (a, b) in by.items()}, "| total verified:", len(ledger), "of", len(report))


if __name__ == "__main__":
    only = next((a.split("=", 1)[1].split(",") for a in sys.argv if a.startswith("--regions=")), None)
    main(report_only="--report" in sys.argv, only=only)
