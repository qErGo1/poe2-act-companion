// Test ref set like the 0.8.6 app builds it: poe.ninja + poe2scout currency, poe2scout uniques, bundled base arts.
const V=require('../repo/overlay/dist/badge-vision'),L=require('../badges/lib'),fs=require('fs'),zlib=require('zlib'),crypto=require('crypto');
const book=JSON.parse(fs.readFileSync(__dirname+'/book.json'));
const scoutE=JSON.parse(fs.readFileSync(__dirname+'/c_essences.json')).Items;
const fileOf=u=>__dirname+'/icons/'+crypto.createHash('sha1').update(u).digest('hex')+'.png';
function loadBases(){const raw=zlib.gunzipSync(fs.readFileSync(__dirname+'/../repo/overlay/main/services/badge-bases.bin'));const n=raw.readUInt32LE(0);const head=JSON.parse(raw.subarray(4,4+n));const body=raw.subarray(4+n);
 return head.items.map(([art,w,h,P,off])=>{const W=P*w,H=P*h;const rgba=new Uint8ClampedArray(W*H*4);for(let i=0;i<W*H;i++){rgba[i*4]=body[off+i*3];rgba[i*4+1]=body[off+i*3+1];rgba[i*4+2]=body[off+i*3+2];rgba[i*4+3]=255;}return {art,w,h,icon:{width:W,height:H,data:rgba}}});}
function build(opts={}){
 const refs=[];
 const cur=book.after.concat(scoutE.filter(t=>!book.after.some(a=>a.name===t.Text)).map(t=>{const u=t.IconUrl.replace('.com//','.com/');return {id:'scout:'+t.ApiId,name:t.Text,image:u,file:fileOf(u)}}));
 for(const x of cur){const ic=L.load(x.file.startsWith('/')?x.file:__dirname+'/'+x.file);if(ic.width!==ic.height)continue;refs.push({id:x.id,name:x.name,group:x.image,kind:'cur',cw:1,ch:1,f:V.refFeatures(ic,{fill:0.96})});}
 if(opts.uniques!==false)for(const u of book.uniques){const ic=L.load(__dirname+'/'+u.file);if(Math.abs(ic.width/ic.height-u.w/u.h)>0.12)continue;
   const f=(u.w===1&&u.h===1)?V.refFeatures(ic,{fill:0.96}):V.itemRefFeatures(ic,u.w,u.h);refs.push({id:u.id,name:u.name,group:u.image,kind:'unique',cw:u.w,ch:u.h,f,qty:u.qty});}
 if(opts.bases!==false)for(const b of loadBases()){const f=(b.w===1&&b.h===1)?V.refFeatures(b.icon,{fill:0.96}):V.itemRefFeatures(b.icon,b.w,b.h);refs.push({id:'base:'+b.art,name:b.art.split('/').pop(),group:'base:'+b.art,kind:'base',cw:b.w,ch:b.h,f});}
 return refs;}
module.exports={build,book,fileOf};
