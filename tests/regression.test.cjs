'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),mount=require('./harness.cjs');
const S=require('../src/space.cjs'),F=require('../src/flow.cjs'),M=require('../src/model.cjs'),C=require('../src/codec.cjs'),sample=require('./fixture.cjs'),imp=require('../src/legacy.cjs');
const click=v=>v.onclick({stopPropagation(){}}),json=x=>JSON.stringify(x);
test('0.8 workspace round-trip + keep originals on malformed Markdown',()=>{
  const d=sample(),f=C.encode(d);assert.deepEqual(C.decode(f),d);
  const k='Noesis/kant.md'; f[k]='# changed\n'+f[k];assert.throws(()=>C.decode(f),/外部/);
  assert.equal(f[k].startsWith('# changed'),true);
});
test('immutable snapshots and incremental save',()=>{
  const a=sample(),d=S.clone(a);d.thoughts.ka.body+='甲';
  const b=M.snapshot(d,a);assert.equal(a.pages,b.pages);assert.equal(a.thoughts.kb,b.thoughts.kb);
  const patch=C.plan(b,a);assert.deepEqual(Object.keys(patch.files),['Noesis/kant.md']);
  assert.deepEqual(C.decode({...C.encode(a),...patch.files}),b);
  assert.equal(M.affected(a,b).size,0);
  d.pages[0].xy.ka[0]+=5;const c=M.snapshot(d,b);
  assert.deepEqual(Object.keys(C.plan(c,b).files),[C.index]);assert.deepEqual([...M.affected(b,c)],['home']);
  d.pages[0].atlas=[-302,410];const v=M.snapshot(d,c);assert.equal(M.affected(c,v).size,0);
  assert.deepEqual(C.decode(C.encode(v)),v);assert.deepEqual(imp(sample(),v).db.pages.slice(3).map(p=>p.atlas[1]),[...M.positions(v.pages).values()].map(a=>a[1]));
});
test('invalid atlas coordinates are rejected',()=>{
 const a=sample();a.pages[0].atlas=[Infinity,0];assert.throws(()=>S.inspect(a));
});
test('overlapping thoughts and bridges stay deduplicated through merge and split',()=>{
 const d=sample(),ix=M.index(d);
 assert.equal(ix.bridges.length,2);assert.equal(ix.bridges.reduce((s,b)=>s+b.pairs.length,0),11);
 const g=S.makeGroup(d,'home',['ka','kb'],'重读');S.transfer(d,'home','questions',[g.id]);
 const seen=new Set();for(const b of M.index(d).bridges)for(const pair of b.pairs){
   const k=b.l+':'+b.r+':'+pair.e.id;assert.ok(!seen.has(k));seen.add(k);
 }
 S.combine(d,'home',['questions']);assert.equal(d.edges.length,41);assert.deepEqual(C.decode(C.encode(d)),d);
});
test('all five writing directions avoid occupied slots',()=>{
 for(const mode of Object.keys(F.modes)){
   const a=[[0,0]];
   for(let n=1;n<60;n++)a.push(F.nextPosition(a,a.at(-1),{start:a[0],mode,cols:4}));
   assert.equal(new Set(a.map(json)).size,60);
   if(mode==='auto'||mode==='wrap')assert.ok(Math.max(...a.map(v=>v[0]))<=3*276);
   if(mode==='down')assert.ok(a.every(x=>x[0]===0));
   if(mode==='right')assert.ok(a.every(x=>x[1]===0));
 }
});
test('five levels with stable transitions',()=>{
 assert.deepEqual([.18,.52,1,1.88,3].map(v=>M.band(v)),[0,1,2,3,4]);
 assert.equal(M.band(.68,1),1);assert.equal(M.band(.68,2),2);
});
test('Tab and Esc restore a cross-page trail and camera, including reduced motion',async()=>{
 for(const reduce of [true,false]){
  const t=await mount(null,1440,900,reduce),u=t.ui;
  u.select('ka');u.follow('kb');u.follow('rk');
  for(let i=0;i<60;i++)u.render(performance.now()+17*i);
  const before=u.get();t.event('win:keydown',{key:'Tab'});t.tick();
  assert.equal(u.get().world,true);assert.ok(u.get().badges.size>0);
  t.event('win:keydown',{key:'Escape'});t.tick();
  assert.equal(json(u.get().cam),json(before.cam));assert.equal(json(u.get().route),'["ka","kb","rk"]');
  assert.equal(u.get().chosen[0],'rk');t.event('win:resize');assert.equal(json(u.get().cam),json(before.cam));
  u.openPathReader();t.event('win:keydown',{key:'Escape'});assert.equal(u.get().route.length,3);
 }
});
test('creating link is transactional, including cancel, undo and redo',async()=>{
 const h=await mount(),u=h.ui,n=()=>u.snapshot().db.edges.length;
 for(const label of ['取消','完成']){
  u.connect('ka','ma',{x:410,y:190});assert.equal(n(),41);
  click(h.all.float.children.at(-1).children.find(e=>e.textContent===label));
  assert.equal(n(),label==='取消'?41:42);
 }
 u.history();assert.equal(n(),41);u.history(true);assert.equal(n(),42)
});
test('20 continuous notes fit without a single horizontal ribbon',async()=>{
 const h=await mount([1,1]),u=h.ui;u.select('t0_0');
 for(let j=1;j<20;j++){
   u.continueNext();h.all.write.children[0].value='一共十二个字用来测试布局';u.finish()
 }
 const a=u.get();assert.equal(a.route.length,20);assert.equal(a.stable.edges.length,19);
 const bb=S.bounds(Object.values(a.stable.pages[0].xy));assert.equal(bb.w,828);assert.equal(bb.h,696);
 u.fit(true);u.render(performance.now());assert.ok(u.get().cam.z>.7)
});
test('layout survives dense preexisting pages and reuses all note elements',async()=>{
 const h=await mount([1,300]);const all=h.ui.get().items.map(v=>v.v);const start=h.counts.created;
 assert.ok(h.ui.get().items.filter(v=>!v.silent).length<20);
 h.ui.select('t0_21');const now=h.ui.get().items;
 assert.equal(now[21].silent,false);assert.ok(now.every((v,i)=>v.v===all[i]));
 assert.ok(h.counts.created-start<70);
 console.log('300 nodes, extra UI elements when selecting:',h.counts.created-start)
});
test('80 pages, 2400 notes, one body change, zero unnecessary thumbnail invalidations',async()=>{
 const h=await mount([80,30]),u=h.ui;h.settle();
 u.overview();h.tick();u.overview();h.settle();
 const count=u.get().previews;u.editOne('t0_0');assert.equal(u.get().previews,count);
 assert.deepEqual(Object.keys(h.env.lastPatch.files),['Noesis/p0.md']);
 u.search();assert.ok(h.all.shade.children[0].children.at(-1).children.length<=61);
 console.log('80 pages, 2400 notes, changed files:',Object.keys(h.env.lastPatch.files).length)
});
test('8 or 9 pages use exactly the same wheel semantics',async()=>{
 for(const n of [8,9]){
  const h=await mount([n,16]),u=h.ui;u.overview();let z=u.get().worldCam.z;
  h.event('planes:wheel',{deltaY:-100,deltaMode:0});h.tick();
  assert.ok(u.get().worldCam.z>z);assert.ok(u.get().world)
 }
});
test('atlas: free drag, persisted coordinates, undo/redo, cancel, navigation by bridge',async()=>{
 const h=await mount(),u=h.ui;u.overview();
 const el=h.all.atlasNodes.children.find(v=>v.dataset.page==='home');
 const at=()=>u.get().atlasXY.get('home').slice(),orig=at();
 const drag=(end)=>{
  h.event('planes:pointerdown',{pointerId:1,button:0,target:el});
  h.event('win:pointermove',{pointerId:1,clientX:840,clientY:530});h.tick();
  h.event(end,{pointerId:1,clientX:840,clientY:530});h.tick()
 };
 drag('win:pointercancel');assert.equal(json(at()),json(orig));
 drag('win:pointerup');const moved=at();assert.notEqual(json(moved),json(orig));
 assert.equal(json(C.decode(C.encode(u.snapshot().db)).pages[0].atlas),json(moved));
 u.history();assert.equal(json(at()),json(orig));u.history(true);assert.equal(json(at()),json(moved));
 u.bridgeMenu({x:340,y:390},'home:sources');
 const r=h.all.float.children.find(v=>v.className==='bridgeRow');click(r.children.at(-1));
 assert.equal(u.get().pid,'sources');assert.equal(u.get().route.length,2);
});
test('search includes relationship terms and reasons',async()=>{
 const h=await mount();h.ui.search();
 const [,i,r]=h.all.shade.children[0].children;
 for(const text of ['关系词甲','搜索理由关键字']){i.value=text;i.oninput();assert.equal(r.children[0].tagName,'button')}
});
test('floating speed, amplitudes and continuous subpixel text positions match at every display scale',async()=>{
 for(const dpr of [1,1.25,1.5,2]){
 const h=await mount(null,1366,768,false);h.env.devicePixelRatio=dpr;h.event('win:resize');
 let last;
 const u=h.ui,t0=performance.now(),item=u.get().items.find(v=>v.k==='ka');
 for(let i=0;i<60;i++){
   u.render(t0+16.67*i);
   const a=u.get(),t=a.motion,z=a.cam.z,p=item.i*2.137,amp=Math.max(.48,Math.min(z,1.35)),[x,y]=a.points.ka;
   assert.ok(Math.abs(x-item.base[0]-amp*4*Math.sin(.63*t+p))<1e-8);
   assert.ok(Math.abs(y-item.base[1]-amp*3.7*Math.cos(.78*t+.7*p))<1e-8);
   assert.equal(item.v._px,x-item.w/2);
   assert.equal(item.v._py,y-6);
   assert.equal(item.v.style.transform,'translate3d('+(x-item.w/2)+'px,'+(y-6)+'px,0)');
   if(i>0&&t>last.t){
     const distance=Math.hypot(item.v._px-last.x,item.v._py-last.y);
     assert.ok(distance>0 && distance<.35,'the text should glide without whole-pixel steps');
   }
   last={t,x:item.v._px,y:item.v._py};
 }
 }
});
test('right-click performs layered smart back without breaking text input context menus',async()=>{
 const h=await mount(),u=h.ui;
 // 1. Right-click inside overview returns to page.
 u.overview();h.tick();assert.equal(u.get().world,true);
 assert.equal(h.event('win:contextmenu',{target:h.all.planes}),true);
 h.tick();assert.equal(u.get().world,false);
 // 2. Right-click after cross-page jump returns to previous page.
 const startPid=u.get().pid;
 u.go('sources');h.tick();assert.equal(u.get().pid,'sources');
 assert.equal(h.event('win:contextmenu',{target:h.all.planes}),true);
 h.tick();assert.equal(u.get().pid,startPid);
 // 3. Right-click when popover/modal is open closes only the modal (no double-back on pointerdown+contextmenu).
 u.go('sources');h.tick();u.search();
 assert.ok(h.all.shade.children.length>0);
 h.event('doc:pointerdown',{button:2,target:h.all.shade});
 assert.ok(h.all.shade.children.length>0,'right-click pointerdown must not close modal before contextmenu');
 assert.equal(h.event('win:contextmenu',{target:h.all.shade}),true);
 assert.equal(h.all.shade.children.length,0);
 assert.equal(u.get().pid,'sources','closing modal via right-click must not also jump page back');
 // 4. Right-click inside textarea/input preserves native copy/paste menu.
 const ta=h.env.document.createElement('textarea');
 assert.equal(h.event('win:contextmenu',{target:ta}),false);
 // 5. Mouse side back button (button 3) also navigates back cleanly.
 assert.equal(h.event('win:mouseup',{button:3,target:h.all.planes}),true);
 h.tick();assert.equal(u.get().pid,startPid);
});
test('macOS trackpad pan, pinch zoom, pinch-out reading, shortcuts, Space-pan, titlebar zoom & fullscreen sync',async()=>{
 const frameCalls=[];
 let isFull=false;
 const h=await mount(null,1440,900,true,undefined,{
  hostPlatform:'macos',
  navigator:{platform:'MacIntel'},
  onFrameAction:act=>{frameCalls.push(act);return act==='is_fullscreen'?isFull:false},
 });
 const u=h.ui;
 assert.equal(h.all.body.dataset.host,'macos');
 assert.equal(h.all.body.dataset.fullscreen,undefined);
 assert.ok(frameCalls.includes('is_fullscreen'));

 // 1. Fullscreen sync on resize & double-click top drag bar triggers toggle_maximize on macOS.
 isFull=true;
 h.event('win:resize');
 await new Promise(r=>setImmediate(r));
 assert.equal(h.all.body.dataset.fullscreen,'1');
 isFull=false;
 h.event('win:resize');
 await new Promise(r=>setImmediate(r));
 assert.equal(h.all.body.dataset.fullscreen,undefined);
 const dragBar=h.all.frame.children.find(el=>el.className==='frame-drag');
 assert.ok(dragBar);
 h.event(':dblclick',{target:dragBar});
 assert.ok(frameCalls.includes('toggle_maximize'));

 // 2. Two-finger swipe pans in 2D on macOS (both page view and overview), while ctrl/meta+wheel zooms.
 const c0={...u.get().cam};
 h.event('planes:wheel',{deltaX:40,deltaY:60,deltaMode:0});
 assert.ok(u.get().cam.x>c0.x && u.get().cam.y>c0.y,'two-finger swipe should pan X and Y');
 assert.equal(u.get().cam.z,c0.z,'two-finger pan should not change zoom');
 const zBeforePinch=u.get().cam.z;
 h.event('planes:wheel',{deltaY:-12,deltaMode:0,ctrlKey:true});
 h.tick();
 assert.ok(u.get().cam.z>zBeforePinch,'ctrlKey pinch wheel should zoom in');
 u.overview();h.tick();
 const wc0={...u.get().worldCam};
 h.event('planes:wheel',{deltaX:30,deltaY:-20,deltaMode:0});
 assert.ok(u.get().worldCam.x>wc0.x && u.get().worldCam.y<wc0.y,'two-finger swipe should pan overview');
 h.event('win:keydown',{key:'[',code:'BracketLeft',metaKey:true});
 h.tick();
 assert.equal(u.get().world,false,'Cmd+[ should exit overview');

 // 3. Pinch-in gesture exits 360% full-text reading cleanly.
 const readOrigin={...u.get().cam};
 u.enterReading('ka',readOrigin);
 assert.ok(u.get().reading);
 u.get().reading.until=0;
 assert.equal(h.event('shade:gesturestart',{scale:1,target:h.all.shade}),true);
 assert.equal(h.event('shade:gesturechange',{scale:0.82,target:h.all.shade}),true);
 assert.equal(u.get().reading,null,'pinch-in should exit reading');
 assert.equal(h.all.shade.children.length,0);

 // 4. Mac keyboard shortcuts: Cmd+, opens settings; Cmd+/- zooms; Backspace & Cmd+Backspace delete thoughts.
 assert.equal(h.event('win:keydown',{key:'，',code:'Comma',metaKey:true}),true);
 assert.match(h.all.shade.textContent,/触控板与滚轮/);
 h.event('win:keydown',{key:'Escape'});
 assert.equal(h.all.shade.children.length,0);
 const z0=u.get().cam.z;
 assert.equal(h.event('win:keydown',{key:'=',code:'Equal',metaKey:true}),true);
 h.tick();
 assert.ok(u.get().cam.z>z0,'Cmd+= should zoom in');
 u.select('ka');
 const countBefore=Object.keys(u.snapshot().db.thoughts).length;
 assert.equal(h.event('win:keydown',{key:'Backspace'}),true);
 assert.match(h.all.shade.textContent,/从所有页面删除/,'Backspace should open delete confirmation');
 click(h.all.shade.children[0].children.at(-1).children.find(b=>b.textContent==='删除'));
 assert.equal(Object.keys(u.snapshot().db.thoughts).length,countBefore-1,'confirming Backspace delete should remove thought');
 u.history();
 assert.equal(Object.keys(u.snapshot().db.thoughts).length,countBefore);
 u.select('ka');
 assert.equal(h.event('win:keydown',{key:'Backspace',metaKey:true}),true);
 assert.match(h.all.shade.textContent,/从所有页面删除/,'Cmd+Backspace should open delete confirmation');
 click(h.all.shade.children[0].children.at(-1).children.find(b=>b.textContent==='删除'));
 assert.equal(Object.keys(u.snapshot().db.thoughts).length,countBefore-1,'confirming Cmd+Backspace delete should remove thought');
 u.history();

 // 5. Space + drag pans even in box-select mode over a node.
 h.event('win:keydown',{key:'s'});
 h.event('win:keydown',{key:' ',code:'Space'});
 assert.equal(h.all.planes.className,'panReady');
 const panStart={...u.get().cam};
 const nodeEl=h.all.nodes.children.find(el=>el.dataset.k==='ka');
 h.event('planes:pointerdown',{pointerId:9,button:0,clientX:400,clientY:400,target:nodeEl});
 h.event('win:pointermove',{pointerId:9,clientX:460,clientY:450});
 h.event('win:pointerup',{pointerId:9,clientX:460,clientY:450});
 h.event('win:keyup',{key:' ',code:'Space'});
 assert.ok(u.get().cam.x<panStart.x && u.get().cam.y<panStart.y,'Space+drag should pan instead of dragging note or box-selecting');

 // 6. menuAction handles native macOS menu commands cleanly.
 u.menuAction('toggle_motion');
 assert.equal(u.get().paused,true);
 u.menuAction('toggle_motion');
 assert.equal(u.get().paused,false);
 u.menuAction('guide');
 assert.match(h.all.shade.textContent,/触控板双指滑动漫游/);
 u.menuAction('back');
 assert.equal(h.all.shade.children.length,0);
});
test('macOS wheel-zoom preference falls back to classic scroll-wheel zoom',async()=>{
 const h=await mount(null,1440,900,true,undefined,{
  hostPlatform:'macos',
  navigator:{platform:'MacIntel'},
  initPrefs:{mode:'auto',scroll:'zoom'},
 });
 const u=h.ui,z0=u.get().cam.z;
 h.event('planes:wheel',{deltaY:-100,deltaMode:0});
 h.tick();
 assert.ok(u.get().cam.z>z0,'wheel-zoom preference should zoom directly on vertical wheel');
});

