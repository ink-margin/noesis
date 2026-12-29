'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const mount=require('./harness.cjs');
const matrices=h=>h.all.currents.children.map(el=>el.style.transform);
const alphas=h=>h.all.currents.children.map(el=>el.style.opacity);
const key=(h,key)=>h.event('win:keydown',{key});
function populate(h){
  const scene=h.ui.get().scene;
  for(const k of ['cloud','ember','veil','wash','tide'])scene.images[k]={width:960,height:704};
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
  for(const theme of ['ink','white']){
    const prev=nodes().slice();
    u.paintLook({theme});assert.equal(nodes().length,10);
    prev.forEach((el,i)=>assert.notEqual(nodes()[i],el));
    const beforeTheme=matrices(h);move(h,24);checkMatrices(h);
    assert.notDeepEqual(matrices(h),beforeTheme);
  }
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
test('white theme uses procedural wind without nebula assets and animates smoothly across distinct groups',async()=>{
  const h=await mount(null,1440,900,false),u=h.ui;
  // White theme should animate currents even with zero nebula webp images loaded.
  u.paintLook({theme:'white'});
  const nodes=h.all.currents.children;
  assert.equal(nodes.length,10);
  const start=matrices(h),beforeCreated=h.counts.created;
  let windCalls=0;
  const origWind=u.get().scene.whiteBreeze.bind(u.get().scene);
  u.get().scene.whiteBreeze=(...args)=>{windCalls++;return origWind(...args)};
  move(h,30);
  checkMatrices(h);
  assert.notDeepEqual(matrices(h),start);
  assert.ok(windCalls>=30);
  assert.equal(h.counts.created,beforeCreated);
  // Groups on the same page should not share identical wind transforms.
  assert.equal(new Set(matrices(h)).size,10);
});
test('Tab overview animates thumbnails dynamically across themes without invalidating cache and respects pause/reduced motion',async()=>{
  for(const reduced of [false,true]){
    const h=await mount(null,1440,900,reduced),u=h.ui;
    populate(h);
    let thumbCalls=0,atmCalls=0;
    const sc=u.get().scene;
    const origThumb=sc.atlasThumbnail.bind(sc),origAtm=sc.atlasAtmosphere.bind(sc);
    sc.atlasThumbnail=(...a)=>{thumbCalls++;return origThumb(...a)};
    sc.atlasAtmosphere=(...a)=>{atmCalls++;return origAtm(...a)};
    key(h,'Tab');h.tick();
    assert.ok(u.get().world);
    const cached=u.get().previews,createdBefore=h.counts.created,t0=u.get().atlasTime;
    const baseNow=performance.now()+800;
    for(let i=0;i<24;i++)u.renderAtlas(baseNow+i*25);
    if(reduced){
      assert.equal(u.get().atlasTime,t0);
      continue;
    }
    assert.ok(u.get().atlasTime>t0,'atlas animation time should advance in Tab overview');
    assert.ok(thumbCalls>=24,'visible thumbnails should receive live dynamic frames');
    assert.ok(atmCalls>=24,'atlas background atmosphere should animate');
    assert.equal(u.get().previews,cached,'live thumbnail motion must not invalidate cached previews');
    assert.equal(h.counts.created,createdBefore,'live thumbnail motion must not allocate DOM nodes');
    // M pauses atlas motion; pressing M again resumes it.
    key(h,'m');
    const pausedTime=u.get().atlasTime;
    for(let i=0;i<10;i++)u.renderAtlas(baseNow+900+i*25);
    assert.equal(u.get().atlasTime,pausedTime);
    key(h,'m');
    for(let i=0;i<10;i++)u.renderAtlas(baseNow+1400+i*25);
    assert.ok(u.get().atlasTime>pausedTime);
    // Switching to white and ink themes in overview keeps dynamic thumbnail animation alive.
    for(const theme of ['white','ink']){
      u.paintLook({theme});h.tick();
      const prevT=u.get().atlasTime,prevCalls=thumbCalls;
      for(let i=0;i<8;i++)u.renderAtlas(baseNow+2000+i*25);
      assert.ok(u.get().atlasTime>prevT);
      assert.ok(thumbCalls>prevCalls);
    }
    // Zero motion freezes overview thumbnails cleanly.
    u.paintLook({theme:'space',motion:0});
    const zeroT=u.get().atlasTime;
    for(let i=0;i<8;i++)u.renderAtlas(baseNow+2600+i*25);
    assert.equal(u.get().atlasTime,zeroT);
    // Leaving overview cleanly stops atlas motion and restores page view.
    key(h,'Escape');h.tick();
    assert.equal(u.get().world,false);
  }
});
test('hovering a thought freezes node drift for accurate clicking while keeping ambient clouds/sky flowing',async()=>{
  const h=await mount(null,1440,900,false),u=h.ui;
  u.paintLook({theme:'white'});
  move(h,12);
  const kaNode=u.get().items.find(a=>a.k==='ka').v;
  h.event('win:pointermove',{target:kaNode,clientX:400,clientY:300});
  const beforePos=u.get().points.ka.slice(),beforeMat=matrices(h),beforeMotion=u.get().motion,beforeAmb=u.get().ambientTime;
  move(h,20,performance.now()+600);
  assert.equal(u.get().motion,beforeMotion,'node float clock should pause on hover');
  assert.deepEqual(u.get().points.ka,beforePos,'hovered thought should stay steady under cursor');
  assert.ok(u.get().ambientTime>beforeAmb,'ambient sky clock should continue flowing on hover');
  assert.notDeepEqual(matrices(h),beforeMat,'clouds should continue gliding smoothly during hover');
  // Tall vertical group stamp adapts cleanly without distortion.
  const tall=u.get().scene.cloudStamp(90,260,12345,0,'#518b76',false);
  assert.ok(tall.canvas.height>tall.canvas.width,'tall vertical groups should build portrait cloud stamps');
});
