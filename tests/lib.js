const fs=require('fs'),E=require('../site/engine.js');
const idx=JSON.parse(fs.readFileSync(__dirname+'/../site/index.json')),peaks=JSON.parse(fs.readFileSync(__dirname+'/../site/peaks.json'));
const load=async n=>{const b=fs.readFileSync(__dirname+'/../site/'+n);return b.buffer.slice(b.byteOffset,b.byteOffset+b.length)};
module.exports=async()=>{const T=new E.Terrain(load,idx);await T.start();return{E,T,peaks,view:async(la,lo)=>{await T.around(la,lo);const V=await E.trace(T,la,lo);return{V,vis:E.visible(V,peaks,T)}}}};
