import json,pickle,os
P=pickle.load(open('P.pkl','rb'));Q=json.load(open('site/peaks.json'))
g={};used=set()
for p in P:
    if p['n']:g.setdefault(p['n'],[]).append(p)
out=[]
for q in Q:
    la,lo=45-q[1]/3600,9+q[2]/3600
    p=min((p for p in g[q[0]] if p['id'] not in used),key=lambda p:(p['lat']-la)**2+(p['lon']-lo)**2); assert abs(p['lat']-la)<.002 and abs(p['lon']-lo)<.002,q
    used.add(p['id']);i=p['id'].split('@')[0]; q[8:]=[i]
    out.append(dict(osm_id=i,name=q[0],height_m=q[3],height_approx=bool(q[4]),lat=round(p['lat'],6),lon=round(p['lon'],6),prominence_m=q[6],wikidata=q[7] or None))
assert len({o['osm_id'] for o in out})==len(out),len(out)-len({o['osm_id'] for o in out})
f=lambda R:'[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in R)+'\n]'
open('site/peaks.json','w').write(f(Q));os.makedirs('/mnt/project-files/panorama/',exist_ok=True);open('/mnt/project-files/panorama/peaks-osm.json','w').write(f(out))
import collections;print(len(out),collections.Counter(o['osm_id'][0] for o in out))
n=[o for o in out if ((o['lat']-41.808)**2+((o['lon']-13.789)*.745)**2)**.5*111<25];print('near Pescasseroli',len(n),sum(1 for o in n if o['wikidata']));print([(o['name'],o['height_m'],o['wikidata']) for o in n[:15]])
