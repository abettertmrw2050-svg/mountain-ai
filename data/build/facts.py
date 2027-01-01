"""Builds site/facts.json: for each peak in Italy its municipalities and province, and its prominence; and the height scale of the Italian peaks.
Needs pyarrow, shapely, numpy, numba, pillow. Reads Overture Maps release 2026-12-16.0 on Amazon S3 and the terrain in site/t/. Takes about three minutes: python3 facts.py"""
import collections, json, math, os, pickle, re, sys
import numpy as np
import pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs
from numba import njit
from PIL import Image
from shapely import STRtree, wkb
from shapely.geometry import Point
SITE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../site/'); W, N = 9, 45
NEAR = 60          # a border this close to the summit, m, counts as on it: both municipalities are named
LOWEST = 500       # only tops at least this high, m, are compared: Riccardo's choice, 2027-01-01
SHOWN = 100        # a smaller prominence is too uncertain to give as a number, m: the card says "less than"
SAME = 3000        # a higher top is named as part of the same mountain only this close, m
RELEASE = 'overturemaps-us-west-2/release/2026-12-16.0/'; f = pc.field

def table(kind, where, columns):
    s = fs.S3FileSystem(anonymous=True, region='us-west-2', **({'proxy_options': os.environ['HTTPS_PROXY'], 'tls_ca_file_path': os.path.expanduser('~/.ccr/ca-bundle.crt')} if 'HTTPS_PROXY' in os.environ else {}))
    return ds.dataset(RELEASE + kind, filesystem=s, format='parquet').to_table(filter=where, columns=columns).to_pylist()
def cached(name, make):
    if len(sys.argv) < 2: return make()
    p = os.path.join(sys.argv[1], name + '.pkl')          # a folder to keep the downloads in
    if not os.path.exists(p): pickle.dump(make(), open(p, 'wb'))
    return pickle.load(open(p, 'rb'))
areas = cached('areas', lambda: table('theme=divisions/type=division_area/', (f('country') == 'IT') & (f('class') == 'land') & f('subtype').isin(['locality', 'county', 'region']), ['names', 'subtype', 'region', 'geometry']))
land = cached('tops', lambda: table('theme=base/type=land/', (f('bbox', 'xmax') > 6.5) & (f('bbox', 'xmin') < 18.7) & (f('bbox', 'ymax') > 35.3) & (f('bbox', 'ymin') < 47.2) & f('class').isin(['peak', 'volcano', 'hill']), ['names', 'source_tags', 'sources', 'geometry']))

def name(x):
    n = x['names']['primary']
    if '/' in n or ' - ' in n: n = dict(x['names']['common'] or []).get('it') or n.split('/')[-1]       # a place with names in two languages
    return re.sub(r'^Provincia di | Capitale$', '', n.strip())
shape = {k: [(name(x), x['region'], wkb.loads(x['geometry'])) for x in areas if x['subtype'] == k] for k in ('locality', 'county', 'region')}
# Towns inside a municipality have an area of their own too: keep the areas that lie in no larger one.
L = shape['locality']; tree = STRtree([g for *_, g in L]); keep = []
for i, (n, r, g) in enumerate(L):
    if not any(j != i and L[j][2].area > g.area and L[j][2].intersection(g).area > .9 * g.area for j in tree.query(g)): keep.append(L[i])
print(len(L), 'places,', len(keep), 'municipalities'); L = keep; tree = STRtree([g for *_, g in L])
C = shape['county']; ctree = STRtree([g for *_, g in C]); regions = {r: n for n, r, _ in shape['region']}

def at(lat, lon):
    """Municipalities at a point, the one it lies in first."""
    k = math.cos(math.radians(lat)); p = Point(lon, lat); out = []
    for i in tree.query(p.buffer(NEAR / 111000 / k)):
        g = L[i][2]
        d = 0 if g.covers(p) else min(math.hypot((q.x - lon) * k, q.y - lat) * 111000 for q in [g.boundary.interpolate(g.boundary.project(p))])
        if d <= NEAR: out.append((d, i))
    return [i for _, i in sorted(out)]
county = {}
def province(i):
    if i not in county:
        p = L[i][2].representative_point(); c = [C[j][0] for j in ctree.query(p) if C[j][2].covers(p)]; county[i] = c[0] if c else None
    return county[i]

# 1. The scale: every named top in Italy of at least LOWEST metres on the map, once.
def metres(t):
    t = re.sub(r'^(\d)\.(\d{3})(?=\D|$)', r'\1\2', re.sub(r'^m\.?\s*', '', (t or '').strip()))          # "m. 1347" and "1.658 m." are heights too
    m = re.match(r'^(\d{1,4})(?:[.,]\d+)?\s*(m|mt|metri|m\.?\s*slm)?\.?$', t); return int(m[1]) if m else None
italy = [g for *_, g in shape['region']]; itree = STRtree(italy); tops = []; seen = set(); tag = {}
for x in land:
    t = dict(x['source_tags'] or []); i = x['sources'][0]['record_id'].split('@')[0]; g = wkb.loads(x['geometry']).representative_point(); h = metres(t.get('ele'))
    if metres(t.get('prominence')): tag[i] = metres(t['prominence'])
    n = (x['names'] or {}).get('primary')
    if not n or not h or not LOWEST <= h <= 4810: continue
    key = (n.lower(), round(g.y * 200), round(g.x * 150))
    if key in seen or not any(italy[j].covers(g) for j in itree.query(g)): continue
    seen.add(key); tops.append(h)
tops = np.sort(tops); print(len(tops), 'named tops in Italy, median', np.median(tops), 'highest', tops[-3:])
# The lowest height that is higher than p % of them, to the nearest whole number, for p from 1 to 99.
scale = [int(next(h for h in range(0, 4900) if np.searchsorted(tops, h) >= len(tops) * (p - .5) / 100)) for p in range(1, 100)]

# 2. Prominence, from the 90 m terrain: how far down the best way to a higher top goes.
M = np.zeros((6001, 9601), np.int16)
for q in json.load(open(SITE + 'index.json'))['mid']:
    i, j = map(int, q.split('-')); a = np.array(Image.open(f'{SITE}t/m{q}.png')).astype(np.int16); v = M[i * 1200:i * 1200 + a.shape[0], j * 1200:j * 1200 + a.shape[1]]; np.maximum(v, a[:v.shape[0], :v.shape[1]], out=v)
@njit
def prominence(M, order):
    h, w = M.shape; par = np.full(h * w, -1, np.int32); top = np.zeros(h * w, np.int32); prom = np.zeros(h * w, np.int16); over = np.full(h * w, -1, np.int32); f = M.ravel()
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for c in order:
        if f[c] <= 0: break
        par[c] = c; top[c] = c; y = c // w; x = c % w
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                yy = y + dy; xx = x + dx
                if yy < 0 or xx < 0 or yy >= h or xx >= w: continue
                n = yy * w + xx
                if par[n] < 0 or n == c: continue
                a = find(n); b = find(c)
                if a == b: continue
                if f[top[a]] < f[top[b]] or (f[top[a]] == f[top[b]] and top[a] > top[b]): a, b = b, a
                prom[top[b]] = f[top[b]] - f[c]; over[top[b]] = top[a]; par[b] = a
    for c in order[1:]:          # the highest top of an island: down to the sea
        if f[c] <= 0: break
        if par[c] == c: prom[c] = f[c]
    return prom.reshape(h, w), over          # and the top of the higher ground each summit joins
pr, over = prominence(M, np.argsort(-M.ravel(), kind='stable').astype(np.int32))
def rise(r, c, h):
    """The top of the terrain at the summit, within 300 m of it and about as high: its prominence, or None where the terrain does not fit, and its cell."""
    y, x = round(r / 3), round(c / 3); best = None, None
    for a in range(max(0, y - 3), min(6001, y + 4)):
        for b in range(max(0, x - 3), min(9601, x + 4)):
            if abs(int(M[a, b]) - h) <= 25 and (best[0] is None or pr[a, b] > best[0]): best = int(pr[a, b]), a * 9601 + b
    return best

peaks = json.load(open(SITE + 'peaks.json')); places = {}; higher = {}; out = {}; check = []; own = collections.Counter()
mine = {}
for p in peaks:                                            # one summit, one value: the highest name there gets it
    k = rise(p[1], p[2], p[5]); mine[p[8]] = k
for p in peaks:
    i = p[8]; m = at(N - p[1] / 3600, W + p[2] / 3600); up, cell = mine[i]
    if i in tag and (up or 0) >= SHOWN: check.append((up - tag[i], p[0], p[3], up, tag[i]))
    if not m: continue
    v = tag.get(i) or up; main = None
    twin = [q for q in peaks if q is not p and q[3] > p[3] and abs(q[1] - p[1]) < 12 and abs(q[2] - p[2]) < 14]
    if twin and i not in tag: v = 0; main = max(twin, key=lambda q: q[3])
    if v is not None and v < SHOWN and not main and cell is not None and over[cell] >= 0:          # the named top of the higher ground it joins
        y, x = divmod(int(over[cell]), 9601); near = [q for q in peaks if q[3] > p[3] and abs(q[1] - y * 3) < 12 and abs(q[2] - x * 3) < 14 and len(q) < 10]
        if near: main = max(near, key=lambda q: q[3])
    if main and math.hypot(main[1] - p[1], (main[2] - p[2]) * .74) * 30.9 > SAME: main = None
    # Three cases: a number; 0 for less than SHOWN, with the higher top where it has a name; nothing where the terrain does not fit.
    out[i] = [[places.setdefault(x, len(places)) for x in m]] + ([] if v is None or v > p[3] + 25 else [min(v, p[3])] if v >= SHOWN else [0] + ([higher.setdefault((main[0], main[3]), len(higher))] if main else []))
check.sort(key=lambda x: -abs(x[0])); print('prominence against the map,', len(check), 'peaks, median', np.median([abs(x[0]) for x in check]), 'over 60 m:', [x for x in check if abs(x[0]) > 60])
rows = [[L[i][0], province(i), regions[L[i][1]].split('/')[0]] for i in places]
with open(SITE + 'facts.json', 'w') as o:
    o.write('{"lowest":%d,\n"tops":%d,\n"scale":%s,\n"places":[\n%s\n],\n"higher":[\n%s\n],\n"peaks":{\n%s\n}}\n' % (LOWEST, len(tops), json.dumps(scale), ',\n'.join(json.dumps(r, ensure_ascii=False) for r in rows), ',\n'.join(json.dumps(k, ensure_ascii=False) for k in higher), ',\n'.join(f'"{i}":{json.dumps(v, separators=(",", ":"))}' for i, v in out.items())))
print(len(out), 'of', len(peaks), 'peaks in Italy;', sum(len(v[0]) > 1 for v in out.values()), 'on a border;', sum(len(v) > 1 and v[1] > 0 for v in out.values()), 'with prominence;', sum(len(v) > 1 and not v[1] for v in out.values()), 'under', SHOWN, 'm;', sum(len(v) > 2 for v in out.values()), 'with a higher top;', sum(len(v) < 2 for v in out.values()), 'not worked out;', os.path.getsize(SITE + 'facts.json'), 'bytes'); print([r for r in rows if not r[1]][:5], sorted({r[2] for r in rows}))
