"""Adds names for hills that OpenStreetMap leaves unnamed: a village, hamlet or locality that stands on a hilltop gives the hill its name.
Needs G.npy (30 m heights), pr.npy (prominence on the 90 m grid, from build.py), loc.pkl (localities, from places.py) and div.pkl (towns to hamlets, Overture Maps).
Run last: it replaces the rows that an earlier run added to site/peaks.json (those with a tenth field)."""
import json,math,os,pickle,re,sys,collections
import numpy as np
from shapely import wkb
SITE=sys.argv[1]; W,N=9,45
# How close to the top a place has to be, and how far below it at most, m: a village, or a name that begins with "Colle", may lie a little down the slope.
REACH={0:(450,80),1:(450,100),2:(350,50),3:(300,35)}
RISE=12      # a top has to rise this much above its surroundings, m
APART=350    # a named summit this close already names the hill, m
G=np.load('G.npy');pr=np.load('pr.npy')
HILL=re.compile(r"^((il|la|le|i) )?(monte|monti|m\.|coll[ei]|col|collina|colletto|pogg[io]\w*|cim[ae]|serr[ae]|cozzo|toppo|copp[ao]|morrone|pizzo|montagn\w*|monticell[oi]|cerro|tuoro)\b",re.I)
# Names that belong to a valley, a plain or a building, not to a hill.
OTHER=re.compile(r"^(val|valle|vallone|valli|fosso|pian[aeo]?|piani|zona|limite|crossodromo|ex|area|parcheggio|stazione|bivio|lago|laghetto|ponte|mulino|molino|cimitero|cava|rifugio|via|strada|piazz\w*)\b|\(|.{31}",re.I)
P=[p for p in json.load(open(SITE)) if len(p)<10]
places=[]
for i,la,lo,t in pickle.load(open('loc.pkl','rb')):
    if t.get('natural') or OTHER.search(t['name']):continue
    places.append((0 if HILL.match(t['name']) else 3,t['name'],la,lo,f'n{i}'))
for d in pickle.load(open('div.pkl','rb')):
    if d['subtype']!='locality' or d['class'] not in('town','village','hamlet'):continue
    g=wkb.loads(d['geometry']);n=d['names']['primary']
    if OTHER.search(n):continue
    places.append((0 if HILL.match(n) else 1 if d['class']!='hamlet' else 2,n,g.y,g.x,d['sources'][0]['record_id'].split('@')[0]))
def metres(r,c,r2,c2):return math.hypot((r-r2)*30.9,(c-c2)*30.9*math.cos((N-r/3600)*math.pi/180))
cells=collections.defaultdict(list)
for p in P:cells[p[1]//30,p[2]//30].append((p[1],p[2],p[0].lower()))
around=lambda r,c:(q for i in(-1,0,1) for j in(-1,0,1) for q in cells[r//30+i,c//30+j])
out=[];why=collections.Counter()
for rank,name,la,lo,i in sorted(places):
    name=name.strip(); r,c=round((N-la)*3600),round((lo-W)*3600)
    if not(200<r<G.shape[0]-200 and 200<c<G.shape[1]-200) or G[r,c]<=0:why['outside']+=1;continue
    # The most prominent top within reach.
    NEAR,DROP=REACH[rank];mr,mc=round(r/3),round(c/3);best=None
    for a in range(mr-6,mr+7):
        for b in range(mc-8,mc+9):
            if pr[a,b]>=RISE and metres(r,c,a*3,b*3)<=NEAR+45 and(best is None or pr[a,b]>best[0]):best=(int(pr[a,b]),a*3,b*3)
    if not best:why['not on a top']+=1;continue
    m,a,b=best;w=G[a-2:a+3,b-2:b+3];k=np.unravel_index(w.argmax(),w.shape);a,b=int(a-2+k[0]),int(b-2+k[1]);h=int(w.max())
    if h-int(G[r-1:r+2,c-1:c+2].max())>DROP:why['too far below']+=1;continue
    if any(metres(a,b,q[0],q[1])<APART or(q[2]==name.lower() and metres(a,b,q[0],q[1])<1500) for q in around(a,b)):why['already named']+=1;continue
    cells[a//30,b//30].append((a,b,name.lower()));out.append([name,a,b,h,1,h,m,'',i,1]);why[('hill word','village','hamlet','locality')[rank]]+=1
print(len(P),'summits,',len(out),'hills added',dict(why))
A=sorted(P+out,key=lambda x:-x[6])
open(SITE,'w').write('[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in A)+'\n]')
print(os.path.getsize(SITE))
for n,la,lo in(('Arce',41.588,13.577),('Sora',41.718,13.613),('Pescasseroli',41.808,13.789)):print(n,[(o[0],o[3],o[6]) for o in out if metres(o[1],o[2],(N-la)*3600,(lo-W)*3600)<10000])
