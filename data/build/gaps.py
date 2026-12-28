import pickle,collections,json
from shapely import wkb,prepared
R=pickle.load(open('reg.pkl','rb')); L=pickle.load(open('land.pkl','rb'))
W=['IT-52','IT-55','IT-57','IT-62','IT-65']
G={k:(R[k][0],prepared.prep(R[k][1])) for k in W}
P=[];C=collections.defaultdict(collections.Counter)
for x in L:
  if x['class'] not in('peak','volcano','hill'):continue
  g=wkb.loads(x['geometry'])
  if g.geom_type!='Point': g=g.centroid
  n=(x['names'] or {}).get('primary'); tags=dict(x['source_tags'] or [])
  r=next((k for k in W if G[k][1].contains(g)),None)
  P.append(dict(n=n,lon=g.x,lat=g.y,e=x['elevation'],tele=tags.get('ele'),w=x['wikidata'],r=r,c=x['class'],id=x['sources'][0]['record_id'],tags=tags))
  if r:
    c=C[G[r][0]]
    for c in(C[G[r][0]],C['ALL']):
      c['total']+=1;c['noname']+=n is None;c['noele']+=x['elevation'] is None;c['nowd']+=x['wikidata'] is None
      c['named_noele']+=(n is not None and x['elevation'] is None);c['named_low']+=(n is not None and (x['elevation'] or 9999)<600);c['both_missing']+=(n is None and x['elevation'] is None)
for k,v in C.items():print(k,dict(v))
pickle.dump(P,open('P.pkl','wb'))
print([ (p['n'],p['tele']) for p in P if p['r'] and p['e'] is None and p['tele']][:10])
print([ (p['n'],p['e'],p['c'],p['w']) for p in P if p['n'] and any(s in p['n'] for s in('Corno Grande','Monte Amaro','Soratte','Terminillo','Monte Vettore','Monte Cimone','Monte Amiata','Monte Cavo','Corno Piccolo'))])
