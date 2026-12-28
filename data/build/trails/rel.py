import sys;sys.path.insert(0,'/root/work')
import pbf,os
from concurrent.futures import ThreadPoolExecutor
s=pbf.bisect('w',10**15)
print('relations start ~',s,(pbf.SIZE-s)/1e9,'GB',flush=True)
b=pbf.rng(s,s+4000000);s+=pbf.sync(b)
C=32*2**20;parts=[(a,min(pbf.SIZE,a+C)) for a in range(s,pbf.SIZE,C)]
with open('/root/data/rel.osm.pbf','wb') as f, ThreadPoolExecutor(12) as ex:
    f.write(pbf.head())
    for d in ex.map(lambda p:pbf.rng(*p),parts): f.write(d)
print(os.path.getsize('/root/data/rel.osm.pbf'))
