"""Builds the offline street map pack for the hosted preview (public/map-pack/*.json, not committed to Git).

    python3 scripts/build_map_pack.py [--regions ../regions] [--out public/map-pack] [--cache scripts/cache/map-tiles]

Downloads, once, from OpenFreeMap (free, no key, no usage limits; https://openfreemap.org):
  - vector tiles z12 to 14 covering each region's map bounds (+0.05 degrees), OpenMapTiles schema, OSM data (ODbL)
  - the "Liberty" style, its Noto Sans glyph ranges and its icon sheet
and writes one file per region plus base.json (style, fonts, icons). Format: see src/map/offlinePack.js.
Credits stay in the map: OpenFreeMap, OpenMapTiles, OpenStreetMap contributors.
"""
import argparse, base64, concurrent.futures as cf, glob, gzip, json, math, os, urllib.parse, urllib.request

A = argparse.ArgumentParser()
A.add_argument('--regions', default=os.path.join(os.path.dirname(__file__), '..', '..', 'regions'))
A.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'public', 'map-pack'))
A.add_argument('--cache', default=os.path.join(os.path.dirname(__file__), 'cache', 'map-tiles'))
args = A.parse_args()
UA = {'User-Agent': 'YatraPulse-preview-pack/1.0', 'Accept-Encoding': 'gzip'}
OFM = 'https://tiles.openfreemap.org'
FONTS = ['Noto Sans Regular', 'Noto Sans Bold', 'Noto Sans Italic']
RANGES = [0, 256, 512, 768, 1024, 2304, 2560, 2816, 3072, 3328, 8192, 8448, 65280]


def fetch(url, cache=None):
    if cache and os.path.exists(cache):
        return open(cache, 'rb').read()
    last = None
    for _ in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                b = r.read()
                if r.headers.get('Content-Encoding') == 'gzip':
                    b = gzip.decompress(b)
                if cache:
                    os.makedirs(os.path.dirname(cache), exist_ok=True)
                    open(cache, 'wb').write(b)
                return b
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            last = e
        except Exception as e:  # noqa: BLE001
            last = e
    raise RuntimeError(f'{url}: {last}')


def tile(lat, lng, z):
    n = 2 ** z
    return int((lng + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)


def write_pack(path, items):
    """A .json file of one array, one record per line: {"k": key, "d": base64 of the gzipped bytes}."""
    with open(path, 'w') as f:
        f.write('[\n')
        f.write(',\n'.join(json.dumps({'k': k, 'd': base64.b64encode(gzip.compress(raw, 9)).decode()}, separators=(',', ':')) for k, raw in items))
        f.write('\n]\n')
    return os.path.getsize(path)


os.makedirs(args.out, exist_ok=True)
planet = json.loads(fetch(f'{OFM}/planet'))
tiles_url = planet['tiles'][0]

# Base: style pointing at yp://, fonts, icons.
style = json.loads(fetch(f'{OFM}/styles/liberty'))
sprite = style['sprite']
style['sources'] = {'openmaptiles': {'type': 'vector', 'tiles': ['yp://tiles/{z}/{x}/{y}'], 'minzoom': 0, 'maxzoom': 14, 'attribution': planet.get('attribution', '')}}
style['layers'] = [l for l in style['layers'] if l.get('source') in (None, 'openmaptiles')]
style['glyphs'] = 'yp://fonts/{fontstack}/{range}'
style['sprite'] = 'yp://sprite/ofm'
base = [('style.json', json.dumps(style).encode())]
for font in FONTS:
    for r in RANGES:
        rng = f'{r}-{r + 255}'
        b = fetch(f'{OFM}/fonts/{urllib.parse.quote(font)}/{rng}.pbf', os.path.join(args.cache, 'fonts', font, rng + '.pbf'))
        if b:
            base.append((f'fonts/{font}/{rng}', b))
for suffix in ['.json', '.png', '@2x.json', '@2x.png']:
    base.append((f'sprite/ofm{suffix}', fetch(sprite + suffix, os.path.join(args.cache, 'sprite', 'ofm' + suffix))))
print('base', write_pack(os.path.join(args.out, 'base.json'), base) // 1024, 'KB')

# One pack per region.
for f in sorted(glob.glob(os.path.join(args.regions, '*', 'region.json'))):
    r = json.load(open(f))
    b = r.get('map', {}).get('bounds')
    if not b:
        continue
    (s, w), (n, e) = b
    s -= 0.05; w -= 0.05; n += 0.05; e += 0.05
    keys = []
    for z in range(12, 15):
        x0, y0 = tile(n, w, z); x1, y1 = tile(s, e, z)
        keys += [(z, x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
    def one(k):
        z, x, y = k
        return f'{z}/{x}/{y}', fetch(tiles_url.format(z=z, x=x, y=y), os.path.join(args.cache, str(z), str(x), f'{y}.pbf'))
    with cf.ThreadPoolExecutor(8) as ex:
        items = [(k, v) for k, v in ex.map(one, keys) if v is not None]
    print(r['id'], len(items), 'tiles', write_pack(os.path.join(args.out, f"{r['id']}.json"), items) // 1024, 'KB')
