'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),os=require('node:os'),path=require('node:path'),fs=require('node:fs');
const {locate,envFor}=require('../tools/windows.cjs');
test('offline Windows build discovers the previous local cache and isolates generated files',t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'noesis-fixture-'));
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}));
  const docs=path.join(home,'文档 资料'),project=path.join(docs,'noesis-build');
  const cargo=path.join(project,'cargo'),llvm=path.join(project,'tooling','llvm-mingw.zip');
  const target='x86_64-pc-windows-gnu',rust=path.join(home,'noesis-build','rustup','toolchains','1.94.0-'+target);
  const touch=(...parts)=>{const p=path.join(...parts);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,'fixture')};
  for(const name of ['cargo','rustc'])touch(rust,'bin',name+'.exe');
  for(const name of ['libgcc.a','libgcc_eh.a'])touch(rust,'lib','rustlib',target,'lib','self-contained',name);
  for(const key of ['cache','index'])touch(cargo,'registry',key,'input');
  touch(llvm);
  const env={SystemRoot:path.join(home,'Windows'),Path:'original'};
  const found=locate(home,env,docs);
  assert.deepEqual(found,{rust,cargo,llvm});
  const work=path.join(home,'staging');
  const prepared=envFor(work,env,found,(exe,args)=>{
    assert.equal(args[1],llvm);
    touch(args[3],'llvm-mingw-20250114-ucrt-x86_64','bin','gcc.exe');
    fs.mkdirSync(path.join(args[3],'llvm-mingw-20250114-ucrt-x86_64','x86_64-w64-mingw32','lib'),{recursive:true});
  });
  assert.equal(prepared.CARGO_NET_OFFLINE,'true');
  assert.ok(prepared.CARGO_TARGET_DIR.startsWith(work));
  assert.ok(prepared.Path.startsWith(path.join(rust,'bin')));
  assert.equal(env.Path,'original');
  for(const name of ['libgcc.a','libgcc_eh.a']){
    const p=path.join(work,'cc','llvm-mingw-20250114-ucrt-x86_64','x86_64-w64-mingw32','lib',name);
    assert.equal(fs.readFileSync(p,'utf8'),'fixture');
  }
  for(const key of ['cache','index']){
    fs.writeFileSync(path.join(prepared.CARGO_HOME,'registry',key,'input'),'new');
    assert.equal(fs.readFileSync(path.join(cargo,'registry',key,'input'),'utf8'),'fixture');
  }
});
