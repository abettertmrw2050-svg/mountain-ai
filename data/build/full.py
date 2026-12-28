# Independent check: line of sight to every peak on the full 30 m terrain, no coarse levels.
import numpy as np,json
from numba import njit,prange
G=np.load('G.npy');G=np.maximum(G,0)
P=json.load(open('site/peaks.json'));O=json.load(open('vis.json'));R=6371000.
A=np.array([[45-p[1]/3600,9+p[2]/3600,p[5]] for p in P])
@njit
def hh(G,la,lo):
    y=(45-la)*3600;x=(lo-9)*3600;r=int(y);c=int(x)
    if y<0 or x<0 or r>=G.shape[0]-1 or c>=G.shape[1]-1:return 0.
    v=y-r;u=x-c
    return (G[r,c]*(1-u)+G[r,c+1]*u)*(1-v)+(G[r+1,c]*(1-u)+G[r+1,c+1]*u)*v
@njit(parallel=True)
def los(G,A,la,lo,eye):
    n=len(A);o=np.full(n,-99.);D=np.zeros(n);q=np.pi/180
    a=np.array([np.cos(la*q)*np.cos(lo*q),np.cos(la*q)*np.sin(lo*q),np.sin(la*q)])
    for i in prange(n):
        b=np.array([np.cos(A[i,0]*q)*np.cos(A[i,1]*q),np.cos(A[i,0]*q)*np.sin(A[i,1]*q),np.sin(A[i,0]*q)])
        w=np.arccos(min(1.,a[0]*b[0]+a[1]*b[1]+a[2]*b[2]));d=w*R;D[i]=d
        if d>150000 or d<150:continue
        k=.87/(2*R);s=(A[i,2]-eye-d*d*k)/d;own=max(90.,d*.012);x=100.;m=-9.
        while x<d-own:
            f=x/d;p=np.sin((1-f)*w)/np.sin(w);t=np.sin(f*w)/np.sin(w);X=p*a[0]+t*b[0];Y=p*a[1]+t*b[1];Z=p*a[2]+t*b[2]
            h=hh(G,np.arcsin(Z)/q,np.arctan2(Y,X)/q);g=(h-eye-x*x*k)/x
            if g>m:m=g
            x+=25
        o[i]=(np.arctan(s)-np.arctan(m))/q
    return o,D
for n,v in O.items():
    m,D=los(G,A,v['la'],v['lo'],v['eye']);S={(x[0],round(x[1],5),round(x[2],5)) for x in v['vis']}
    e=np.array([(p[0],round(45-p[1]/3600,5),round(9+p[2]/3600,5)) in S for p in P]);t=m>0;c=m>-90
    print(n,'engine',e.sum(),'full',t.sum(),'both',(e&t).sum(),'extra in engine',(e&~t).sum(),'missed',(~e&t).sum(),'extra by >0.05deg',(e&(m<-.05)).sum(),'missed by >0.05',(~e&(m>.05)).sum())
    I=np.where(e&(m<-.05))[0][:6];print('  ',[(P[i][0],round(D[i]/1000,1),round(m[i],2)) for i in I])
    I=np.where(~e&(m>.05))[0][:6];print('  ',[(P[i][0],round(D[i]/1000,1),round(m[i],2)) for i in I])
