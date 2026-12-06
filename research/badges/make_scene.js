// Paste test items into empty slots of the 1440p frame: uniques (multi-cell and 1x1), a plain base item
// (must stay unbadged) and essences poe.ninja does not list. Writes scene1440.png + scene.json (truth).
const V=require('../repo/overlay/dist/badge-vision'),L=require('../badges/lib'),fs=require('fs');const {build,book,fileOf}=require('./refs086');
const img=L.load(__dirname+'/open1440.png');const refs=build({uniques:false,bases:false});
const read=(x,y,w,h)=>{const o={width:w,height:h,data:new Uint8ClampedArray(w*h*4)};for(let j=0;j<h;j++){const s=((y+j)*img.width+x)*4;o.data.set(img.data.subarray(s,s+w*4),j*w*4);}return o;};
const st={};V.analyzeFrame(read,img.width,img.height,refs,st);
const geo=V.panelGeometry(img.width,img.height);const S=geo.cell;
const at=(panel,col,row)=>({x:st[panel].x+col*S,y:st[panel].y+row*S});
function paste(file,panel,col,row,cw,ch,label){const ic=L.load(file);const p=at(panel,col,row);const X0=Math.round(p.x)+1,Y0=Math.round(p.y)+1,W=Math.round(cw*S)-2,H=Math.round(ch*S)-2;
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const q=((Y0+y)*img.width+X0+x)*4;const tex=Math.round(3*Math.sin(x/23)+3*Math.cos(y/31));img.data[q]=7;img.data[q+1]=7;img.data[q+2]=36+tex;}
 const fill=0.98,pad=(1/fill-1)/2;const v=V.resampleWH(ic,-pad*ic.width,-pad*ic.height,ic.width/fill,ic.height/fill,W,H,null);
 // composite with alpha: resampleWH composites over bg=black; redo with alpha manually
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){const sx=Math.min(ic.width-1,Math.floor(((x+0.5)/W/fill-pad)*ic.width)),sy=Math.min(ic.height-1,Math.floor(((y+0.5)/H/fill-pad)*ic.height));if(sx<0||sy<0)continue;
  const s=(sy*ic.width+sx)*4,a=ic.data[s+3]/255,q=((Y0+y)*img.width+X0+x)*4;for(let c=0;c<3;c++)img.data[q+c]=ic.data[s+c]*a+img.data[q+c]*(1-a);}
 truth.push({label,panel,col,row,cw,ch,x:X0,y:Y0,w:W,h:H});}
const truth=[];const U=(n)=>book.uniques.find(u=>u.name===n);
const scoutE=JSON.parse(fs.readFileSync(__dirname+'/c_essences.json')).Items;const E=(n)=>fileOf(scoutE.find(s=>s.Text===n).IconUrl.replace('.com//','.com/'));
const pick=(w,h,k=0)=>book.uniques.filter(u=>u.w===w&&u.h===h&&u.qty>=20)[k];
const u23=pick(2,3,3),u22=pick(2,2,5),u14=pick(1,4,1),u11=pick(1,1,7),u24=pick(2,4,2);
paste(__dirname+'/'+u23.file,'stash',4,6,2,3,'unique '+u23.name);
paste(__dirname+'/'+u22.file,'stash',6,6,2,2,'unique '+u22.name);
paste(__dirname+'/'+u14.file,'stash',8,7,1,4,'unique '+u14.name);
paste(__dirname+'/'+u24.file,'stash',10,7,2,4,'unique '+u24.name);
paste(__dirname+'/'+u11.file,'stash',6,8,1,1,'unique '+u11.name);
const base=JSON.parse(fs.readFileSync(__dirname+'/baseart/index.json')).find(b=>b.w===2&&b.h===2&&/Helmet|Gloves/.test(b.art));
paste(__dirname+'/'+base.file,'stash',4,9,2,2,'BASE (no badge) '+base.name);
const miss=['Lesser Essence of Flames','Essence of Opulence','Greater Essence of the Mind','Greater Essence of Battle','Lesser Essence of Thawing','Essence of Insulation','Lesser Essence of the Infinite'];
miss.forEach((n,i)=>paste(E(n),'stash',i<4?4+i:i-4+4,i<4?11:5,1,1,'essence '+n));
L.save(__dirname+'/scene1440.png',img);fs.writeFileSync(__dirname+'/scene.json',JSON.stringify(truth,null,1));console.log(truth.map(t=>t.label).join('\n'));
