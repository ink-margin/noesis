'use strict';
// Compare the actual ICO sizes on two desktop backgrounds.
const {createCanvas,loadImage,Path2D}=require('@napi-rs/canvas'),path=require('node:path'),fs=require('node:fs');
const ico=fs.readFileSync(path.join(__dirname,'../packaging/icon.ico'));
async function size(n){
  for(let i=0;i<ico.readUInt16LE(4);i++){
    const pos=6+i*16;
    if((ico[pos]||256)!==n)continue;
    const start=ico.readUInt32LE(pos+12);
    return loadImage(ico.subarray(start,start+ico.readUInt32LE(pos+8)));
  }
}

// The shortcut glyph is a test overlay only. It is never part of an icon resource.
function shortcut(c,x,y,n){
  const side=Math.round(n/3);
  c.save();c.translate(x,y+n-side);c.scale(side/20,side/20);
  c.beginPath();c.roundRect(.5,.5,19,19,2.3);
  c.fillStyle='#fbfcfe';c.fill();c.strokeStyle='#abb9c8';c.lineWidth=.9;c.stroke();
  c.fillStyle='#3465a9';c.fill(new Path2D('M3 16Q3 7 11 6L11 3L17 8L11 13V10Q6 10 3 16Z'));
  c.restore();
}
async function draw(){
  const w=1152,h=332,canvas=createCanvas(w,h),c=canvas.getContext('2d');
  for(const night of [false,true]){
    const x=night?w/2:0;
    c.fillStyle=night?'#121f30':'#f5f6f4';c.fillRect(x,0,w/2,h);
    c.drawImage(await size(256),x+59,20,188,188);
    c.fillStyle=night?'#ecf2f8':'#24394b';c.font='68px "Liberation Serif"';c.textAlign='left';c.fillText('Noesis',x+286,139);
    c.strokeStyle=night?'#2c3d52':'#dce2e6';c.beginPath();c.moveTo(x+59,220.5);c.lineTo(x+517,220.5);c.stroke();
    for(const [i,n]of [64,48,32,24,16].entries()){
      const left=x+[99,210,309,396,477][i]-n/2,top=273-n/2;
      c.drawImage(await size(n),left,top);
      if(n>=48)shortcut(c,left,top,n);
    }
  }
  fs.writeFileSync(process.argv[2]||'Noesis-Original-Preview.png',canvas.toBuffer('image/png'));
}
draw().catch(e=>{console.error(e);process.exitCode=1});
