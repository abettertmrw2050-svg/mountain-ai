import pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.compute as pc, os, pickle,sys
s=fs.S3FileSystem(anonymous=True,region='us-west-2',proxy_options=os.environ['HTTPS_PROXY'],tls_ca_file_path=os.path.expanduser('~/.ccr/ca-bundle.crt'))
R='overturemaps-us-west-2/release/2026-12-16.0/'
x=lambda k:pc.field('bbox',k)
F=(x('xmin')>13.45)&(x('xmin')<14.15)&(x('ymin')>41.55)&(x('ymin')<42.05)
for th,ty in [("buildings","building")]:
    d=ds.dataset(f'{R}theme={th}/type={ty}/',filesystem=s,format='parquet')
    r=[q for q in d.to_table(filter=F&pc.field("names").is_valid(),columns=["id","names","subtype","class","sources","geometry","bbox"]).to_pylist()];pickle.dump(r,open(f"/root/data/{ty}.pkl","wb"))
    import collections
    print(ty,len(r))
