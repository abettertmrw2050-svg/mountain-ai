# Named localities and hills of central Italy from the OpenStreetMap planet table on Amazon S3. Takes about 40 minutes: python3 places.py 5
import pyarrow.orc as orc, pyarrow.fs as fs, pyarrow as pa, pyarrow.compute as pc, numpy as np, os,sys,time,pickle,re
from concurrent.futures import ProcessPoolExecutor,ThreadPoolExecutor
K='osm-pds/2026/planet-261221.orc'
WORD=r"^(monte|monti|m\.|colle|colli|col|collina|colletto|poggio|poggi|poggetto|cima|cime|serra|serre|costa|cozzo|toppo|coppa|coppo|morrone|pizzo|montagna|montagnola|monticello|monticelli|cerro|tuoro|ripa|rocca|piz|punta|pizzuto|la montagna|il monte|il colle|il poggio|croce|castel|castello|civita|montarozzo|macchia|selva)\b"
import threading
TL=threading.local()
def one(i):
    f=getattr(TL,'f',None)
    for k in range(4):
        try:
            if f is None: f=orc.ORCFile(fs.S3FileSystem(anonymous=True,region='us-east-1',proxy_options=os.environ['HTTPS_PROXY'],tls_ca_file_path=os.path.expanduser('~/.ccr/ca-bundle.crt')).open_input_file(K)); TL.f=f
            t=f.read_stripe(i,columns=['type','tags'])
            if pa.table(t)['type'][0].as_py()!='node': return i,None
            m=t.column(t.schema.get_field_index('tags'));o=np.asarray(m.offsets);key=m.keys;val=m.items
            a=pc.and_(pc.equal(key,'place'),pc.is_in(val,pa.array(['locality','isolated_dwelling','farm','hamlet'])))
            b=pc.and_(pc.equal(key,'natural'),pc.is_in(val,pa.array(['peak','hill','ridge','volcano'])))
            h=np.flatnonzero(np.asarray(pc.or_(a,b).to_numpy(zero_copy_only=False)))
            if not len(h): return i,[]
            r=np.searchsorted(o,h+o[0]*0,'right')-1
            nm=[]
            for q,x in zip(r,h):
                d=dict(zip(key.slice(o[q],o[q+1]-o[q]).to_pylist(),val.slice(o[q],o[q+1]-o[q]).to_pylist()))
                if 'name' in d and (d.get('natural') or re.match(WORD,d['name'],re.I) or d.get('place')=='locality'): nm.append((q,d))
            if not nm: return i,[]
            g=f.read_stripe(i,columns=['id','lat','lon']);ix=pa.array([q for q,_ in nm]);g=g.take(ix).to_pydict()
            return i,[(a,float(b),float(c),d) for a,b,c,(_,d) in zip(g['id'],g['lat'],g['lon'],nm) if b is not None and 40.3<b<45 and 9.2<c<17]
        except Exception as e: err=e; f=None
    return i,repr(err)
def part(k):
    N=int(sys.argv[1]);out=[];bad=[];t=time.time()
    with ThreadPoolExecutor(8) as p:
        for n,(i,r) in enumerate(p.map(one,range(k,4652,N))):
            if isinstance(r,str):bad.append((i,r))
            elif r:out+=r
            if n%100==0:print(k,i,len(out),len(bad),round(time.time()-t),flush=True)
    pickle.dump(out,open(f'loc{k}.pkl','wb'));return out,bad
if __name__=='__main__':
    with ProcessPoolExecutor(5) as p: R=list(p.map(part,range(5)))
    out=[x for r in R for x in r[0]];bad=[x for r in R for x in r[1]];pickle.dump(out,open('loc.pkl','wb'));print('DONE',len(out),len(bad),bad[:3])
