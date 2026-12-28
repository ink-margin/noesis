'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process'),assert=require('node:assert/strict');
process.chdir(path.join(__dirname,'..'));
const report='Windows-QA.txt';
function verify(){
  const rows=fs.readFileSync('SHA256SUMS.txt','utf8').trimEnd().split(/\r?\n/);
  for(const row of rows){
    const m=/^([a-f0-9]{64})  (.+)$/.exec(row);
    if(!m||!path.resolve(m[2]).startsWith(process.cwd()+path.sep))throw Error('Invalid file list');
    const hash=crypto.createHash('sha256').update(fs.readFileSync(m[2])).digest('hex');
    assert.equal(hash,m[1],'Input changed: '+m[2]);
  }
  return rows.length;
}
function run(){
  if(process.platform!=='win32'||process.arch!=='x64')throw Error('BLOCKED_WINDOWS_X64');
  if(+process.versions.node.split('.')[0]<22)throw Error('BLOCKED_NODE');
  const count=verify();
  fs.writeFileSync(report,'Noesis 0.10.0 Windows x64\n'+process.version+'\nVerified '+count+' files\n');
  for(const name of ['tools/large-space.cjs','tools/windows.cjs']){
    const fd=fs.openSync(report,'a');
    console.log('Running '+name+' | see '+report);
    const result=cp.spawnSync(process.execPath,[name],{stdio:['ignore',fd,fd],env:{...process.env,NO_COLOR:'1'}});
    fs.closeSync(fd);
    if(result.error)throw result.error;
    if(result.status!==0)throw Error(name+' failed. See '+report);
  }
  verify();
  fs.appendFileSync(report,'PASS WINDOWS BUILD\n');
  console.log('PASS WINDOWS BUILD');
}
if(require.main===module)try{run()}catch(e){console.error(e.message);process.exitCode=1}
module.exports=verify;
