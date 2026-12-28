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
