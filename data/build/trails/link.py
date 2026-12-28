import pickle,json,re,math
from shapely import wkb
from shapely.geometry import Point,MultiLineString
from shapely.ops import transform,unary_union,substring
kx=111200*math.cos(math.radians(41.8));T=lambda x,y,z=None:(x*kx,y*111200)
segs={s['id']:s for s in pickle.load(open('/root/data/segment.pkl','rb'))}
w2s=pickle.load(open('/root/data/w2s.pkl','rb'));R=pickle.load(open('/root/data/routes.pkl','rb'))
park=[transform(T,wkb.loads(q['geometry'])) for q in pickle.load(open('/root/data/land_use.pkl','rb')) if q['sources'][0]['record_id'].startswith('r8426003')][0]
G={};LOOSE=set()
for r in R:
    if r['tags']['route'] not in('hiking','foot') : continue
    if r['tags'].get('network') not in('lwn','nwn'): continue
    parts=[]
    for t,w,_ in r['m']:
        if t!='w': continue
        for i in w2s.get(w,[]):
            L=transform(T,wkb.loads(segs[i]['geometry']));ss=[x for x in segs[i]['sources'] if (x['record_id'] or '').split('@')[0]==f'w{w}']
            if len(segs[i]['sources'])>1 and all(x['between'] for x in ss): parts+=[substring(L,x['between'][0],x['between'][1],normalized=True) for x in ss]
            else:
                parts.append(L)
                if len({x['record_id'] for x in segs[i]['sources'] if x['dataset']=='OpenStreetMap'})>1: LOOSE.add((r['id'],i))
    g=unary_union(parts)
    if g.intersects(park.buffer(1500)): G[r['id']]=(r,g)
P=json.load(open('/mnt/project-files/panorama/peaks-osm.json'))
if __name__=='__main__':
    D=json.load(open('/mnt/project-files/panorama/descriptions.json'))
    D=D.get('peaks',D) if isinstance(D,dict) else {}
    print(park.area/1e6,'km2',len(G),'routes; desc',len(D))
    r2=[]
    for p in P:
        q=Point(T(p['lon'],p['lat']))
        if not park.buffer(300).contains(q) or not p['name'] or (p['height_m'] or 0)<1300: continue
        near=sorted((g.distance(q),str(r['tags'].get('ref')),i) for i,(r,g) in G.items() if g.distance(q)<700)
        r2.append((p.get('prominence_m') or 0,p,near))
    r2.sort(key=lambda x:-x[0])
    print(len(r2))
    for pr,p,n in r2[:95]:
        print(p['osm_id'],p['name'],p['height_m'],pr,'D' if p['osm_id'] in D else '-',' '.join(f'{b}:{int(a)}' for a,b,_ in n[:7]))
