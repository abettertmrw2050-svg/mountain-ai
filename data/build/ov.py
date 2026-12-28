import pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc, os, collections, pickle,struct
from urllib.parse import urlparse
s=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ['HTTPS_PROXY'],tls_ca_file_path=os.path.expanduser('~/.ccr/ca-bundle.crt'))
d=ds.dataset('overturemaps-us-west-2/release/2026-12-16.0/theme=base/type=land/',filesystem=s,format='parquet')
print(d.schema.to_string()[:2500])
b=pc.field('bbox')
F=(pc.field('bbox','xmin')>9.5)&(pc.field('bbox','xmin')<17)&(pc.field('bbox','ymin')>40.3)&(pc.field('bbox','ymin')<45)&(pc.field('subtype')=='physical')
t=d.to_table(filter=F,columns=['id','names','elevation','class','wikidata','source_tags','sources','geometry'])
r=t.to_pylist(); print(len(r)); pickle.dump(r,open('land.pkl','wb'))
print(collections.Counter(x['class'] for x in r))
P=[x for x in r if x['class'] in('peak','volcano','hill')]
print(len(P)); print(P[:3])
