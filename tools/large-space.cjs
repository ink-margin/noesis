'use strict';
// Replays the large workspace test using only synthetic data in memory.
const assert=require('node:assert/strict'),S=require('../src/space.cjs'),C=require('../src/codec.cjs'),
 M=require('../src/model.cjs'),T=require('../src/transfer.cjs'),append=require('../src/legacy.cjs');
async function main(){
 const d=S.blank(),page=d.pages[0],versions=Array.from({length:23},(_,j)=>'字'.repeat(999)+String.fromCharCode(0x4e00+j));
 for(let i=0;i<1000;i++){
   const k='t'+i,n=d.thoughts[k]=S.leaf(versions[0]);
   page.xy[k]=[i%40*270,Math.floor(i/40)*180];
   for(let j=1;j<=22;j++)S.revise(n,versions[j],'',1771014050100+j);
 }
 S.inspect(d);
 const old=M.initial(d);page.xy.t0=[10,0];
 const moved=M.snapshot(d,old),patch=C.plan(moved,old);
 assert.deepEqual(Object.keys(patch.files),[C.index]);
 const flat=Buffer.byteLength(JSON.stringify({...moved,thoughts:Object.fromEntries(Object.entries(moved.thoughts).map(([k,{body,...rest}])=>[k,rest])),managed:['Noesis/'+page.id+'.md']},null,2)+'\n');
 const bytes=Buffer.byteLength(patch.files[C.index]);assert.ok(bytes<100*1024);
 const files={...C.encode(old),...patch.files};
 let after=C.decode(files);assert.deepEqual(after.pages[0].xy.t0,[10,0]);
 for(const n of Object.values(after.thoughts))assert.equal(n.revisions.length,22);
 const shards=Object.keys(files).filter(k=>k.startsWith('@h')).length;
 for(const key of Object.keys(files))delete files[key];
 after=null;
 console.log('1000 notes x 1000 Chinese characters, 22 versions each. Inline layout '+flat+' bytes, frontend layout patch '+bytes+' bytes, '+shards+' reused history blocks.');
 console.log('Legacy JSON '+Buffer.byteLength(JSON.stringify(moved,null,2))+' bytes.');
 const parts=[];let size=0,peak=0;
 const write=async(cmd,args)=>{
   if(cmd==='begin_copy')return 7;
   assert.equal(cmd,'write_part');assert.equal(args.id,7);
   if(args.done)return true;
   const n=Buffer.byteLength(args.body);assert.ok(n<=524288);size+=n;peak=Math.max(peak,n);parts.push(args.body);return false;
 };
 assert.ok(await T.write(write,'fixture.json',moved));assert.ok(size>64*1024*1024);
 console.log('Compact JSON '+size+' bytes, '+parts.length+' chunks, largest payload '+peak+' bytes.');
 const read=async(cmd)=>cmd==='read_copy'?8:[parts.shift(),parts.length===0];
 const copy=await T.read(read);S.inspect(copy);
 const out=append(S.blank(),copy).db;
 const notes=Object.values(out.thoughts);assert.equal(notes.length,1000);
 for(const n of notes){
   assert.equal(n.body,versions[22]);assert.equal(n.revisions.length,22);
   n.revisions.forEach((v,i)=>assert.equal(v.body,versions[21-i]));
 }
 console.log('PASS all 1000 live bodies and 22000 revisions after chunked JS export/import and append. Simulated IPC. No Windows or user data.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
