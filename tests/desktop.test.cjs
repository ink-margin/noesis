'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const S=require('../src/space.cjs'), M=require('../src/model.cjs'), C=require('../src/codec.cjs'),sample=require('./fixture.cjs');
async function sandbox(save,files=C.encode(sample())){
  const events=[],kv=new Map(),sent=[];
  global.localStorage={getItem:k=>kv.get(k)||null,setItem:(k,v)=>kv.set(k,v),removeItem:k=>kv.delete(k)};
  global.window={addEventListener(){},__TAURI__:{core:{invoke:async(cmd,args)=>{
    events.push(cmd);
    if(cmd==='open_space')return {platform:'windows',path:'fixture',disk:{revision:'r0',files}};
    if(cmd==='save_space'){sent.push(args);return save(args)}
    if(cmd==='write_copy'){sent.push(args);return true}
    if(cmd==='reveal_space')return true;
    if(cmd==='finish_close')return;
    throw Error(cmd)
  }}}};
  delete require.cache[require.resolve('../src/desktop.cjs')];const app=require('../src/desktop.cjs');
  const handle={notify:(t)=>events.push(t),editing:()=>false,hostModal:()=>({appendChild(){}}),close(){}};
  return {events,kv,sent,app,handle}
}
test('coalesce rapid edits; close waits for the latest revision and preserves drafts until committed',async()=>{
 const rig=await sandbox(async()=> 'r1'),{app,events,handle,sent,kv}=rig;
 const init=await app.open();app.ready(handle);app.draft({body:'输入'});
 let d=init.db,prev=init.baseline;
 for(let n=0;n<10;n++){d.thoughts.ka.body+='改';prev=M.snapshot(d,prev);app.save(prev,'home')}
 app.draft(null);
 assert.equal(sent.length,0);
 const key='noesis:desktop:draft:fixture';assert.ok(kv.has(key));
 await window.noesisClose();assert.equal(events.at(-1),'finish_close');
 assert.equal(sent.length,1);assert.deepEqual(Object.keys(sent[0].files),['Noesis/kant.md']);assert.ok(sent[0].files['Noesis/kant.md'].includes('改'.repeat(10)));assert.equal(kv.has(key),false);
});
test('in-flight save uses the acknowledged revision and preserves the next draft',async()=>{
 let release,mark;const started=new Promise(r=>mark=r);
 const {app,sent,handle,kv}=await sandbox(async a=>{
   if(a.expected==='r0')return new Promise(r=>{release=r;mark()});return 'r2'
 });
 const x=await app.open();app.ready(handle);x.db.thoughts.ka.body+='甲';
 const a=M.snapshot(x.db,x.baseline);const p=app.save(a,'home',true);await started;
 x.db.thoughts.mb.body+='乙';const b=M.snapshot(x.db,a);app.save(b,'home',true);app.draft({body:'还有一段没写完'});release('r1');await p;
 assert.equal(sent.length,2);assert.equal(sent[1].expected,'r1');assert.deepEqual(Object.keys(sent[1].files),['Noesis/marx.md']);
 assert.ok(kv.get('noesis:desktop:draft:fixture').includes('还有一段没写完'));
});
test('conflict holds draft; no implicit overwrite or auto-close',async()=>{
 const {app,handle,events,sent,kv}=await sandbox(async()=>{throw Error('外部编辑')});
 const x=await app.open();app.ready(handle);x.db.thoughts.ka.body+='保留';
 app.draft({body:'保留'});const ok=await app.save(M.snapshot(x.db,x.baseline),'home',true);app.draft(null);
 assert.equal(ok,false);assert.ok(kv.has('noesis:desktop:draft:fixture'));assert.equal(sent.length,1);
 assert.equal(events.at(-1),'保存异常');assert.ok(!events.includes('finish_close'))
});
test('malformed Markdown recovery is export only',async()=>{
 const files=C.encode(sample());files['Noesis/kant.md']+='未标记原文';
 const {app,events,sent}=await sandbox(()=>{},files);
 await assert.rejects(app.open(),e=>e.canRescue===true);
 await app.recoverText();assert.equal(events.includes('save_space'),false);assert.ok(sent[0].body.includes('未标记原文'))
});
test('native macOS menu bridge forwards UI commands and workspace actions',async()=>{
 const menuCalls=[];
 const {app,events,handle}=await sandbox(async()=>'r1');
 handle.menuAction=act=>menuCalls.push(act);
 await app.open();app.ready(handle);
 window.noesisMenu('settings');
 window.noesisMenu('back');
 window.noesisMenu('reveal');
 assert.deepEqual(menuCalls,['settings','back']);
 assert.ok(events.includes('reveal_space'));
});

