import osmium,pickle,json
segs=pickle.load(open('/root/data/segment.pkl','rb'))
ways={}
for s in segs:
    for q in s['sources']:
        if q['record_id'] and q['record_id'][0]=='w': ways.setdefault(int(q['record_id'][1:].split('@')[0]),[]).append(s)
pickle.dump({k:[s['id'] for s in v] for k,v in ways.items()},open('/root/data/w2s.pkl','wb'))
out=[]
fp=osmium.FileProcessor('/root/data/rel.osm.pbf',osmium.osm.RELATION).with_filter(osmium.filter.KeyFilter('route'))
for r in fp:
    if r.tags.get('route') in('hiking','foot','bicycle','mtb','ski','piste','horse','snowshoe'):
        m=[(x.type,x.ref,x.role) for x in r.members]
        n=sum(1 for t,i,_ in m if t=='w' and i in ways)
        if n: out.append(dict(id=r.id,ver=r.version,ts=str(r.timestamp),tags=dict(r.tags),m=m,n=n))
pickle.dump(out,open('/root/data/routes.pkl','wb'))
print(len(ways),len(out))
for o in sorted(out,key=lambda o:(o['tags'].get('ref') or '~',)):
    t=o['tags'];print(o['id'],t.get('route'),t.get('network'),t.get('ref'),'|',t.get('name'),'|',t.get('from'),'>',t.get('to'),'|',t.get('cai_scale'),t.get('operator'),t.get('website') or t.get('source'),f"{o['n']}/{len(o['m'])}",o['ts'][:10])
