# Builds what the pop-up reads from the master copies in data/. Run this first, then tools/lang.py.
import json, os
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
KEEP = {
    '': ['trails', 'huts', 'activities', 'access', 'no_summit_trail'],
    'trails': ['ref', 'name', 'start', 'end', 'difficulty', 'length_km', 'ascent_m', 'time_forward', 'reach', 'url', 'restrictions'],
    'huts': ['name', 'distance_km', 'url'], 'activities': ['text', 'url', 'season'],
    'access': ['text', 'source', 'park_url'], 'restrictions': ['text', 'source', 'park_url'], 'text': ['it', 'en'], 'no_summit_trail': ['it', 'en'],
}
def slim(x, kind=''):
    if isinstance(x, list): return [slim(v, kind) for v in x]
    if not isinstance(x, dict): return x
    return {k: slim(x[k], k) for k in KEEP[kind] if x.get(k) not in (None, '', [], {})}
def write(name, d):
    with open(f'site/{name}', 'w') as f: json.dump(d, f, ensure_ascii=False, indent=0)
if __name__ == '__main__':
    write('trails.json', {k: slim(v) for k, v in json.load(open('data/trails.json')).items()})
    write('descriptions.json', json.load(open('data/descriptions.json')))
