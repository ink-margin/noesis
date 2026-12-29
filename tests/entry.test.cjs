'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const mount=require('./harness.cjs'),pack=require('../tools/build.cjs'),inline=require('../tools/preview.cjs');
const codec=require('../src/codec.cjs'),sample=require('./fixture.cjs'),base=path.resolve(__dirname,'..');
test('self-contained preview embeds every art asset and boots cleanly without storage',async()=>{
  const html=inline(),js=html.split('<script>')[1].split('</script>')[0];
  assert.ok(!html.includes('art/'));assert.equal((html.match(/data:image\/png;base64,/g)||[]).length,2);
  assert.equal((html.match(/data:image\/webp;base64,/g)||[]).length,16);
  for(const file of fs.readdirSync(path.join(base,'src','art')))assert.ok(html.includes(fs.readFileSync(path.join(base,'src','art',file),'base64')));
  const h=await mount(null,1440,900,true,new vm.Script(js));h.tick();
  assert.equal(h.all.body.dataset.theme,'white');
  assert.equal(h.all.nodes.children.filter(el=>el.dataset.g).length,3);
  assert.match(h.all.nodes.textContent,/欢迎来到 Noesis/);
  assert.match(h.all.bottom.textContent,/离线预览/);
  assert.equal(h.all.toast.textContent,'');
});
test('first launch seeds the single-page interactive welcome guide in white theme while custom empty workspaces stay blank',async()=>{
  const events=[],disk={revision:'rev0',files:{}};
  const localStorage={getItem:()=>null,setItem(){},removeItem(){}};
  const invoke=async(cmd,args)=>{
    events.push(cmd);
    if(cmd==='open_space')return {path:'fixture',disk,first:true,platform:'windows'};
    if(cmd==='save_space'){Object.assign(disk.files,args.files);return 'rev1'}
    if(cmd==='finish_close')return;
    if(cmd==='frame_action')return false;
    throw Error('Unexpected native command '+cmd);
  };
  const h=await mount(null,1440,900,true,new vm.Script(pack()),{localStorage,__TAURI__:{core:{invoke}}});
  h.tick();assert.equal(h.all.body.dataset.theme,'white');
  await h.env.noesisClose();
  const saved=codec.decode(disk.files);
  assert.equal(saved.pages.length,1);
  assert.equal(saved.pages[0].title,'欢迎来到 Noesis');
  assert.equal(Object.keys(saved.thoughts).length,10);
  assert.equal(saved.groups.length,3);
  assert.equal(saved.bookmarks.length,2);
  // A user-selected empty folder (first:false) opens cleanly blank without seeding the guide.
  const blankDisk={revision:'rev0',files:{}};
  const h2=await mount(null,1440,900,true,new vm.Script(pack()),{localStorage,__TAURI__:{core:{invoke:async(cmd,args)=>{
    if(cmd==='open_space')return {path:'custom',disk:blankDisk,first:false,platform:'windows'};
    if(cmd==='save_space'){Object.assign(blankDisk.files,args.files);return 'rev1'}
    if(cmd==='finish_close')return;
    if(cmd==='frame_action')return false;
    throw Error('Unexpected native command '+cmd);
  }}}});
  h2.tick();await h2.env.noesisClose();
  const emptySaved=codec.decode(blankDisk.files);
  assert.equal(emptySaved.pages.length,1);
  assert.equal(Object.keys(emptySaved.thoughts).length,0);
  assert.equal(emptySaved.groups.length,0);
});
test('unmodified desktop entry restores cached space settings, bootstraps existing notes and closes cleanly',async()=>{
  const events=[],disk={revision:'rev0',files:codec.encode(sample())};
  const localStorage={getItem:key=>key==='noesis:appearance:1'?JSON.stringify({theme:'space'}):null,setItem(){},removeItem(){}};
  const invoke=async cmd=>{
    events.push(cmd);
    if(cmd==='open_space')return {path:'fixture',disk,first:false,platform:'windows'};
    if(cmd==='finish_close')return;
    if(cmd==='frame_action')return false;
    throw Error('Unexpected native command '+cmd);
  };
  const h=await mount(null,1440,900,true,new vm.Script(pack()),{localStorage,__TAURI__:{core:{invoke}}});
  h.tick();assert.equal(h.all.body.dataset.theme,'space');assert.match(h.all.nodes.textContent,/分组甲/);
  assert.equal(h.all.nodes.children.filter(el=>el.dataset.g).length,5);
  await h.env.noesisClose();assert.equal(events.at(-1),'finish_close');assert.ok(!events.includes('save_space'));
  const native=fs.readFileSync(path.join(base,'src-tauri/src/main.rs'),'utf8'),source=fs.readFileSync(path.join(base,'src/desktop.cjs'),'utf8');
  for(const [,command]of source.matchAll(/call\('([a-z_]+)'/g))assert.ok(native.includes('fn '+command+'('),command);
});
