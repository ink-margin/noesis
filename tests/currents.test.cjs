'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const mount=require('./harness.cjs');
const matrices=h=>h.all.currents.children.map(el=>el.style.transform);
const alphas=h=>h.all.currents.children.map(el=>el.style.opacity);
const key=(h,key)=>h.event('win:keydown',{key});
function populate(h){
  const scene=h.ui.get().scene;
  for(const k of ['cloud','ember','veil'])scene.images[k]={width:960,height:704};
  scene.images.sky={width:1700,height:1000};
  const doc=h.env.document,create=doc.createElement;
  doc.createElement=tag=>{
    const el=create(tag);
    if(tag==='canvas'){
      const ctx=el.getContext('2d');el.getContext=()=>ctx;
    }
    return el;
  };
  h.ui.paintLook({theme:'space'});
}
function move(h,count=60,start=performance.now()+100){
  for(let i=0;i<count;i++)h.ui.render(start+i*1000/60);
}
function checkMatrices(h){
  for(const m of matrices(h)){
    const coeff=m.slice(7,-1).split(',').map(Number);
    assert.equal(coeff.length,6);assert.ok(coeff.every(Number.isFinite));
    const [a,b,c,d]=coeff;assert.ok(a*d-b*c>0,'positive area at every zoom');
  }
}
test('nebula filaments move at fixed opacity while swatches, page, text trajectory and cached base stay intact',async()=>{
  const h=await mount(null,1440,900,false),u=h.ui;
  populate(h);
  const start=matrices(h),opacity=alphas(h),before=h.counts.created,stable=u.get().stable;
  const canvases=h.all.currents.children.slice();
  const inks=u.get().labels.flatMap(l=>[l.g.ink,l.g.ink]);
  assert.equal(start.length,10);
  assert.deepEqual(canvases.map(c=>c.getContext('2d').fillStyle),Array.from(inks));
  let repaints=0;u.get().scene.group=()=>repaints++;
  move(h,240);
  const end=matrices(h);checkMatrices(h);
  assert.equal(repaints,0);assert.equal(h.counts.created,before);
  assert.deepEqual(alphas(h),opacity);
  canvases.forEach((el,i)=>{assert.equal(h.all.currents.children[i],el);assert.notEqual(end[i],start[i])});
  const state=u.get(),item=state.items.find(a=>a.k==='ka'),p=item.i*2.137;
  const amp=Math.max(.48,Math.min(state.cam.z,1.35));
  assert.ok(Math.abs(state.points.ka[0]-item.base[0]-amp*4*Math.sin(.63*state.motion+p))<1e-8);
  assert.ok(Math.abs(state.points.ka[1]-item.base[1]-amp*3.7*Math.cos(.78*state.motion+.7*p))<1e-8);
  assert.equal(state.stable,stable);assert.equal(h.env.lastPatch,undefined);
});
test('M, hidden window, zero motion and system reduced motion freeze the same layers',async()=>{
  for(const reduced of [false,true]){
    const h=await mount(null,1440,900,reduced);populate(h);
    function frozen(){const old=matrices(h);move(h,15);assert.deepEqual(matrices(h),old)}
    if(reduced){frozen();continue}
    key(h,'m');frozen();key(h,'m');const start=matrices(h);
    move(h,33);assert.notDeepEqual(matrices(h),start);
    h.env.document.hidden=true;frozen();h.env.document.hidden=false;
    h.ui.paintLook({theme:'space',motion:0});frozen();
  }
});
test('zoom, recolouring, hiding, undo and theme changes keep only the right filaments',async()=>{
  const h=await mount(null,1440,900,false),u=h.ui;populate(h);
  const group=()=>u.get().labels.find(l=>l.g.id==='kant').g;
  const ink=c=>c.getContext('2d').fillStyle;
  const nodes=()=>h.all.currents.children;
  const first=nodes().slice();
  u.zoomTo(.72);move(h,64);checkMatrices(h);
  assert.equal(nodes().length,10);first.forEach((el,i)=>assert.equal(nodes()[i],el));
  const old=group().ink;
  u.change(()=>{group().ink='#e27342'});assert.equal(nodes().filter(c=>ink(c)==='#e27342').length,2);
  assert.ok(!nodes().some(c=>ink(c)===old));
  u.change(()=>{group().wash=false});assert.equal(nodes().length,8);
  assert.ok(!nodes().some(c=>ink(c)==='#e27342'));
  u.history();assert.equal(nodes().length,10);
  u.history();assert.equal(nodes().filter(c=>ink(c)===old).length,2);
  const count=nodes().length;u.previewFor(u.get().pg);assert.equal(nodes().length,count);
  for(const theme of ['ink','white']){u.paintLook({theme});assert.equal(nodes().length,0)}
  u.paintLook({theme:'space'});assert.equal(nodes().length,10);
  key(h,'m');key(h,'Tab');h.tick();assert.ok(u.get().world&&h.all.pageLayer.hidden);
  const before=matrices(h);move(h);assert.deepEqual(matrices(h),before);
  key(h,'Escape');h.tick();assert.ok(!u.get().world&&!h.all.pageLayer.hidden);checkMatrices(h);
});
test('a page with no groups moves the ridges of its sky without moving the camera',async()=>{
  const h=await mount([1,0],1140,760,false);populate(h);
  const start=matrices(h),cam={...h.ui.get().cam};
  assert.equal(start.length,4);move(h,55);
  assert.notDeepEqual(start,matrices(h));assert.deepEqual({...h.ui.get().cam},cam);
  h.ui.paintLook({theme:'space',bg:'#eeeeee'});assert.equal(matrices(h).length,0);
});
test('crowded views limit animated backing stores without dropping base groups',async()=>{
  const h=await mount(null,1440,900,false),u=h.ui;populate(h);
  const groups=u.get().ix.groups.get(u.get().pid);
  for(let i=0;i<27;i++)groups.push({...groups[0],id:'extra'+i,ids:['ka']});
  const calls=new Set();u.get().scene.group=(...a)=>{if(!a[9])calls.add(a[10])};
  u.refresh();assert.equal(calls.size,32);
  assert.equal(h.all.currents.children.length,32);
  const all=h.all.currents.children.slice();move(h,24);checkMatrices(h);
  all.forEach((el,i)=>assert.equal(h.all.currents.children[i],el));
});
