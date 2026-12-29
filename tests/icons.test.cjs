'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name));
const ico=read('src-tauri/icons/icon.ico');
const sizes=[16,24,32,48,64,128,256];
const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
test('xuan-paper ink and gold icon assets match across targets with all seven ICO frames',()=>{
  assert.equal(sha(ico),'dbfc8584c6831dc91486b608ecb7f86c40fd98b95782e8fdd4f2ed3a7f76d7fc');
  assert.deepEqual(ico,read('packaging/icon.ico'));
  assert.equal(sha(read('src/brand.png')),'bbbf42256c9d3f7e3e0eb1d2c3a24d539633b686e3b28f15176fbe09247a1b54');
  assert.deepEqual(read('src/brand.png'),read('src-tauri/icons/icon.png'));
  assert.equal(sha(read('src-tauri/icons/noesis.svg')),'5eaa282ca94f9b17b1f09b7a91c98d5627f258f7950544fd6e64ad3e9c0277f3');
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
