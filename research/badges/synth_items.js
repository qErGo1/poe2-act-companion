// Synthetic footprint test at 1440p (70.2 px cells): uniques must be found; base art (rares) must never get a unique price.
const V=require('../repo/overlay/dist/badge-vision'),L=require('../badges/lib'),fs=require('fs');
const {build,book}=require('./refs086');
const refs=build();const st={};V.prepareRefs(refs,st);
let rnd=11;const rand=()=>((rnd=rnd*16807%2147483647)/2147483647);
const S=70.2,NAVY=[3,3,28];
function draw(ic,cw,ch){const pad=6,W=Math.ceil(S*cw)+2*pad,H=Math.ceil(S*ch)+2*pad;const img={width:W,height:H,data:new Uint8ClampedArray(W*H*4)};
 const ox=pad+rand()*1.6-0.8,oy=pad+rand()*1.6-0.8,fill=0.95+rand()*0.05,g=0.92+rand()*0.16;
 const fw=S*cw,fh=S*ch;const v=V.resampleWH(ic,-(1/fill-1)/2*ic.width-(ox/fw)*ic.width/fill,-(1/fill-1)/2*ic.height-(oy/fh)*ic.height/fill,ic.width/fill*W/fw,ic.height/fill*H/fh,W,H,NAVY);
 for(let i=0;i<W*H;i++){for(let c=0;c<3;c++)img.data[i*4+c]=Math.max(0,Math.min(255,v[i*3+c]*g+(rand()-0.5)*10));img.data[i*4+3]=255;}
 return {img,box:{x:Math.round(ox),y:Math.round(oy),w:Math.round(fw),h:Math.round(fh)}};}
const R={pos:0,posOk:0,posWrong:0,neg:0,negFalse:0};const wrong=[],fals=[],miss=[];let ms=0;
const run=(ic,cw,ch)=>{const {img,box}=draw(ic,cw,ch);const t=Date.now();let m;
 if(cw===1&&ch===1){m=V.matchCell(img,box,st.one);}else{const list=st.bySize.get(cw+'x'+ch)||[];m=list.length?V.matchItem(img,box,list,cw,ch):null;}ms+=Date.now()-t;return m;};
for(const u of book.uniques){const ic=L.load(__dirname+'/'+u.file);if(Math.abs(ic.width/ic.height-u.w/u.h)>0.12)continue;
 const m=run(ic,u.w,u.h);R.pos++;const ok=V.accept(m,u.w*u.h>1);
 if(ok&&m.ref.id===u.id)R.posOk++;else if(ok){R.posWrong++;wrong.push(u.name+' -> '+m.ref.name);}else miss.push(`${u.name} ${u.w}x${u.h} best ${m&&m.ref.name} d=${m&&m.d.toFixed(1)} m=${m&&m.margin.toFixed(1)}`);}
const idx=JSON.parse(fs.readFileSync(__dirname+'/baseart/index.json'));
for(const b of idx){const ic=L.load(__dirname+'/'+b.file);if(Math.abs(ic.width/ic.height-b.w/b.h)>0.12)continue;const m=run(ic,b.w,b.h);R.neg++;
 if(V.accept(m,b.w*b.h>1)&&m.ref.kind!=='base'){R.negFalse++;fals.push(b.name+' -> '+m.ref.name+' d='+m.d.toFixed(1)+' m='+m.margin.toFixed(1));}}
// negatives without the base guard: what would happen if base art were not in the refs
const st2={};V.prepareRefs(refs.filter(r=>r.kind!=='base'),st2);let noGuard=0;const ng=[];
for(const b of idx){const ic=L.load(__dirname+'/'+b.file);if(Math.abs(ic.width/ic.height-b.w/b.h)>0.12)continue;const {img,box}=draw(ic,b.w,b.h);
 const m=(b.w===1&&b.h===1)?V.matchCell(img,box,st2.one):((st2.bySize.get(b.w+'x'+b.h)||[]).length?V.matchItem(img,box,st2.bySize.get(b.w+'x'+b.h),b.w,b.h):null);
 if(V.accept(m,b.w*b.h>1)){noGuard++;ng.push(b.name+' -> '+m.ref.name+' d='+m.d.toFixed(1)+' m='+m.margin.toFixed(1));}}
console.log(JSON.stringify(R),'ms/item',(ms/(R.pos+R.neg)).toFixed(1),'| without base guard, rares priced as uniques:',noGuard);
if(wrong.length)console.log('WRONG:',wrong.join('; '));if(fals.length)console.log('FALSE (base->unique):',fals.join('; '));
console.log('no-guard examples:',ng.slice(0,6).join('; '));
console.log('missed uniques',miss.length,':',miss.slice(0,12).join('\n  '));
