'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path');
const S=require('../src/space.cjs'), C=require('../src/codec.cjs'), R=require('../src/recovery.cjs'),
 M=require('../src/model.cjs'), T=require('../src/transfer.cjs'),G=require('../src/render.cjs'),
 sample=require('./fixture.cjs'),mount=require('./harness.cjs'),append=require('../src/legacy.cjs');
const click=e=>e.onclick({stopPropagation(){}});
const plain=x=>JSON.parse(JSON.stringify(x));
const combine=(files,patch)=>{
  const out={...files,...patch.files},idx=JSON.parse(out[C.index]);
  for(const key of Object.keys(out))if(key.startsWith('@')&&!idx.blocks?.includes(key))delete out[key];
  for(const k of patch.removed)delete out[k];return out;
};
test('legacy history remains readable, upgrades on the next edit, and missing blocks stop opening',()=>{
 const d=sample();S.revise(d.thoughts.ka,'版本二','短名',1234);
 const old=C.encode(d),index=JSON.parse(old[C.index]);
 for(const f of index.blocks)delete old[f];
 index.thoughts.ka.revisions=d.thoughts.ka.revisions;
 delete index.blocks;index.format=4;old[C.index]=JSON.stringify(index);
 const base=C.decode(old);assert.deepEqual(base,d);
 const copy=M.initial(base);base.pages[0].xy.ka[0]+=1;
 const next=M.snapshot(base,copy),patch=C.plan(next,copy,true),files=combine(old,patch);
 assert.equal(JSON.parse(files[C.index]).format,5);assert.deepEqual(C.decode(files),next);
 const slot=Object.keys(files).find(k=>k.startsWith('@h'));delete files[slot];
 assert.throws(()=>C.decode(files),/历史分块/);
 files[slot]=JSON.stringify({other:[]});assert.throws(()=>C.decode(files),/归属/);
 assert.ok(!JSON.parse(old[C.index]).blocks,'source not mutated');
});
test('layout-only patch skips history and Markdown, a single revision writes only its own block',()=>{
 const d=sample();for(const [i,n]of Object.values(d.thoughts).entries())S.revise(n,'版本'+i);
 const base=M.initial(d);d.pages[0].xy.ka[0]++;const next=M.snapshot(d,base);
 const before=C.encode(base),move=C.plan(next,base);assert.deepEqual(Object.keys(move.files),[C.index]);
 assert.deepEqual(C.decode(combine(before,move)),next);
 S.revise(d.thoughts.kb,'重复修改','',5566);
 const cur=M.snapshot(d,next),edit=C.plan(cur,next);
 assert.equal(Object.keys(edit.files).filter(k=>k.startsWith('@h')).length,1);
 assert.equal(Object.keys(edit.files).filter(k=>k.endsWith('.md')).length,1);
 assert.deepEqual(C.decode(combine(combine(before,move),edit)),cur);
 assert.equal(base.thoughts.kb.revisions.length,1);
});
test('recycle bin survives restart and reinstates all references, layouts, history and groups',()=>{
 const d=sample();S.reference(d,'ka','home','questions',[322,660],'detail');
 S.revise(d.thoughts.ka,'记得原来这句话','别名',9000);
 const orig=S.clone(d);
 R.take(d,['ka','kb','kc']);S.inspect(d);
 assert.ok(!S.group(d,'kant'));assert.ok(!d.thoughts.ka);
 const out=C.decode(C.encode(d));assert.equal(out.trash[0].fragment.pages.length,2);
 assert.ok(!JSON.parse([...T.chunks(d)].join('')).trash,'manual copies contain active data only');
 R.restore(out,0);assert.deepEqual(out.pages,orig.pages);
 assert.deepEqual(out.thoughts,orig.thoughts);assert.equal(out.trash,undefined);
 for(const name of ['groups','edges'])assert.deepEqual(new Map(out[name].map(e=>[e.id,e])),new Map(orig[name].map(e=>[e.id,e])));
});
test('restore after multiple deletes preserves newer text and links regardless of restore order',()=>{
 for(const i of [0,1]){
  const d=sample(),orig=S.clone(d);R.take(d,['ka']);R.take(d,['kb']);
  S.revise(d.thoughts.kc,'后来写的段落');
  R.restore(d,i);R.restore(d,0);S.inspect(d);
  assert.deepEqual(S.group(d,'kant').ids,S.group(orig,'kant').ids);
  assert.equal(d.thoughts.kc.body,'后来写的段落');
  assert.equal(d.edges.length,orig.edges.length);
 }
});
test('manual backup handles UTF-8, an interrupted write, and cancel without append',async()=>{
 const d=sample();d.thoughts.ka.body='熊猫🐼'.repeat(78000);
 const out=[];const call=async(cmd,args)=>{
   if(cmd==='begin_copy')return 7;
   if(cmd==='write_part'){
    assert.equal(args.id,7);assert.ok(Buffer.byteLength(args.body)<=512*1024);
    assert.equal(Buffer.from(args.body).toString(),args.body);out.push(args.body);return args.done;
   }throw Error(cmd)
 };
 assert.equal(await T.write(call,'t',d),true);assert.ok(out.length>3);
 const data=await T.read(async(cmd)=>cmd==='read_copy'?7:[out.shift(),out.length===0]);
 assert.deepEqual(data,d);assert.equal(append(S.blank(),data).db.pages.length,d.pages.length+1);
 let cancelled=false;await assert.rejects(T.write(async cmd=>{
   if(cmd==='begin_copy')return 19;if(cmd==='cancel_copy')cancelled=true;else throw Error('磁盘空间不足')
 },'t',d),/磁盘空间不足/);assert.ok(cancelled);
 assert.equal(await T.read(async()=>null),null);
});
test('extreme zoom opens only on an actual thought, Escape and wheel preserve the original camera', async()=>{
 for(const reduced of [true,false]){
  const h=await mount(null,1400,900,reduced),u=h.ui;
  u.zoomTo(3.1);for(let i=0;i<42;i++)u.render(performance.now()+i*40);
  const origin=plain(u.get().cam),item=u.get().items.find(a=>a.k==='focus');
  h.event('planes:wheel',{deltaY:-150,clientX:700,clientY:450,target:item.v});
  for(let i=0;i<42;i++)u.render(performance.now()+1800+i*40);
  assert.equal(h.all.shade.children[0]?.id,'deepRead');
  assert.ok(h.all.shade.textContent.includes(item.body));
  h.event('win:keydown',{key:'Escape'});h.tick();
  assert.equal(h.all.shade.children.length,0);assert.deepEqual(plain(u.get().cam),origin);
  h.event('planes:wheel',{deltaY:-180,clientX:0,clientY:0});
  for(let i=0;i<42;i++)u.render(performance.now()+3600+i*40);
  assert.equal(h.all.shade.children.length,0,'blank space must remain a canvas');
 }
});
test('immersive edit uses the same revision, undo and redo pipeline', async()=>{
 const h=await mount(),u=h.ui;u.select('focus');
 const orig=u.get().stable.thoughts.focus.body;
 u.zoomTo(3.75);h.tick();const top=h.all.shade.children[0].children[0];
 click(top.children.at(-1));const t=h.all.write.children[0];assert.equal(t.value,orig);
 t.value+='继续写';t.oninput();h.tick();assert.ok(u.finish().ok);
 assert.equal(u.get().stable.thoughts.focus.revisions[0].body,orig);
 u.history();assert.equal(u.get().stable.thoughts.focus.body,orig);
 u.history(true);assert.equal(u.get().stable.thoughts.focus.body,orig+'继续写');
});
test('idle motion animation skips distant projected points on a 1200-note page',async()=>{
 const h=await mount([1,1200],1440,900,false),u=h.ui;
 u.go('p0','t0_600');
 for(let i=0;i<45;i++)u.render(performance.now()+i*40);
 const a=u.get();assert.ok(a.frameItems.length<15);assert.ok(a.frameCurves.length<16);
 const k=a.frameItems[0].k,far=a.items.find(b=>b.outside);
 const point=a.points[k],fixed=a.points[far.k];
 u.render(performance.now()+1900);
 assert.equal(u.get().points[far.k],fixed);assert.notEqual(u.get().points[k],point);
});
test('stellar hierarchy uses real degree, distinguishes isolated pairs and never dims text',()=>{
 const d=S.blank();for(let i=0;i<8;i++){d.thoughts['t'+i]=S.leaf('内容');d.pages[0].xy['t'+i]=[i,0]}
 d.edges=[S.link('t0','t1'),...['t3','t4','t5','t6'].map(k=>S.link('t2',k))];
 const ix=M.index(d);assert.equal(G.stellarProfile(ix,'t0').pair,'t1');
 assert.ok(G.stellarProfile(ix,'t2').hub);assert.equal(G.stellarProfile(ix,'t3').pair,'');
 assert.equal(G.stellarProfile(ix,'t7').degree,0);
 assert.ok(G.stellarProfile(ix,'t7',1,182*86400000).gain<.8);
 assert.equal(G.stellarProfile(ix,'t7',0).gain,1);
});

const wait=()=>new Promise(r=>setImmediate(r));
function button(root,text){
 const walk=e=>e.tagName==='button'&&e.textContent.includes(text)?e:e.children.map(walk).find(Boolean);
 const found=walk(root);assert.ok(found,'missing button '+text+' in '+root.textContent.slice(0,160));return found;
}
async function desktopUI(broken=false){
 const events=[],out=[];
 const localStorage={getItem:()=>null,setItem(){},removeItem(){}};
 const invoke=async(cmd,args)=>{
   events.push(cmd);
   if(cmd==='host_platform')return 'windows';
   if(cmd==='frame_action')return false;
   if(cmd==='open_space'){
     if(broken)throw Error('历史分块校验失败');
     return {path:'fixture',disk:{revision:'r0',files:C.encode(sample())},first:false,platform:'windows'};
   }
   if(cmd==='list_backups')return [{id:'demo',at:1771014050100}];
   if(cmd==='read_backup'){assert.equal(args.id,'demo');return {files:C.encode(sample())}}
   if(cmd==='begin_copy')return 12;
   if(cmd==='write_part'){out.push(args.body);return args.done}
   if(cmd==='save_space')return 'r1';
   throw Error('Unexpected '+cmd);
 };
 const js=new (require('node:vm').Script)(require('../tools/build.cjs')());
 const h=await mount(null,1440,900,true,js,{localStorage,__TAURI__:{core:{invoke}}});
 return {...h,events,out};
}
test('startup recovery permits exporting verified snapshots but never overwrites a damaged workspace',async()=>{
 const {all,events,out}=await desktopUI(true);click(button(all.shade,'查看自动备份'));await wait();
 click(button(all.shade,'查看'));await wait();assert.match(all.shade.textContent,/备份预览/);
 assert.doesNotMatch(all.shade.textContent,/追加副本/);
 click(button(all.shade,'另存 JSON'));await wait();assert.deepEqual(JSON.parse(out.join('')),sample());
 assert.ok(!events.includes('save_space'));
});
test('automatic snapshot preview appends on confirmation, with undo, without overwriting live thoughts',async()=>{
 const h=await desktopUI();const {all,event}=h;
 event('win:keydown',{key:'e',ctrlKey:true});
 click(button(all.float,'自动备份'));await wait();
 click(button(all.shade,'查看'));await wait();
 click(button(all.shade,'追加副本'));assert.match(all.shade.textContent,/现有笔记不变/);
 click(button(all.shade,'追加副本'));assert.match(all.nodes.textContent,/分组甲/);
 event('win:keydown',{key:'z',ctrlKey:true});assert.match(all.nodes.textContent,/分组甲/);
});
test('recycle bin UI goes through the normal commit and undo path',async()=>{
 const h=await mount(),u=h.ui;const {event,all}=h;
 u.select('ka');event('win:keydown',{key:'Delete'});
 click(button(all.shade,'删除'));assert.equal(u.get().stable.trash.length,1);
 event('win:keydown',{key:'e',ctrlKey:true});click(button(all.float,'回收站'));
 click(button(all.shade,'节点甲一'));click(button(all.shade,'恢复到原页'));
 assert.equal(u.get().stable.thoughts.ka.body,sample().thoughts.ka.body);
 assert.equal(u.get().stable.trash,undefined);
 u.history();assert.equal(u.get().stable.trash.length,1);
 u.history(true);assert.equal(u.get().stable.trash,undefined);
});
