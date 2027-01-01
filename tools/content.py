# Builds what the pop-up reads from data/content.json, which is the approved content of the database. Run this first, then tools/lang.py.
# Never edit data/content.json by hand: the next export from the database overwrites it.
import json, os
from urllib.parse import urlparse
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
KEEP = {
    '': ['trails', 'huts', 'activities', 'access', 'no_summit_trail'],
    'trails': ['ref', 'name', 'start', 'end', 'difficulty', 'length_km', 'ascent_m', 'time_forward', 'reach', 'url', 'restrictions'],
    'huts': ['name', 'distance_km', 'url'], 'activities': ['text', 'url', 'season'],
    'access': ['text', 'source', 'park_url', 'review_by'], 'restrictions': ['text', 'source', 'park_url', 'review_by'], 'text': ['it', 'en'], 'no_summit_trail': ['it', 'en'],
}
# "Cosa fare" shows only what an official park site says. Anything else stays in the database and is not shown.
PARKS = {'parcoabruzzo.it', 'parcomajella.it', 'gransassolagapark.it', 'sibillini.net', 'parcosirentevelino.it', 'parcomontisimbruini.it', 'parcoaurunci.it'}
official = lambda url: (urlparse(url).hostname or '').removeprefix('www.') in PARKS
def slim(x, kind=''):
    if isinstance(x, list): return [slim(v, kind) for v in x]
    if not isinstance(x, dict): return x
    return {k: slim(x[k], k) for k in KEEP[kind] if x.get(k) not in (None, '', [], {})}
def write(name, d):
    with open(f'site/{name}', 'w') as f: json.dump(d, f, ensure_ascii=False, indent=0)
def build(c, origins, routes):
    of = lambda kind: [i for i in c['items'] if i['kind'] == kind]
    about = {}
    for i in of('text'):
        d = about[i['peak']] = {'it': i['body']['text']['it']}
        if i['body'].get('article'): d['article'] = i['body']['article']
        d['source'] = ' ; '.join(s['url'] for s in i['sources'])
    # Name and history are written in data/origins.json and approved with the pull request, not in the database.
    for p, o in origins.items():
        d = about.setdefault(p, {})
        for k in ('origin', 'history'):
            if k in o: d[k] = o[k]['it']
        d['told'] = [s['url'] for s in o['sources']]
    trails = {}
    at = lambda p: trails.setdefault(p, {'trails': [], 'huts': [], 'activities': [], 'access': []})
    for i in of('trail'): at(i['peak'])['trails'].append({**i['body'], 'restrictions': []})
    for i in of('hut'): at(i['peak'])['huts'].append(i['body'])
    for i in of('activity'):
        if official(i['sources'][0]['url']): at(i['peak'])['activities'].append({**i['body'], 'url': i['sources'][0]['url']})
    # Routes from park sites, written in data/activities.json and approved with the pull request.
    for p, o in routes.items():
        for a in o['activities']: assert official(a['source']['url']), a['source']['url']; at(p)['activities'].append({'text': a['text'], 'url': a['source']['url']})
    for i in of('note'): at(i['peak'])['no_summit_trail'] = i['body']['text']
    for i in of('limit'):
        x = {**i['body'], 'source': i['sources'][0]['url']}
        for a in x['applies']:
            t = at(a['peak'])
            if a['trail'] is None: t['access'].append(x); continue
            hit = [r for r in t['trails'] if r['osm_relation'] == a['trail']]
            if hit: hit[0]['restrictions'].append(x)        # a trail that is not published has nowhere to show it
    return about, {k: slim(v) for k, v in trails.items()}
if __name__ == '__main__':
    about, trails = build(json.load(open('data/content.json')), json.load(open('data/origins.json')), json.load(open('data/activities.json')))
    write('descriptions.json', about); write('trails.json', trails)
    # The peaks the editor page can choose from, one per line.
    with open('editor/peaks.txt', 'w') as f: f.write('\n' + ''.join(f'{p[8]}\t{p[0]}\t{p[3]}\n' for p in json.load(open('site/peaks.json'))))
