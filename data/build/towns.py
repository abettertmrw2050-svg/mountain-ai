import pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc, os, pickle, json
from shapely import wkb,prepared
from shapely.ops import unary_union
s=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ['HTTPS_PROXY'],tls_ca_file_path=os.path.expanduser('~/.ccr/ca-bundle.crt'))
d=ds.dataset('overturemaps-us-west-2/release/2026-12-16.0/theme=divisions/type=division/',filesystem=s,format='parquet')
print(d.schema.names)
t=d.to_table(filter=(pc.field('country')=='IT')&(pc.field('subtype').isin(['locality','county','localadmin'])),columns=['names','subtype','class','population','geometry']).to_pylist()
R=pickle.load(open('reg.pkl','rb'));a=prepared.prep(unary_union([R[k][1] for k in ['IT-52','IT-55','IT-57','IT-62','IT-65']]))
o={}
import collections;print(collections.Counter((x['subtype'],x['class']) for x in t))
for x in t:
  g=wkb.loads(x['geometry'])
  if x['subtype']!='locality' or not a.contains(g):continue
  k=(x['names']['primary'],round(g.x,1),round(g.y,1))
  r=[x['names']['primary'],round(g.y,4),round(g.x,4),x['population'] or 0]
  if k not in o or o[k][3]<r[3]:o[k]=r
o=sorted(o.values(),key=lambda r:-r[3]);print(len(o),o[:15])
open('towns.json','w').write('[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in o)+'\n]');print(os.path.getsize('towns.json'))
