// Compares the engine with labelled photo panoramas on panorama-photo.net. Labels are in left-to-right order.
const S=[
['Monte Cotento (33252)',41.911612,13.330479,['Monte Autore 1855','Monte Tarino 1961','Cima di Vallevona 1818','Monte Rotondo 1993','Monte Morrone 2141','Murolungo 2184','Monte di Sevice 2355','Monte Velino 2486','Monte Cafornia 2424','Corno Grande 2912','Monte Magnola 2220','Monte Camicia 2564','Sperone dei Tiburtini 2128','Punta Macerola 2258','Monte Tino 1921','Monte Sirente 2348','Monte Etra 1818','Monte San Nicola 2012']],
['Gianicolo, Rome (34641)',41.896747,12.461596,['Monte Tancia 1292','Monte Corno 1735','Monte Macchialaveta 1824',"Cima di Vall'Organo 2090",'Vetta Sassetelli 2139','Terminillo 2217 78','Monte Elefante 2015','Monte Giano 1817','Monte Nuria 1888','Monte Nurietta 1884','Monte Serrapopolo 1183','Colle Pietropaolo 1217','Monte Pellecchia 1370','Monte Gennaro 1272']],
['Mamma Rosa, Maiella (33257)',42.172558,14.111461,['Blockhaus 2140','Monte Rotondo 2658','Pescofalcone 2646','Morrone 2068 13','Sirente 2348 41','Velino 2486 60','Monte Ocre 2202 56','Terminillo 2217 97','Pizzo Cefalone 2533','Corno Grande 2912 56','Monte Prena 2561','Monte Camicia 2564','Monte Girella 1814 78',"Ascensione 1103 96"]],
['San Gemini (34423)',42.6131,12.5460,['Monte Tilia 1775','Monte Corno 1735','Monte di Cambio 2081','Monte Macchialaveta 1824','Terminillo 2217','Terminilluccio 1864','Il Monte 769','La Montagnola 1060','Monte Lupara 1231','Abbruciaticcio 1176','Cima di Macchialunga 1160','Monte Lacerone 1087','Monte Porco Morto 1258','Monte Cosce 1114','Monte San Pancrazio 1027']],
["Val d'Orcia below Pienza (34913)",43.06051,11.66467,['Poggio Zoccolino 1035','Poggio Seragio 1117','Amiata 1733 19.5','La Montagnola 1571 21','Poggio alle Case 614']],
['Colline senesi (30353)',43.347703,11.550564,['Radicofani 896','Monte Amiata 1738 51.4','La Montagnola 1571','Monte Labbro 1193']],
['Monte Sirente (29814)',0,0,['Monte Velino 2486 19','Monte Rotondo 2062','Monte Cefalone 2142','Monte Ocre 2209','Corno Grande 2912 36','Monte Prena 2561','Monte Camicia 2564','Cappucciata 1801','Monte Picca 1405','Monte Rotondo 1731','Monte Morrone 2061','Monte Amaro 2793 40','Monte Porrara 2137','Castellina 2277','Monte Genzana 2170 32','Cima della Terrata 2208','Pizzo Deta 2041','Monte Passeggio 2064','Monte Etra 1818','Monte Viglio 2156 35','Monte Cotento 2015','Monte Tino 1923','Monte Tarino 1961','Monte Autore 1855']]];
require('./lib.js')().then(async({view,E,peaks})=>{
 const si=peaks.find(p=>p[0]==='Monte Sirente'); S[6][1]=45-si[1]/3600;S[6][2]=9+si[2]/3600;
 const norm=s=>s.toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g,'');
 let tot=0,hit=0,turned=0;const TURNED=0;
 for(const[n,la,lo,L]of S){const{V,vis}=await view(la,lo);let ok=0,prev=null,out=0;console.log(`\n${n} eye ${V.eye.toFixed(0)} m`);
  for(const x of L){const m=x.match(/^(.*?) (\d+)(?: ([\d.]+))?$/),q=norm(m[1]),h=+m[2],km=+m[3]||0;
   const c=peaks.map(p=>({p,...E.toward(la,lo,45-p[1]/3600,9+p[2]/3600)})).filter(o=>norm(o.p[0]).includes(q)&&Math.abs(o.p[3]-h)<=25&&o.distance<150000).sort((a,b)=>Math.abs(a.p[3]-h)-Math.abs(b.p[3]-h));
   const v=vis.filter(p=>norm(p.name).includes(q)&&Math.abs(p.height-h)<=25).sort((a,b)=>Math.abs(a.height-h)-Math.abs(b.height-h))[0];tot++;
   if(v){ok++;hit++;let d=prev==null?0:((v.bearing-prev+540)%360)-180;const bad=d<-0.05;if(bad){out++;turned++}prev=v.bearing;console.log(`  ok   ${x} -> ${v.name} ${v.height} ${(v.distance/1000).toFixed(1)}km ${v.bearing.toFixed(1)}°${bad?'  ORDER '+d.toFixed(1):''}${km&&Math.abs(v.distance/1000-km)>1.5?'  DIST':''}`)}
   else if(c[0]){const o=c[0],a=Math.atan((o.p[5]-V.eye-E.drop(o.distance))/o.distance)/E.RAD;console.log(`  HIDDEN ${x} -> ${o.p[0]} ${o.p[3]} ${(o.distance/1000).toFixed(1)}km ${o.bearing.toFixed(1)}° angle ${a.toFixed(2)} cover ${E.cover(V,o.bearing,o.distance-Math.max(90,o.distance*.012)).toFixed(2)}`)}
   else console.log('  NODATA',x,'|',peaks.filter(p=>norm(p[0]).includes(q)).slice(0,4).map(p=>p[0]+' '+p[3]).join('; '))}
  console.log(`  = ${ok}/${L.length}, order errors ${out}`)}
 const ok=hit>=87&&turned<=TURNED;console.log(`\n${ok?'ok  ':'FAIL'} ${hit} of ${tot} photo labels found (at least 87), ${turned} out of order (at most ${TURNED})`);process.exit(ok?0:1)});
