import pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc, os, pickle
from shapely import wkb
s=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ['HTTPS_PROXY'],tls_ca_file_path=os.path.expanduser('~/.ccr/ca-bundle.crt'))
d=ds.dataset('overturemaps-us-west-2/release/2026-12-16.0/theme=divisions/type=division_area/',filesystem=s,format='parquet')
F=(pc.field('country')=='IT')&(pc.field('subtype')=='region')&(pc.field('class')=='land')
t=d.to_table(filter=F,columns=['names','region','geometry']).to_pylist()
R={x['region']:(x['names']['primary'],wkb.loads(x['geometry'])) for x in t}
print({k:v[0] for k,v in R.items()}); pickle.dump(R,open('reg.pkl','wb'))
