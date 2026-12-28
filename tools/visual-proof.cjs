'use strict';
// Export the actual icon entries and the group/star layers without the app's editing UI.
const {createCanvas,loadImage}=require('@napi-rs/canvas'),path=require('node:path'),fs=require('node:fs');
const src=path.join(__dirname,'../src'),S=require('../src/space.cjs'),R=require('../src/render.cjs');
const ico=fs.readFileSync(path.join(__dirname,'../packaging/icon.ico'));
global.document={createElement:()=>createCanvas(1,1)};
async function size(n){
  for(let i=0;i<ico.readUInt16LE(4);i++){
    const pos=6+i*16;
    if((ico[pos]||256)!==n)continue;
    const start=ico.readUInt32LE(pos+12);
    return loadImage(ico.subarray(start,start+ico.readUInt32LE(pos+8)));
  }
}
async function draw(){
  const w=1440,h=858,header=214,output=createCanvas(w,h+header),c=output.getContext('2d');
  for(const dark of [false,true]){
    const x=dark?w/2:0;
    c.fillStyle=dark?'#152232':'#f4f6f5';c.fillRect(x,0,w/2,header);
    c.drawImage(await size(256),x+49,15,186,186);
    c.fillStyle=dark?'#edf4fa':'#153633';c.font='57px "Liberation Serif"';c.fillText('Noesis',x+263,125);
    c.strokeStyle=dark?'#334150':'#d3deda';c.beginPath();c.moveTo(x+459,78);c.lineTo(x+459,138);c.stroke();
    for(const [k,n] of [48,32,24,16].entries())c.drawImage(await size(n),x+[492,563,618,660][k],107-n/2);
  }
  c.translate(0,header);c.beginPath();c.rect(0,0,w,h);c.clip();
  const sky=createCanvas(w,h),scene=new R.Scene(sky,()=>{});sky.style={};
  for(const [k,file]of Object.entries(R.files.space))scene.images[k]=await loadImage(path.join(src,file));
  const z=1.16,cam={x:0,y:6,z};
  scene.backdrop({theme:'space',bg:'#060a12'},w,h,1);scene.view(cam,false,false,true);
  c.fillStyle=scene.bg;c.fillRect(0,0,w,h);
  const scale=Number(sky.style.transform.match(/scale\(([^)]+)/)[1]);
  c.save();c.globalAlpha=+sky.style.opacity;c.filter=sky.style.filter;
  c.drawImage(sky,w*(1-scale)/2,h*(1-scale)/2,w*scale,h*scale);c.restore();
  const layer=createCanvas(w,h).getContext('2d'),db=require('../tests/fixture.cjs')(),p=db.pages[0],groups=S.groups(db,p.id);
  const underlay=[],flow=new R.Currents({appendChild(canvas){canvas.style={};underlay.push(canvas)}});
  const project=k=>[w/2+(p.xy[k][0]-cam.x)*z,h/2+(p.xy[k][1]-cam.y)*z];
  for(const [i,g]of groups.entries()){
    const b=S.bounds(g.ids.map(project));
    const shape=[b.x,b.y+11*z,b.w*.57+133*z,b.h*.58+95*z];
    scene.group(layer,...shape,g.ink,i,1,2,false,g.id);
    flow.add(g.id,...shape,g.ink,1,2);
  }
  flow.sync(scene);flow.step(0,1);
  for(const tile of underlay){
    c.save();c.globalAlpha=Number(tile.style.opacity);
    c.transform(...tile.style.transform.slice(7,-1).split(',').map(Number));
    c.drawImage(tile,0,0);c.restore();
  }
  for(const g of groups){
    const b=S.bounds(g.ids.map(project));scene.quiet(layer,b.x,b.t-45*z,234,38);
  }
  c.drawImage(layer.canvas,0,0);
  for(const [k]of Object.entries(p.xy)){
    const pin=db.thoughts[k].pin;scene.starPoint(c,...project(k),R.indexOf(k),pin,false,2,z,1,0,pin);
  }
  for(const g of groups){
    const b=S.bounds(g.ids.map(project)),x=b.x,y=b.t-45*z;
    c.save();c.font='24px "Noto Sans CJK SC"';c.textBaseline='middle';
    const left=x-c.measureText(g.title).width/2+12;
    c.shadowBlur=14;c.shadowColor=g.ink;
    c.fillStyle=g.ink;c.beginPath();c.arc(left-21,y,8,0,Math.PI*2);c.fill();
    c.strokeStyle='#ecf7ff66';c.stroke();c.shadowBlur=10;c.shadowColor='#000';c.fillStyle='#f6faff';c.fillText(g.title,left,y);
    c.restore();
  }
  fs.writeFileSync(path.resolve(process.argv[2]||'Visuals.png'),output.toBuffer('image/png'));
}
draw().catch(e=>{console.error(e);process.exitCode=1});
