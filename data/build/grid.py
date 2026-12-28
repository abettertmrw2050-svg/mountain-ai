import rasterio,glob,re,numpy as np
from concurrent.futures import ThreadPoolExecutor as T
W=9;N=45
G=np.zeros((5*3600+1,8*3600+1),np.int16)
def f(p):
  a,o=map(int,re.search(r'N(\d+)_00_E(\d+)',p).groups())
  if o>16:return
  d=rasterio.open(p).read(1); r=(N-a-1)*3600;c=(o-W)*3600
  G[r:r+3600,c:c+3600]=np.round(d)
with T(4) as t:list(t.map(f,glob.glob('dem/*.tif')))
np.save('G.npy',G);print(G.shape,G.min(),G.max())
import pickle
P=pickle.load(open('P.pkl','rb'))
D=[];
for p in P:
  if not p['r'] or p['e'] is None:continue
  r=round((N-p['lat'])*3600);c=round((p['lon']-W)*3600)
  D.append((G[r-3:r+4,c-3:c+4].max()-p['e'],p['e'],p['n']))
d=np.array([x[0] for x in D]);e=np.array([x[1] for x in D])
for lo,hi in((0,600),(600,1200),(1200,3000)):
  s=d[(e>=lo)&(e<hi)];print(lo,len(s),'pct 5/25/50/75/95',np.percentile(s,[5,25,50,75,95]),'within 20m',np.mean(abs(s)<=20))
print(sorted(D,key=lambda x:-abs(x[0]))[:25])
