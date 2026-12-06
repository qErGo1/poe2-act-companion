// Real 1080p screenshot (stash + inventory): badge count and agreement, 0.8.5 vs 0.8.6 pipeline.
const L=require('../badges/lib');const {build,book}=require('./refs086');
const img0=L.load(__dirname+'/../badges/shots/w13rcawryzsh1.png');const W=1920,H=1080;const img={width:W,height:H,data:new Uint8ClampedArray(W*H*4)};
for(let y=0;y<img0.height;y++)img.data.set(img0.data.subarray(y*img0.width*4,(y+1)*img0.width*4),y*W*4);
const read=(x,y,w,h)=>{const o={width:w,height:h,data:new Uint8ClampedArray(w*h*4)};for(let j=0;j<h;j++){const s=((y+j)*W+x)*4;o.data.set(img.data.subarray(s,s+w*4),j*w*4);}return o;};
const Vo=require('/tmp/bv085.js'),Vn=require('../repo/overlay/dist/badge-vision');
const refsOld=book.before.map(x=>{const ic=L.load(__dirname+'/'+x.file);return ic.width===ic.height?{id:x.id,name:x.name,group:x.image,f:Vo.refFeatures(ic,{fill:0.96})}:null}).filter(Boolean);
const ro=Vo.analyzeFrame(read,W,H,refsOld,{});const rn=Vn.analyzeFrame(read,W,H,build(),{});
const key=c=>Math.round(c.x/10)+','+Math.round(c.y/10);const mo=new Map(ro.cells.map(c=>[key(c),c.ref.name]));let same=0,diff=[];
for(const c of rn.cells){const o=mo.get(key(c));if(o===c.ref.name)same++;else if(o)diff.push(o+' => '+c.ref.name);}
console.log('0.8.5 badges',ro.cells.length,'| 0.8.6 badges',rn.cells.length,'| same item',same,'| changed',diff.length,diff.slice(0,8).join('; '),'| new',rn.cells.filter(c=>!mo.has(key(c))).map(c=>c.ref.name).join(', '));
