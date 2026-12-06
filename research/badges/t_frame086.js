// Full pipeline on the 1440p test frame with the 0.8.6 vision + ref set: first pass, unchanged pass,
// reopen after a close (content cache), and the probe cost.
const V=require('../repo/overlay/dist/badge-vision'),L=require('../badges/lib');const {build}=require('./refs086');
const img=L.load(process.argv[2]||__dirname+'/open1440.png');const closed=L.load(__dirname+'/closed1440.png');
const refs=build();
const mk=(im)=>(x,y,w,h)=>{const o={width:w,height:h,data:new Uint8ClampedArray(w*h*4)};for(let j=0;j<h;j++){const s=((y+j)*im.width+x)*4;o.data.set(im.data.subarray(s,s+w*4),j*w*4);}return o;};
const st={};const T=()=>performance.now();
let t=T();let r=V.analyzeFrame(mk(img),img.width,img.height,refs,st);const first=T()-t;
t=T();V.analyzeFrame(mk(img),img.width,img.height,refs,st);const unchanged=T()-t;
V.analyzeFrame(mk(closed),img.width,img.height,refs,st);
t=T();const r2=V.analyzeFrame(mk(img),img.width,img.height,refs,st);const reopen=T()-t;
t=T();let n=0;for(let i=0;i<100;i++){if(V.probeInventory(mk(img),img.width,img.height,st))n++;}const probeOpen=(T()-t)/100;
t=T();let m=0;for(let i=0;i<100;i++){if(V.probeInventory(mk(closed),img.width,img.height,{}))m++;}const probeClosed=(T()-t)/100;
// progressive: budgeted first pass on a cold state
const st3={};t=T();const r3=V.analyzeFrame(mk(img),img.width,img.height,refs,st3,{budgetMs:45});const budget=T()-t;
console.log(img.width+'x'+img.height,'panels',JSON.stringify(r.panels.map(p=>p.kind)),'badged',r.cells.length,'(uniques '+r.cells.filter(c=>c.ref.kind==='unique').length+')',
 '| first ms',first.toFixed(0),'unchanged',unchanged.toFixed(1),'reopen',reopen.toFixed(1),'(badged '+r2.cells.length+') | probe open',n+'/100',probeOpen.toFixed(2)+'ms, closed',m+'/100',probeClosed.toFixed(2)+'ms | budgeted cold pass',budget.toFixed(0)+'ms badged',r3.cells.length,'pending',r3.pending);
if(process.env.OUT){const o=L.load(process.argv[2]||__dirname+'/open1440.png');for(const c of r.cells)L.rect(o,{x:c.x,y:c.y,w:Math.round(c.w),h:Math.round(c.h)},c.ref.kind==='unique'?[255,140,0,255]:[0,255,0,255]);L.save(process.env.OUT,o);}
module.exports={};
