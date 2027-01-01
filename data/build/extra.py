"""Adds the tops in data/extra-tops.json, which OpenStreetMap lacks, to site/peaks.json. Run after hills.py and before facts.py: python3 extra.py
Needs G.npy (30 m heights) and pr.npy (prominence on the 90 m grid) in the current folder. Running it again replaces the rows it added before.
Each entry: id, name, lat, lon, height (left out when no source gives one), wikidata, source (the page that gives the name)."""
import json,math,os
import numpy as np
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../..');SITE=ROOT+'/site/peaks.json';W,N=9,45
G=np.load('G.npy');pr=np.load('pr.npy')
E=json.load(open(ROOT+'/data/extra-tops.json'));ids={e['id'] for e in E};P=[p for p in json.load(open(SITE)) if p[8] not in ids]
metres=lambda a,b,c,d:math.hypot((a-c)*30.9,(b-d)*30.9*math.cos((N-a/3600)*math.pi/180))
for e in E:
    r,c=round((N-e['lat'])*3600),round((e['lon']-W)*3600);w=G[r-6:r+7,c-6:c+7];k=np.unravel_index(w.argmax(),w.shape);r,c=int(r-6+k[0]),int(c-6+k[1]);h=int(w.max())     # the top of the terrain within 180 m
    q=pr[round(r/3)-3:round(r/3)+4,round(c/3)-3:round(c/3)+4];m=max(1,int(q.max()));s=e.get('height');ok=s is not None and abs(s-h)<=max(60,.06*s)
    near=[p for p in P if metres(r,c,p[1],p[2])<350 and len(p)<10];assert not near,(e['name'],near)
    P=[p for p in P if not(len(p)>9 and metres(r,c,p[1],p[2])<350)]          # its own name replaces that of a place on it
    P.append([e['name'],r,c,s if ok else h,0 if ok else 1,h,m,e.get('wikidata',''),e['id']])
P.sort(key=lambda x:-x[6])
open(SITE,'w').write('[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in P)+'\n]')
print(len(E),'added,',len(P),'in all')
