'use strict';
// Build in an isolated temp tree. No downloads, global Rust config changes, installation or workspace access.
const fs=require('node:fs'),os=require('node:os'),cp=require('node:child_process'),crypto=require('node:crypto');
const {join,dirname,resolve}=require('node:path'),assert=require('node:assert/strict');
const root=resolve(__dirname,'..'),version='0.10.0',target='x86_64-pc-windows-gnu';
const appName='Noesis-'+version+'-Windows-x64-Setup.exe';
const payload=['Noesis.exe','WebView2Loader.dll','README.txt','THIRD-PARTY-NOTICES.txt'];
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const first=(list,test=fs.existsSync)=>list.filter(Boolean).find(test);
function locate(home,env,docs){
  const tools='1.94.0-'+target;
  const prior=join(home,'noesis-build');
  const roots=[...new Set([docs,join(home,'Documents'),env.OneDrive&&join(env.OneDrive,'Documents')].filter(Boolean))]
    .map(dir=>join(dir,'noesis-build'));
  const projects=[prior,...roots];
  const rust=first([env.NOESIS_RUST, ...[env.RUSTUP_HOME,join(prior,'rustup'),join(home,'.rustup')].filter(Boolean)
    .map(base=>join(base,'toolchains',tools))],p=>fs.existsSync(join(p,'bin','rustc.exe'))&&fs.existsSync(join(p,'bin','cargo.exe')));
  const cargo=first([env.NOESIS_CARGO, ...projects.map(d=>join(d,'cargo')),env.CARGO_HOME,join(home,'.cargo')],
    p=>['index','cache'].every(k=>fs.existsSync(join(p,'registry',k))));
  const llvm=first([env.NOESIS_LLVM_ZIP, ...projects.flatMap(d=>[join(d,'tooling','llvm-mingw.zip'),join(d,'llvm-mingw.zip')])]);
  return {rust,cargo,llvm};
}
function run(exe,args,options={}){
  const res=cp.spawnSync(exe,args,{cwd:root,stdio:'inherit',windowsHide:true,...options});
  if(res.error)throw res.error;
  if(res.status!==0)throw Error(exe+' returned '+res.status);
}
function envFor(work,base,found,runCmd=run){
  const env={...base},paths=[],{rust,cargo,llvm}=found;
  if(rust)paths.push(join(rust,'bin'));
  if(cargo){
    const dest=join(work,'cargo');
    for(const key of ['cache','index'])fs.cpSync(join(cargo,'registry',key),join(dest,'registry',key),{recursive:true});
    env.CARGO_HOME=dest;
  }
  if(llvm){
    const dir=join(work,'cc');fs.mkdirSync(dir);
    runCmd(join(base.SystemRoot,'System32','tar.exe'),['-xf',llvm,'-C',dir]);
    const compiler=first([dir,...fs.readdirSync(dir).map(n=>join(dir,n))],d=>fs.existsSync(join(d,'bin','gcc.exe'))||fs.existsSync(join(d,'bin','x86_64-w64-mingw32-gcc.exe')));
    if(!compiler)throw Error('找不到 LLVM-MinGW 编译器。');
    const lib=join(compiler,'x86_64-w64-mingw32','lib');
    if(rust)for(const name of ['libgcc.a','libgcc_eh.a']){
      const file=join(rust,'lib','rustlib',target,'lib','self-contained',name);
      if(fs.existsSync(file)&&!fs.existsSync(join(lib,name)))fs.copyFileSync(file,join(lib,name));
    }
    paths.push(join(compiler,'bin'));
    const gcc=first(['x86_64-w64-mingw32-gcc.exe','gcc.exe'].map(p=>join(compiler,'bin',p)));
    if(gcc)env.CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER=gcc;
  }
  const pathKey=Object.keys(env).find(k=>k.toUpperCase()==='PATH')||'Path';
  env[pathKey]=[...paths,dirname(process.execPath),env[pathKey]].filter(Boolean).join(';');
  const tmp=join(work,'tmp');fs.mkdirSync(tmp);
  return Object.assign(env,{CARGO_NET_OFFLINE:'true',CARGO_TARGET_DIR:join(work,'target'),TMP:tmp,TEMP:tmp});
}
function verifyPE(b,checkIcon=false){
  assert.equal(b.readUInt16LE(0),0x5a4d);
  const off=b.readUInt32LE(0x3c);
  assert.equal(b.readUInt32LE(off),0x4550);assert.equal(b.readUInt16LE(off+4),0x8664);
  if(checkIcon){
    const ico=fs.readFileSync(join(root,'packaging','icon.ico'));
    for(let i=0;i<ico.readUInt16LE(4);i++){
      const start=6+16*i,p=ico.readUInt32LE(start+12),size=ico.readUInt32LE(start+8);
      assert.ok(b.includes(ico.subarray(p,p+size)),'Missing icon '+(ico[start]||256)+'px');
    }
  }
}
function compileSetup(stage,work,compiler,env){
  const bundle=join(root,'packaging'),src=join(bundle,'Install.cs'),expected=join(work,'Expected.cs');
  const common=['/nologo','/codepage:65001','/optimize+','/platform:x64','/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:Microsoft.CSharp.dll','/win32icon:'+join(bundle,'icon.ico'),'/win32manifest:'+join(bundle,'installer.manifest')];
  const sums=payload.map(n=>hash(fs.readFileSync(join(stage,n))));
  const resource=n=>'/resource:'+join(stage,n)+','+n;
  const setHashes=uninstaller=>fs.writeFileSync(expected,'internal static class Expected {internal static readonly string[] Hashes = {'+sums.map(x=>JSON.stringify(x)).join(',')+'}; internal const string UninstallerHash="'+uninstaller+'";}', 'ascii');
  const uninstall=join(work,'Uninstall.exe'),test=join(work,'TestSetup.exe'),setup=join(stage,appName);
  setHashes('');
  run(compiler,[...common,'/target:winexe','/define:REMOVE','/out:'+uninstall,src,expected],{env});
  const u=fs.readFileSync(uninstall);verifyPE(u,true);setHashes(hash(u));
  const data=[...payload.map(resource),'/resource:'+uninstall+',Uninstall.exe'];
  run(compiler,[...common,...data,'/target:exe','/define:TEST','/out:'+test,src,expected],{env});
  run(test,[],{env});
  run(compiler,[...common,...data,'/target:winexe','/out:'+setup,src,expected],{env});
  const result=fs.readFileSync(setup);verifyPE(result,true);
  for(const name of [...payload,'Uninstall.exe']){
    const bytes=name==='Uninstall.exe'?u:fs.readFileSync(join(stage,name));
    if(name.endsWith('.exe')||name.endsWith('.dll'))verifyPE(bytes,name.endsWith('.exe'));
    const size=Buffer.alloc(4);size.writeUInt32LE(bytes.length);
    assert.ok(result.includes(Buffer.concat([size,bytes])),name+' missing from installer');
    const tag=Buffer.from(hash(bytes),'utf16le');
    assert.ok(result.includes(tag),'Missing payload digest '+name);
    if(name!=='Uninstall.exe')assert.ok(u.includes(tag),'Missing uninstaller digest '+name);
  }
}
function build(){
  if(process.platform!=='win32'||process.arch!=='x64')throw Error('仅适用于 Windows x64。');
  if(parseInt(process.versions.node)<22)throw Error('需要 Node.js 22 或更高版本。');
  const home=os.homedir(),win=process.env.SystemRoot;
  const compiler=join(win,'Microsoft.NET','Framework64','v4.0.30319','csc.exe');
  if(!fs.existsSync(compiler))throw Error('找不到 .NET Framework 4.x 的 64 位 C# 编译器。');
  console.log('1/4  生成界面并运行回归测试');
  run(process.execPath,['tools/build.cjs']);
  run(process.execPath,['--test','--test-concurrency=1',...fs.readdirSync(join(root,'tests')).filter(n=>n.endsWith('.test.cjs')).map(n=>'tests/'+n)]);
  const workParent=join(home,'noesis-build');fs.mkdirSync(workParent,{recursive:true});
  const work=fs.mkdtempSync(join(workParent,'n0100-'));
  try{
    console.log('2/4  准备本机已有的工具链和离线依赖');
    const doc=cp.spawnSync(join(win,'System32','WindowsPowerShell','v1.0','powershell.exe'),
      ['-NoProfile','-NonInteractive','-Command',"[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetFolderPath('MyDocuments')"],{encoding:'utf8',windowsHide:true});
    const found=locate(home,process.env,doc.stdout?.trim());
    console.log('Rust:',found.rust||'PATH','\nCargo:',found.cargo||'default','\nMinGW:',found.llvm||'PATH');
    const env=envFor(work,process.env,found);
    const cargo=found.rust?join(found.rust,'bin','cargo.exe'):'cargo.exe';
    const opts=['--locked','--offline','--release','--target',target,'--manifest-path',join(root,'src-tauri','Cargo.toml'),'-j','3'];
    console.log('3/4  测试原生存储并构建 Windows 程序');
    run(cargo,['test',...opts],{env});run(cargo,['build',...opts],{env});
    const bin=join(env.CARGO_TARGET_DIR,target,'release'),stage=join(work,'stage');
    fs.mkdirSync(stage);
    for(const n of payload)fs.copyFileSync(join(n.endsWith('.txt')?join(root,'packaging'):bin,n),join(stage,n));
    console.log('4/4  核对内嵌图标、纹理、安装器与卸载器');
    run(process.execPath,['tools/verify.cjs',stage],{env});
    compileSetup(stage,work,compiler,env);
    const out=fs.mkdtempSync(join(root,'Release-0.10.0-')),portable=join(out,'Portable');
    fs.mkdirSync(portable);
    for(const n of payload)fs.copyFileSync(join(stage,n),join(portable,n));
    fs.copyFileSync(join(stage,appName),join(out,appName));
    const files=[appName,...payload.map(n=>'Portable/'+n)];
    fs.writeFileSync(join(out,'SHA256SUMS.txt'),files.map(n=>hash(fs.readFileSync(join(out,n)))+'  '+n).join('\r\n')+'\r\n');
    console.log('构建完成。没有自动安装。\n'+join(out,appName));
    const shell=cp.spawn(join(win,'explorer.exe'),[out],{detached:true,stdio:'ignore'});
    shell.on('error',()=>{});shell.unref();
  }finally{
    fs.rmSync(work,{recursive:true,force:true,maxRetries:3,retryDelay:200});
  }
}
if(require.main===module)try{build()}catch(e){console.error(e.message);process.exitCode=1}
module.exports={locate,envFor,verifyPE};
