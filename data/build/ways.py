# Makes site/w/: roads, paths, buildings, water and place names for the map on the photo page, in tiles of 0.1 degrees.
# Input: Overture Maps, release 2026-12-16.0, types segment, building, water and division, cut to 9.6-14.9 E, 40.7-44.5 N and saved as
# parquet with the columns g (geometry), n (name), c (class), s (subtype). Usage: python3 ways.py <folder with the parquet files>
#
# A tile is gzip. Inside: the names (count, then length and UTF-8 bytes of each), then features until the end: kind, name + 1 or 0, number of
# points, then the points as steps from the one before, east and north, in 1/100,000 degree. Numbers are varints, steps are zigzag.
import sys, os, json, gzip, shutil, numpy as np, shapely, pyarrow.parquet as pq
from multiprocessing import Pool
os.environ.setdefault('OMP_NUM_THREADS', '1')
SRC, HERE = sys.argv[1], os.path.dirname(os.path.abspath(__file__)); SITE = os.path.join(HERE, '..', '..', 'site'); OUT = os.path.join(SITE, 'w')
Q, N = 1e5, 10000            # units per degree, units per tile side
WATER, BUILDING, STREAM, RAIL, PATH, TRACK, STREET, ROAD, MAIN, PLACE = range(10)      # drawn in this order
KIND = {**dict.fromkeys(['motorway', 'trunk', 'primary'], MAIN), **dict.fromkeys(['secondary', 'tertiary'], ROAD), **dict.fromkeys(['unclassified', 'residential', 'living_street', 'pedestrian', 'service', 'unknown'], STREET), 'track': TRACK, **dict.fromkeys(['path', 'footway', 'steps', 'cycleway', 'bridleway'], PATH)}
pilot = shapely.unary_union([shapely.Polygon(g).buffer(0) for g in json.load(open(os.path.join(SITE, 'index.json')))['pilot']]).buffer(.02)

def lines(name, kinds, slack, rows):
    """Geometries that touch the rows of tiles, read a piece at a time to keep memory low."""
    for t in pq.ParquetFile(f'{SRC}/{name}.parquet').iter_batches(200000):
        g = shapely.from_wkb(t['g'].to_numpy(zero_copy_only=False)); b = shapely.bounds(g); k = np.array(kinds(t)); ok = (k >= 0) & np.isin(shapely.get_type_id(g), [1, 3, 5, 6]) & (b[:, 3] >= rows[0] / 10) & (b[:, 1] < rows[1] / 10)
        n = np.array(t['n'].to_pylist(), object)[ok] if 'n' in t.schema.names else [None] * int(ok.sum())
        yield from zip(shapely.simplify(g[ok], slack), k[ok], n)

def bits(v, out):
    while v > 127: out.append(v & 127 | 128); v >>= 7
    out.append(v)
zig = lambda v: v << 1 if v >= 0 else (-v << 1) - 1

def write(job):
    (i, j), feats = job; names, at, body = [], {}, bytearray(); px, py = j * N, i * N
    feats.sort(key=lambda f: (f[0], int(f[2][0][1]) // 400, int(f[2][0][0])))
    for kind, name, pts in feats:
        if name and name not in at: at[name] = len(names); names.append(name)
        bits(kind, body); bits(at[name] + 1 if name else 0, body); bits(len(pts), body)
        for x, y in pts: bits(zig(int(x) - px), body); bits(zig(int(y) - py), body); px, py = int(x), int(y)
    head = bytearray(); bits(len(names), head)
    for n in names: b = n.encode(); bits(len(b), head); head += b
    data = gzip.compress(bytes(head + body), 9, mtime=0); open(f'{OUT}/{i}-{j}.bin', 'wb').write(data); return f'{i}-{j}', len(data)

def strip(rows):
    tiles = {(i, j): [] for i in range(*rows) for j in range(94, 150) if pilot.intersects(shapely.box(j / 10, i / 10, j / 10 + .1, i / 10 + .1))}
    if not tiles: return {}
    def add(kind, name, c):
        c = np.round(c * Q).astype(np.int32); c = c[np.r_[True, np.any(np.diff(c, axis=0), axis=1)]]
        if kind > BUILDING and kind != PLACE:                     # a long line goes piece by piece into the tile where each step starts
            if len(c) < 2: return
            cell = c[:-1] // N; cut = np.flatnonzero(np.any(np.diff(cell, axis=0), axis=1)) + 1
            for a, b in zip(np.r_[0, cut], np.r_[cut, len(cell)]):
                t = tiles.get((int(cell[a][1]), int(cell[a][0])))
                if t is not None: t.append((kind, name, c[a:b + 1]))
        else:
            t = tiles.get((int(c[0][1]) // N, int(c[0][0]) // N))
            if t is not None and (kind == PLACE or len(c) > 3): t.append((kind, name, c if kind == PLACE else c[:-1]))
    road = lambda t: [RAIL if s == 'rail' and c not in ('subway', 'tram') else KIND.get(c, -1) if s == 'road' else -1 for s, c in zip(t['s'].to_pylist(), t['c'].to_pylist())]
    for g, k, n in lines('segment', road, 2e-5, rows): add(int(k), n if n and k != RAIL and len(n) < 60 else '', shapely.get_coordinates(g))
    wet = lambda t: [-1 if s in ('ocean', 'physical', 'human_made') or c in ('drain', 'ditch') else STREAM if s in ('stream', 'river', 'canal') else WATER for s, c in zip(t['s'].to_pylist(), t['c'].to_pylist())]
    for g, k, n in lines('water', wet, 3e-5, rows):
        if g.geom_type.endswith('LineString'):
            for l in shapely.get_parts(g): add(STREAM, n, shapely.get_coordinates(l))
            continue
        x0, y0, x1, y1 = g.bounds; g = shapely.make_valid(g)
        for i in range(int(y0 * 10), int(y1 * 10) + 1):
            for j in range(int(x0 * 10), int(x1 * 10) + 1):
                if (i, j) not in tiles: continue
                for p in shapely.get_parts(g.intersection(shapely.box(j / 10, i / 10, j / 10 + .1, i / 10 + .1))):
                    if p.geom_type != 'Polygon' or p.area < 5e-9: continue
                    c = np.round(shapely.get_coordinates(p.exterior) * Q).astype(np.int32)
                    if len(c) > 3: tiles[(i, j)].append((WATER, n if p.area > 1e-6 else '', c[:-1]))
    for g, _, _ in lines('building', lambda t: np.full(t.num_rows, BUILDING), 1e-5, rows):
        if g.area < 3e-9: continue                                # about 28 square metres
        add(BUILDING, '', shapely.get_coordinates(shapely.get_exterior_ring(g if g.geom_type == 'Polygon' else max(shapely.get_parts(g), key=shapely.area))))
    t = pq.read_table(f'{SRC}/division.parquet')
    for w, n, s in zip(t['g'].to_pylist(), t['n'].to_pylist(), t['s'].to_pylist()):
        if n and s in ('locality', 'neighborhood', 'microhood', 'macrohood'): add(PLACE, n, shapely.get_coordinates(shapely.from_wkb(w)))
    done = dict(write(x) for x in tiles.items() if x[1]); print(rows, len(done), sum(done.values()), flush=True); return done

if __name__ == '__main__':
    shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT); size = {}
    with Pool(4, maxtasksperchild=1) as p:
        for d in p.imap_unordered(strip, [(i, i + 2) for i in range(405, 446, 2)]): size.update(d)
    print(len(size), 'tiles', round(sum(size.values()) / 1e6, 1), 'MB, largest', max(size.values()))
    f = os.path.join(SITE, 'index.json'); x = json.load(open(f)); x['ways'] = sorted(size); json.dump(x, open(f, 'w'), separators=(',', ':'))
