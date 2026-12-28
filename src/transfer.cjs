'use strict';
const S=require('./space.cjs');
// UTF-16 code units take at most three UTF-8 bytes per unit. Keep pairs intact.
const chunk=128*1024;
function* pieces(text){
  for(let i=0;i<text.length;){
    let end=Math.min(text.length,i+chunk);
    if(end<text.length && /[\ud800-\udbff]/.test(text[end-1]))end--;
    yield text.slice(i,end);i=end;
  }
}
function* tokens(db){
  yield '{';
  let separator='';
  for(const [key,value] of Object.entries(db)){
    // Deleted notes stay in local recovery, never in a shared JSON export.
    if(key==='trash'||key==='archive'||key==='blocks'||value===undefined)continue;
    yield separator+JSON.stringify(key)+':';separator=',';
    if(key==='thoughts'){
      yield '{';let comma='';
      for(const k of Object.keys(value)){
        yield comma+JSON.stringify(k)+':'+JSON.stringify(value[k]);comma=',';
      }
      yield '}';
    }else if(Array.isArray(value)){
      yield '[';let comma='';
      for(const v of value){yield comma+JSON.stringify(v);comma=','}
      yield ']';
    }else yield JSON.stringify(value);
  }
  yield '}\n';
}
function* chunks(db){
  let pending='';
  for(const token of tokens(db)){
    if(pending.length+token.length>chunk){if(pending)yield pending;pending=''}
    if(token.length>=chunk)yield* pieces(token);
    else pending+=token;
  }
  if(pending)yield pending;
}
async function write(call,name,db){
  S.inspect(db);
  const id=await call('begin_copy',{name});
  if(id==null)return false;
  try{
    for(const body of chunks(db))await call('write_part',{id,body,done:false});
    if(!await call('write_part',{id,body:'',done:true}))throw Error('备份没有写完');
    return true;
  }catch(e){await call('cancel_copy',{id}).catch(()=>{});throw e}
}
async function read(call){
  const id=await call('read_copy');
  if(id==null)return null;
  const parts=[];
  try{
    for(;;){
      const [piece,done]=await call('read_part',{id});
      if(typeof piece!=='string'||(!piece&&!done))throw Error('备份传输中断');
      parts.push(piece);if(done)break;
    }
    const raw=parts.join('');parts.length=0;
    return JSON.parse(raw.charCodeAt(0)===0xfeff?raw.slice(1):raw);
  }catch(e){await call('cancel_copy',{id}).catch(()=>{});throw e}
}
module.exports={chunks,write,read};
