from link import *
import pickle
H=[]
for q in pickle.load(open('/root/data/building.pkl','rb')):
    nm=q['names']['primary']
    if re.search('rifugio|stazzo',nm,re.I) and not re.search('ristorante',nm,re.I):
        g=transform(T,wkb.loads(q['geometry'])).centroid;H.append((nm,q['sources'][0]['record_id'].split('@')[0],g))
ch='n26863897 n26863932 n2392713449 n1323033863 n2365956252 n6609116005 n1325281787 n1342727064 n1325310595 n1327345091 n1324420110 n6044116102 n2373126885 n1330100338 n7454314581 n1930903441 n2964342856 n1919933314 n3114739228 n3377735593 n1792964162 n3350656923'.split()
PP={p['osm_id']:p for p in P}
for c in ch:
    p=PP[c];q=Point(T(p['lon'],p['lat']))
    n=sorted((round(g.distance(q)/1000,2),r['tags'].get('ref'),i,r['tags'].get('cai_scale'),r['tags'].get('from'),r['tags'].get('to')) for i,(r,g) in G.items() if g.distance(q)<1000 and r['tags'].get('ref'))
    print(c,p['name'],p['height_m'],'\n   ',n[:6],'\n   ',sorted((round(g.distance(q)/1000,1),a,b) for a,b,g in H if g.distance(q)<4500)[:4])
