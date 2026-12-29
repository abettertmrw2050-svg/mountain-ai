const S=__dirname+'/../site/',K=require(S+'track.js'),M=require(S+'match.js'),D=Math.PI/180;let worst=0,n=0;
const matrix=(a,b,y)=>{const cA=Math.cos(a*D),sA=Math.sin(a*D),cB=Math.cos(b*D),sB=Math.sin(b*D),cG=Math.cos(y*D),sG=Math.sin(y*D);return[cA*cG-sA*sB*sG,-cB*sA,cG*sA*sB+cA*sG,cG*sA+cA*sB*sG,cA*cB,sA*sG-cA*cG*sB,-cB*sG,sB,cB*cG]};
for(let i=0;i<20000;i++){const a=Math.random()*360,b=Math.random()*360-180,c=Math.random()*180-90,t=[0,90,180,270][i%4],P={...K.pose(a,b,c,t),f:500},m=matrix(a,b,c);
 const be=Math.random()*360,el=Math.random()*80-40,d=[Math.cos(el*D)*Math.sin(be*D),Math.cos(el*D)*Math.cos(be*D),Math.sin(el*D)];
 const x=m[0]*d[0]+m[3]*d[1]+m[6]*d[2],y=m[1]*d[0]+m[4]*d[1]+m[7]*d[2],z=-(m[2]*d[0]+m[5]*d[1]+m[8]*d[2]);if(z<.2||Math.abs(P.pitch)>80)continue;
 const X=x*Math.cos(t*D)-y*Math.sin(t*D),Y=x*Math.sin(t*D)+y*Math.cos(t*D),q=M.project(P,400,300,be,el);n++;worst=Math.max(worst,Math.hypot(q[0]-200-500*X/z,q[1]-150+500*Y/z));}
console.log('projection vs sensor-test geometry, worst px',worst.toExponential(2),'of',n);
// tracker rules
const T=new K.Tracker(),raw={yaw:350,pitch:1,roll:0},real={yaw:20,pitch:2,roll:0},pts=[];for(let b=0;b<40;b+=.4)pts.push([b,b<30]);
let bad=worst>1e-6;const eq=(a,b,m)=>{if(a!==b)bad=true;console.log(a===b?'ok  ':'FAIL',m,a)};
eq(T.match(raw,real,300,pts,0),'check','one match is not enough');eq(T.match(raw,{...real,yaw:28},300,pts,1000),'check','a different direction does not confirm');eq(T.match(raw,{...real,yaw:28.4},300,pts,2000),'found','second agreeing match');
eq(T.knows(10),true,'fitting part known');eq(T.knows(35),false,'other part not');eq(Math.round(T.real({yaw:0,pitch:0,roll:0}).yaw),38,'link');
eq(T.tick(26000),'found','still there');eq(T.tick(28000),'search','stale goes');T.match(raw,real,300,pts,0);T.match(raw,real,300,pts,1);for(let i=0;i<2;i++)T.confirm('miss',raw);eq(T.state,'found','two misses');T.confirm('miss',raw);eq(T.state,'search','three misses');
T.match(raw,real,300,pts,0);const near={yaw:30.8,pitch:1,roll:0};eq(T.agrees(near,300,30000,K.RULES.handWait),true,'a drawing agrees with a waiting match');eq(T.agrees({...near,yaw:34},300,30000,K.RULES.handWait),false,'a drawing in another direction does not');eq(T.agrees(near,300,61000,K.RULES.handWait),false,'nor one that comes too late');
eq(T.sketch(raw,real,300,pts,[[5,2]],0),'found','a matched drawing is enough');eq(T.drawn.length,1,'the drawing is kept');for(let i=0;i<3;i++)T.confirm('miss',raw);eq(T.drawn,null,'and dropped when the ridge is lost');
process.exit(bad?1:0);
