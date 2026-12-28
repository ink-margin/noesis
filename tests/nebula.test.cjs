'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),mount=require('./harness.cjs');
const S=require('../src/space.cjs'),C=require('../src/codec.cjs'),R=require('../src/render.cjs');
const click=v=>v.onclick({stopPropagation(){}});
test('same-page automatic inks are distinct beyond all presets, even with an uppercase imported ink',()=>{
  const d=S.blank(),p=d.pages[0],used=new Set();
  for(let i=0;i<155;i++){
    const k='k'+i;
    p.xy[k]=[100*(i%7),100*Math.floor(i/7)];d.thoughts[k]=S.leaf(k);
    const a=S.inksFor(d,p.id,[k]);
    assert.equal(a,S.inksFor(d,p.id,[k]));
    const g=S.makeGroup(d,p.id,[k],k,i===0?'#518B76':undefined);
    assert.equal(g.ink.toLowerCase(),a);
    assert.ok(!used.has(a));used.add(a);
  }
  assert.equal(used.size,155);
  const manual=S.makeGroup(d,p.id,['k1'],'手动同色','#518b76');
  assert.equal(manual.ink,'#518b76');
  const p2=S.empty('另一页');d.pages.push(p2);p2.xy.k0=[0,0];
  assert.equal(S.makeGroup(d,p2.id,['k0'],'另一组').ink,'#518b76');
  assert.deepEqual(C.decode(C.encode(d)),d);
});
test('changing a swatch updates the visible wash, exact chip and atlas, including undo, redo, custom ink and hide/show',async()=>{
  const h=await mount(),u=h.ui;
  const calls=[];
  const scene=u.get().scene;
  scene.group=(...args)=>calls.push({id:args[10],ink:args[5],mini:args[9],level:args[8]});
  const current=()=>u.get().labels.find(l=>l.g.id==='kant');
  const menu=()=>u.groupSettings(current().v,current().g);
  const custom=()=>h.all.float.children[2].children[0];
  const popItem=label=>h.all.float.children.find(v=>v.textContent===label);
  let previous;
  function check(hex,visible=true){
    u.render(performance.now()+100);
    const ink=current().g.ink;
    assert.equal(ink,hex);assert.equal(current().v.style['--dot'],hex);
    const get=(mini)=>calls.find(row=>row.id==='kant'&&row.mini===mini);
    const preview=u.previewFor(u.get().pg);
    if(previous)assert.notEqual(preview,previous,'old preview remained cached');
    previous=preview;
    for(const mini of [true,false])assert.equal(get(mini)?.ink,visible?hex:undefined);
    calls.length=0;
    assert.deepEqual(Object.keys(h.env.lastPatch?.files||{}).filter(n=>n.endsWith('.md')),[]);
  }
  u.paintLook({theme:'space'});check('#518b76');
  menu();const violet=h.all.float.children[1].children[4];
  assert.match(violet.title,/本页已用/);click(violet);check('#927bb5');
  menu();const next=h.all.float.children[2].children.find(v=>v.textContent==='选个未用色');
  assert.ok(next);click(next);check('#518b76');
  u.history();check('#927bb5');u.history();check('#518b76');u.history(true);check('#927bb5');
  menu();const input=custom();input.value='#fd472e';input.onchange();check(input.value);
  menu();click(popItem('隐藏星云'));check(input.value,false);
  menu();click(popItem('显示星云'));check(input.value);
  const decoded=C.decode(C.encode(u.get().stable));
  assert.equal(S.group(decoded,'kant').ink,'#fd472e');
  assert.equal(S.group(decoded,'shell').ink,'#927bb5');
});
test('rendering or changing camera scale never recolours or reshuffles a group',()=>{
  const scene=new R.Scene(null,()=>{});scene.theme='space';scene.night=true;
  function call(idx,ink,id,level,mini){
    const geometry=[];
    const ctx={save(){},restore(){},translate(){},scale(...args){geometry.push(args)},rotate(...args){geometry.push(args)},drawImage(img,...args){geometry.push(args)}};
    scene.nebula=(key,hex,small)=>{assert.equal(hex,ink);assert.equal(small,mini);geometry.push(key);return {}};
    scene.group(ctx,0,0,250,134,ink,idx,1,level,mini,id);
    return geometry;
  }
  const base=call(0,'#ff0033','groupX',0,false);
  for(let i=0;i<5;i++)for(const mini of [true,false])
    assert.deepEqual(call(4+i,'#18c8c0','groupX',i,mini),base);
  assert.notDeepEqual(call(0,'#ff0033','groupY',0,false),base);
});
test('dark space, light space and switching back to paper clear atmosphere state',()=>{
  const area={style:{},getContext:()=>({setTransform(){}})},scene=new R.Scene(area,()=>{});
  const cam={x:0,y:0,z:1};
  scene.backdrop({theme:'space',bg:'#060a12'},900,720,1);
  scene.view(cam,false,true,true);const groupDepth=+area.style.opacity;
  assert.ok(area.style.filter.includes('saturate'));
  scene.view(cam,false,true,false);assert.ok(+area.style.opacity>groupDepth);
  assert.equal(area.style.filter,'');
  scene.view(cam,true,true);assert.equal(area.style.filter,'');
  scene.backdrop({theme:'space',bg:'#fefefe'},900,720,1);
  scene.view(cam,false,true,true);assert.equal(scene.night,false);
  scene.backdrop({theme:'ink',bg:'#fbf3e5'},900,720,1);
  assert.equal(area.style.filter,'');
});
test('idle floating leaves the cached colour layer alone until a real edit',async()=>{
  const h=await mount(null,1440,900,false),u=h.ui;
  let n=0;u.get().scene.group=()=>n++;u.paintLook({theme:'space'});
  const t=performance.now();u.render(t);
  assert.ok(n>0);
  const start=n;
  for(let j=1;j<=60;j++)u.render(t+j*16.7);
  assert.equal(n,start);
  const g=u.get().labels[0].g;u.change(()=>{g.ink='#7b6ec5'});
  u.render(t+1100);assert.ok(n>start);
});
