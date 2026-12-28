"""Builds the static data for the panorama page from Copernicus GLO-30 and OpenStreetMap peaks (via Overture)."""
import numpy as np,pickle,json,struct,zlib,os,shutil
from numba import njit
from shapely.geometry import box
from shapely.ops import unary_union
from shapely import prepared
W,N=9,45
G=np.load('G.npy'); G=np.maximum(G,0)
R=pickle.load(open('reg.pkl','rb')); PILOT=['IT-52','IT-55','IT-57','IT-62','IT-65']
area=unary_union([R[k][1] for k in PILOT]).simplify(.002); near=prepared.prep(area.buffer(.1))
def png(path,a):
    """16-bit grey PNG, best of filters none/sub/up/paeth over the whole tile"""
    h,w=a.shape; b=np.zeros((h,w*2),np.uint8); b[:,0::2]=a>>8; b[:,1::2]=a&255
    x=b.astype(np.int16); L=np.zeros_like(x);L[:,2:]=x[:,:-2]; U=np.zeros_like(x);U[1:]=x[:-1]; C=np.zeros_like(x);C[1:,2:]=x[:-1,:-2]
    p=L+U-C; pa,pb,pc=abs(p-L),abs(p-U),abs(p-C); pr=np.where((pa<=pb)&(pa<=pc),L,np.where(pb<=pc,U,C))
    best=None
    for t,q in((1,L),(2,U),(4,pr)):
        raw=np.concatenate([np.full((h,1),t,np.uint8),(x-q).astype(np.uint8)],1).tobytes(); z=zlib.compress(raw,9)
        if best is None or len(z)<len(best):best=z
    ch=lambda n,d:struct.pack('>I',len(d))+n+d+struct.pack('>I',zlib.crc32(n+d))
    open(path,'wb').write(b'\x89PNG\r\n\x1a\n'+ch(b'IHDR',struct.pack('>IIBBBBB',w,h,16,0,0,0,0))+ch(b'IDAT',best)+ch(b'IEND',b''))
    return len(best)
@njit
def pool(G,k):
    h=(G.shape[0]-1)//k+1;w=(G.shape[1]-1)//k+1;o=np.zeros((h,w),np.int16);r=k//2
    for i in range(h):
        for j in range(w):
            m=0
            for a in range(max(0,i*k-r),min(G.shape[0],i*k+r+1)):
                for b in range(max(0,j*k-r),min(G.shape[1],j*k+r+1)):
                    if G[a,b]>m:m=G[a,b]
            o[i,j]=m
    return o
M=pool(G,3); F=pool(G,12); print(M.shape,F.shape)
@njit
def prominence(M,order):
    h,w=M.shape; par=np.full(h*w,-1,np.int32); top=np.zeros(h*w,np.int32); prom=np.zeros(h*w,np.int16); f=M.ravel()
    def find(a):
        while par[a]!=a: par[a]=par[par[a]]; a=par[a]
        return a
    for c in order:
        if f[c]<=0:break
        par[c]=c;top[c]=c;y=c//w;x=c%w
        for dy in(-1,0,1):
            for dx in(-1,0,1):
                yy=y+dy;xx=x+dx
                if yy<0 or xx<0 or yy>=h or xx>=w:continue
                n=yy*w+xx
                if par[n]<0 or n==c:continue
                a=find(n);b=find(c)
                if a==b:continue
                if f[top[a]]<f[top[b]] or(f[top[a]]==f[top[b]] and top[a]>top[b]):a,b=b,a
                prom[top[b]]=f[top[b]]-f[c]; par[b]=a
    for c in order[:1]:prom[c]=f[c]
    return prom.reshape(h,w)
pr=prominence(M,np.argsort(-M.ravel(),kind='stable').astype(np.int32))
P=pickle.load(open('P.pkl','rb')); rows=[]; bad=0
named=sorted((p for p in P if p['n'] and 9.2<=p['lon']<=16.9 and 40.3<=p['lat']<=44.95),key=lambda p:-(p['e'] or 0))
seen={}
for p in named:
    r=(N-p['lat'])*3600;c=(p['lon']-W)*3600; ri,ci=round(r),round(c)
    w=G[ri-3:ri+4,ci-3:ci+4]; k=np.unravel_index(w.argmax(),w.shape); hs=int(w.max()); rs,cs=ri-3+k[0],ci-3+k[1]
    if hs<=0:continue
    e=p['e'];ap=0
    if e is None:e,ap=hs,1
    elif abs(e-hs)>max(60,.06*e): e,ap,bad=hs,1,bad+1       # map height contradicts the terrain: show the terrain height
    key=(p['n'].lower(),int(rs)//12,int(cs)//12)
    if key in seen:continue
    seen[key]=1
    mr,mc=round(rs/3),round(cs/3); q=pr[max(0,mr-3):mr+4,max(0,mc-3):mc+4]; j=np.unravel_index(q.argmax(),q.shape); pm=int(q.max()); q[j]=0
    rows.append([p['n'],int(rs),int(cs),int(e),ap,hs,max(pm,1),p['w'] or ''])
rows.sort(key=lambda x:-x[6])
open('site/peaks.json','w').write('[\n'+',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in rows)+'\n]')
print('peaks',len(rows),'approx',sum(r[4] for r in rows),'contradicted',bad); print(rows[:12])
shutil.rmtree('site/t',ignore_errors=True);os.makedirs('site/t'); idx={'near':[],'mid':[]}
from multiprocessing import get_context
def near_tile(k): i,j=k; return png(f'site/t/n{i}-{j}.png',G[i*1440:i*1440+1441,j*1440:j*1440+1441].astype(np.uint16))
def mid_tile(k): i,j=k; return png(f'site/t/m{i}-{j}.png',M[i*1200:i*1200+1201,j*1200:j*1200+1201].astype(np.uint16))
nt=[(i,j) for i in range(12) for j in range(20) if near.intersects(box(W+j*.4,N-(i+1)*.4,W+(j+1)*.4,N-i*.4))]
mt=[(i,j) for i in range(5) for j in range(8) if M[i*1200:i*1200+1201,j*1200:j*1200+1201].max()>0]
with get_context('fork').Pool(4) as pool4:
    a=pool4.map(near_tile,nt,1);b=pool4.map(mid_tile,mt,1)
idx['near']=[f'{i}-{j}' for i,j in nt];idx['mid']=[f'{i}-{j}' for i,j in mt]
print('near',len(a),sum(a)/1e6,max(a),'mid',len(b),sum(b)/1e6,max(b),'far',png('site/t/far.png',F.astype(np.uint16))/1e6)
out=[]
for g in(area.simplify(.01).geoms if area.geom_type=='MultiPolygon' else [area.simplify(.01)]):
    if g.area>.002:out.append([[round(x,3),round(y,3)] for x,y in g.exterior.coords])
idx['pilot']=out; json.dump(idx,open('site/index.json','w'),separators=(',',':')); print(os.path.getsize('site/index.json'),os.path.getsize('site/peaks.json'))
