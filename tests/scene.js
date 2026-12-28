// writes sim scene: terrain bands seen from a place
const fs=require('fs'),S=__dirname+'/../site/',E=require(S+'engine.js');
const load=async n=>{const b=fs.readFileSync(S+n);return b.buffer.slice(b.byteOffset,b.byteOffset+b.length)};
fs.mkdirSync(__dirname+'/scenes',{recursive:true});
(async()=>{const T=new E.Terrain(load,JSON.parse(fs.readFileSync(S+'index.json')));await T.start();
for(const [n,la,lo] of [['arce',41.5869,13.5735],['sora',41.7185,13.6137],['pesca',41.8081,13.7894],['rocca',41.5525,13.6670]]){await T.around(la,lo);const V=await E.trace(T,la,lo),R=E.RAYS,D=[600,2000,5000,12000,30000,1e9],bands=D.map(d=>{const a=[];for(let i=0;i<R;i++)a.push(+Math.max(-30,E.cover(V,i/R*360,d)).toFixed(3));return a});
const vis=E.visible(V,JSON.parse(fs.readFileSync(S+'peaks.json')),T).slice(0,60).map(p=>[p.name,+p.bearing.toFixed(1),+p.angle.toFixed(2),+p.size.toFixed(1)]);
fs.writeFileSync(__dirname+'/scenes/'+n+'.json',JSON.stringify({lat:la,lon:lo,bands,vis}));
let s=[];for(let b=0;b<360;b+=15){const w=[];for(let k=-20;k<=20;k++)w.push(bands[5][0]);0&&s.push(b+':'+Math.max(...w).toFixed(1)+'/'+(Math.max(...w)-Math.min(...w)).toFixed(1))}}})();
