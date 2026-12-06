// Check every pasted test item in scene1440.png: right badge, or (base item) no badge.
const V=require('../repo/overlay/dist/badge-vision'),L=require('../badges/lib'),fs=require('fs');const {build}=require('./refs086');
const img=L.load(__dirname+'/scene1440.png');const refs=build();const truth=JSON.parse(fs.readFileSync(__dirname+'/scene.json'));
const read=(x,y,w,h)=>{const o={width:w,height:h,data:new Uint8ClampedArray(w*h*4)};for(let j=0;j<h;j++){const s=((y+j)*img.width+x)*4;o.data.set(img.data.subarray(s,s+w*4),j*w*4);}return o;};
const r=V.analyzeFrame(read,img.width,img.height,refs,{});let ok=0;
for(const t of truth){const c=r.cells.find(c=>Math.abs(c.x-t.x)<12&&Math.abs(c.y-t.y)<12);const want=t.label.replace(/^(unique|essence) /,'');
 const good=/^BASE/.test(t.label)?!c:(c&&c.ref.name===want);if(good)ok++;console.log(good?'OK  ':'FAIL',t.label.padEnd(44),c?('-> '+c.ref.name+' d='+c.d.toFixed(1)+' m='+c.margin.toFixed(1)):'-> no badge');}
console.log(ok+'/'+truth.length);
