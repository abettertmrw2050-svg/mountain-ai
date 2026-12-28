import struct,urllib.request,osmium,io,sys,re
U='https://osm-planet-us-west-2.s3.us-west-2.amazonaws.com/planet/pbf/2026/planet-261221.osm.pbf'
SIZE=96568245666
def rng(a,b):
    for k in range(5):
        try:
            return urllib.request.urlopen(urllib.request.Request(U,headers={'Range':f'bytes={a}-{b-1}'}),timeout=120).read()
        except Exception as e: err=e
    raise err
def hdr(buf,i):
    n=struct.unpack('>I',buf[i:i+4])[0]
    if n>200 or i+4+n>len(buf): return None
    h=buf[i+4:i+4+n]; j=h.find(b'\x18')
    # parse fields
    p=0;ds=None
    while p<len(h):
        t=h[p];p+=1
        if t in(0x0a,0x12):
            l=h[p];p+=1+l
        elif t==0x18:
            v=s=0
            while True:
                b=h[p];p+=1;v|=(b&127)<<s;s+=7
                if b<128:break
            ds=v
        else:return None
    return 4+n,ds
def sync(buf,i=0):
    while True:
        j=buf.find(b'\x0a\x07OSMData',i)
        if j<4: return None if j<0 else sync(buf,j+1)
        h=hdr(buf,j-4)
        if h: return j-4
        i=j+1
HEAD=None
def head():
    global HEAD
    if HEAD is None:
        b=rng(0,200000);n,d=hdr(b,0);HEAD=b[:n+d]
    return HEAD
def first(off):
    """first complete blob at/after off -> (offset, len, type, firstid)"""
    b=rng(off,min(SIZE,off+4000000));i=sync(b)
    if i is None: return None
    n,d=hdr(b,i)
    blob=b[i:i+n+d]
    if len(blob)<n+d: blob=rng(off+i,off+i+n+d)
    for o in osmium.FileProcessor(osmium.io.FileBuffer(head()+blob,'osm.pbf')):
        return off+i,n+d,o.type_str(),o.id
def bisect(typ,id):
    o='nwr';key=(o.index(typ),id);lo=0;hi=SIZE
    while hi-lo>300000:
        m=(lo+hi)//2;f=first(m)
        if f is None or (o.index(f[2]),f[3])>key: hi=m
        else: lo=f[0] if f[0]>m else m
    return lo
