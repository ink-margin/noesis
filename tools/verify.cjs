'use strict';
const fs=require('node:fs'),z=require('node:zlib'),path=require('node:path'),assert=require('node:assert/strict');
const dir=path.resolve(process.argv[2]), data=fs.readFileSync(path.join(dir,'Noesis.exe'));
const pe=data.readUInt32LE(0x3c);
assert.equal(data.readUInt16LE(pe+4),0x8664,'Expected x64');
const art=fs.readdirSync(path.join(__dirname,'../dist/art')).map(k=>'art/'+k);
for(const name of ['main.js','style.css','index.html','brand.png',...art]){
 const tag=Buffer.from('/'+name);
 let i=-1,matched=false;
 const expected=fs.readFileSync(path.join(__dirname,'../dist',name));
 while((i=data.indexOf(tag,i+1))!==-1){
   let got;
   try {got=z.brotliDecompressSync(data.subarray(i+tag.length),{maxOutputLength:Math.max(4*1024*1024,expected.length+65536)})}catch{continue}
   if(name==='index.html'){
     if(['atlasNodes','atlasLinks','id="peek"','id="pageLayer"','id="currents"','src="brand.png"','src="main.js"','href="style.css"'].every(s=>got.includes(s)))matched=true;
   } else matched=got.equals(expected);
   if(matched)break;
 }
 assert.ok(matched,'Embedded resource mismatch: '+name);
 console.log('OK embedded '+name);
}
assert.equal(fs.readFileSync(path.join(__dirname,'../dist/main.js'),'utf8'),require('./build.cjs')());
console.log('OK x64 and reproducible front end');

