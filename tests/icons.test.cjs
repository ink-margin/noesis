'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name));
const ico=read('src-tauri/icons/icon.ico');
const sizes=[16,24,32,48,64,128,256];
const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
test('original 0.9.0 green tile and orbital mark match the archive byte for byte',()=>{
  assert.equal(sha(ico),'1d0d086c9b5d63ebb824508c03200861d65750d6b2b0d78e1e64a8619d9d8ee5');
  assert.deepEqual(ico,read('packaging/icon.ico'));
  assert.equal(sha(read('src/brand.png')),'75806a43d5daf9b0ab0658c6e38d6a4fa66b1991b3db30689dd8d9d1f5a8eada');
  assert.deepEqual(read('src/brand.png'),read('src-tauri/icons/icon.png'));
  assert.equal(sha(read('src-tauri/icons/noesis.svg')),'6a16043c4d9a14801b895cc984dfc7bd2a21a66957c50586b17428ab4f5da462');
  assert.equal(ico.readUInt16LE(4),sizes.length);
  for(const [j,n]of sizes.entries()){
    const pos=6+j*16,offset=ico.readUInt32LE(pos+12);
    assert.equal(ico[pos]||256,n);assert.equal(ico[pos+1]||256,n);
    assert.equal(ico.toString('ascii',offset+1,offset+4),'PNG');
    assert.equal(ico.readUInt32BE(offset+16),n);
    assert.equal(ico.readUInt32BE(offset+20),n);
  }
});
test('new shortcuts select the first application icon and title bar uses the same mark',()=>{
  assert.match(read('packaging/Install.cs').toString(),/s\.IconLocation=ProgramPath\(dir\)\+",0";s\.Save\(\);/);
  assert.match(read('src/index.html').toString(),/id="logo"[^>]*><img src="brand.png"/);
  assert.deepEqual(JSON.parse(read('src-tauri/tauri.conf.json')).bundle.icon,['icons/icon.ico']);
});
