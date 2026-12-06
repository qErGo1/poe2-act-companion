// 1x1 currency + essence check with the full 0.8.6 ref set (currency + uniques + base arts), plus real crops.
const V=require('../repo/overlay/dist/badge-vision'),L=require('../badges/lib'),fs=require('fs');
const {build,book,fileOf}=require('./refs086');
const variant=process.env.V||'after';
const refs=variant==='before085'?null:build();
let rnd=5;const rand=()=>((rnd=rnd*16807%2147483647)/2147483647);const S=70.2,N=Math.ceil(S)+4,NAVY=[3,3,28];
function cell(file){const ic=L.load(file);const img={width:N,height:N,data:new Uint8ClampedArray(N*N*4)};const ox=2+rand()*1.5-0.75,oy=2+rand()*1.5-0.75,fill=0.96,pad=(1/fill-1)/2,g=0.92+rand()*0.16;
 const v=V.resample(ic,-pad*ic.width-ox/S*ic.width/fill,-pad*ic.height-oy/S*ic.height/fill,ic.width/fill*N/S,ic.height/fill*N/S,N,NAVY);
 for(let i=0;i<N*N;i++){for(let c=0;c<3;c++)img.data[i*4+c]=Math.max(0,Math.min(255,v[i*3+c]*g+(rand()-0.5)*10));img.data[i*4+3]=255;}
 const dw=Math.round(S*0.12),dh=Math.round(S*0.2);for(let y=0;y<dh;y++)for(let x=0;x<dw;x++){const X=Math.round(ox+S*0.06+x),Y=Math.round(oy+S*0.05+y);const p=(Y*N+X)*4;const c=(x===0||y===0||x===dw-1||y===dh-1)||((x+y)%3===0)?0:235;img.data[p]=img.data[p+1]=img.data[p+2]=c;}
 return {img,box:{x:Math.round(ox),y:Math.round(oy),w:S,h:S}};}
const st={};V.prepareRefs(refs,st);
const ess=JSON.parse(fs.readFileSync(__dirname+'/c_essences.json')).Items.map(s=>({name:s.Text,file:fileOf(s.IconUrl.replace('.com//','.com/'))}));
const others=book.after.filter(x=>!/Essence/.test(x.name)).map(x=>({name:x.name,file:__dirname+'/'+x.file}));
for(const [label,set,strict] of [['essences (special tab, strict)',ess,true],['essences (grid)',ess,false],['all other currency (grid)',others,false]]){
 let ok=0,wr=0,rej=0;const w=[];
 for(const t of set){const {img,box}=cell(t.file);const m=V.matchCell(img,box,st.one);const ref=V.accept(m,strict)?V.resolveTier(m.ref,V.readTier(img,box),st.byGroup):null;
  if(!ref)rej++;else if(ref.name===t.name||ref.group===(st.one.find(r=>r.name===t.name)||{}).group)ok++;else{wr++;w.push(t.name+'->'+ref.name);}}
 console.log(`${label}: ${ok}/${set.length} priced correctly, rejected ${rej}, WRONG ${wr}`,w.slice(0,5).join('; '));}
const lek=L.load(__dirname+'/shots/lek.png');let rk=0;
for(const [x,y,w,n] of [[81,235,63,'Greater Essence of Insulation'],[159,236,61,'Perfect Essence of Insulation'],[81,316,63,'Greater Essence of Ice'],[159,317,61,'Perfect Essence of Ice'],[252,235,63,'Liquid Paranoia'],[324,316,63,'Diluted Liquid Greed'],[252,316,63,'Omen of Dextral Necromancy']]){
 const m=V.matchCell(lek,{x,y,w,h:w},st.one);const a=V.accept(m,true);console.log(' real crop',n.padEnd(30),a?(m.ref.name===n?'OK':'WRONG '+m.ref.name):'rejected','d='+m.d.toFixed(1),'m='+m.margin.toFixed(1));}
