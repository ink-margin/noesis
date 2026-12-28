'use strict';
// Optional raster integration test, not a production dependency.
const {createCanvas,loadImage}=require('@napi-rs/canvas');
const assert=require('node:assert/strict'),path=require('node:path');
const {Scene,Currents,files}=require('../src/render.cjs'),{palette}=require('../src/space.cjs');
global.document={createElement:()=>createCanvas(1,1)};
function checkCurrents(scene){
  const layers=[],flow=new Currents({appendChild(canvas){canvas.style={};layers.push(canvas)}});
  const w=652,h=414,group=[w/2,h/2,208,139],ink='#518b76';
  const base=createCanvas(w,h),target=createCanvas(w,h).getContext('2d');
  scene.night=true;
  scene.group(base.getContext('2d'),...group,ink,0,1,2,false,'kant');
  flow.add('kant',...group,ink,1,2);flow.sync(scene);
  assert.equal(layers.length,2);
  function render(t){
    target.fillStyle='#060a12';target.fillRect(0,0,w,h);
    flow.step(t,1);
    for(const layer of layers){
      target.save();
      target.setTransform(...layer.style.transform.slice(7,-1).split(',').map(Number));
      target.globalAlpha=Number(layer.style.opacity);target.drawImage(layer,0,0);
      target.restore();
    }
    target.drawImage(base,0,0);
    return target.getImageData(0,0,w,h).data;
  }
  const start=render(0);
  function difference(t){
    const sample=render(t);let total=0,bias=0;
    for(let i=0;i<sample.length;i+=4)for(let j=0;j<3;j++){
      const d=sample[i+j]-start[i+j];total+=Math.abs(d);bias+=d;
    }
    return [total/(3*w*h),Math.abs(bias)/(3*w*h)];
  }
  const [adjacent]=difference(1/60),[changed,bias]=difference(4);
  assert.ok(changed>1&&adjacent<changed/10&&bias<.65);
  assert.deepEqual(difference(0),[0,0]);
  console.log('PASS real nebula composition, 8-bit mean absolute difference over 1/60 s '+
    adjacent.toFixed(3)+', over 4 s '+changed.toFixed(3)+', mean channel shift '+bias.toFixed(3)+'.');
}
async function run(){
  const scene=new Scene(null,()=>{});
  scene.theme='space';
  for(const key of ['cloud','ember','veil'])scene.images[key]=await loadImage(path.join(__dirname,'../src',files.space[key]));
  const c=createCanvas(264,192).getContext('2d');
  let n=0;
  for(const night of [true,false]){
    scene.night=night;
    for(const name of ['cloud','ember','veil']){
      for(const mini of [true,false])for(const ink of [...palette.map(row=>row[1]),'#fc215f','#12cc80','#0082ff','#ff0000','#000000','#ffffff']){
        const tile=scene.nebula(name,ink,mini);
        assert.equal(scene.nebula(name,ink.toUpperCase(),mini),tile);
        c.clearRect(0,0,264,192);c.drawImage(tile,0,0,264,192);
        const {data}=c.getImageData(0,0,264,192);
        const rgb=ink.slice(1).match(/../g).map(h=>parseInt(h,16)),mean=[0,0,0];let sum=0,bright=0;
        for(let i=0;i<data.length;i+=4){
          const a=data[i+3];if(a>=24&&a<=88){sum+=a;for(let j=0;j<3;j++)mean[j]+=a*data[i+j]}
          if(a>144)bright++;
        }
        assert.ok(sum>10000&&bright>100);
        for(let j=0;j<3;j++)assert.ok(Math.abs(mean[j]/sum-rgb[j])<3.5,name+' '+ink+' '+j+' '+mean[j]/sum);
        n++;
      }
    }
  }
  assert.ok(scene.clouds.size<=18&&scene.smallClouds.size<=32);
  checkCurrents(scene);
  for(const count of [20,48,100,250]){
    scene.prepareClouds(count);
    const first=[];
    for(let i=0;i<count;i++)first.push(scene.nebula('cloud','#'+(i+50).toString(16).padStart(6,'0'),false));
    assert.equal(scene.clouds.size,count);
    for(let i=0;i<count;i++)assert.equal(first[i],scene.nebula('cloud','#'+(i+50).toString(16).padStart(6,'0'),false));
  }
  console.log('PASS '+n+' colour samples, 3 real masks, full and miniature, dark and light. Stable cache for 20/48/100/250 groups.');
}
run().catch(e=>{console.error(e);process.exitCode=1});
