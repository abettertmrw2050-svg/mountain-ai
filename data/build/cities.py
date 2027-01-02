"""Marks the municipalities in site/towns.json, for the menu of the panorama page: a fifth value, 1, or the name to show if the municipality has no town of its own name.
Needs pyarrow and shapely. Reads Overture Maps release 2026-12-16.0 on Amazon S3. Run it after towns.py: python3 cities.py"""
import json, os, re
import pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs
from shapely import STRtree, wkb
from shapely.geometry import Point
TOWNS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../site/towns.json'); f = pc.field
SEAT = {'Isola del Giglio': 'Giglio Castello'}
s = fs.S3FileSystem(anonymous=True, region='us-west-2', **({'proxy_options': os.environ['HTTPS_PROXY'], 'tls_ca_file_path': os.path.expanduser('~/.ccr/ca-bundle.crt')} if 'HTTPS_PROXY' in os.environ else {}))
rows = ds.dataset('overturemaps-us-west-2/release/2026-12-16.0/theme=divisions/type=division_area/', filesystem=s, format='parquet').to_table(
    filter=(f('country') == 'IT') & (f('class') == 'land') & (f('subtype') == 'locality') & f('region').isin(['IT-52', 'IT-55', 'IT-57', 'IT-62', 'IT-65']), columns=['names', 'geometry']).to_pylist()
L = [(re.sub(r' Capitale$', '', x['names']['primary']), wkb.loads(x['geometry'])) for x in rows]; tree = STRtree([g for _, g in L])
# Towns inside a municipality have an area of their own too: keep the areas that lie in no larger one.
keep = [a for i, a in enumerate(L) if not any(j != i and L[j][1].area > a[1].area and L[j][1].intersection(a[1]).area > .9 * a[1].area for j in tree.query(a[1]))]
towns = [t[:4] for t in json.load(open(TOWNS))]; lost = []
for n, g in keep:
    c = [t for t in towns if t[0].lower() == SEAT.get(n, n).lower() and g.buffer(.01).contains(Point(t[2], t[1]))]
    if c and not max(t[3] for t in c): continue          # no inhabitants on record: a hamlet drawn outside its municipality
    if c: max(c, key=lambda t: t[3]).append(n if n in SEAT else 1)
    else: lost.append(n)
print(sum(len(t) > 4 for t in towns), 'municipalities, without a town:', lost); assert not lost
open(TOWNS, 'w').write('[\n' + ',\n'.join(json.dumps(t, ensure_ascii=False, separators=(',', ':')) for t in towns) + '\n]')
