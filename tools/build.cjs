'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'), out=path.join(root,'dist');
const entry=["space","welcome","flow","model","appearance","sound","render","screen","recovery","transfer","codec","legacy","desktop"];
// Embed only the PCM payload. Both desktop and single-file preview use the
// same offline bank, without file fetches or extra WebView permissions.
function audioBank(){
 const {cues,labels}=require('../src/sound.cjs'),sounds={};
 for(const theme of Object.keys(labels))for(const cue of [...Object.keys(cues),'bed','detail']){
  const id=theme+'-'+cue,b=fs.readFileSync(path.join(root,'src/sounds',id+'.wav'));
  const channels=cue==='bed'||cue==='detail'?2:1;
  if(b.length<48||b.length>(channels===2?28*96000+44:96044)||b.length%(2*channels)||b.toString('ascii',0,4)!=='RIFF'||
     b.toString('ascii',8,16)!=='WAVEfmt '||b.readUInt32LE(16)!==16||b.readUInt16LE(20)!==1||
     b.readUInt16LE(22)!==channels||b.readUInt16LE(32)!==2*channels||b.readUInt32LE(24)!==24000||b.readUInt16LE(34)!==16||
     b.toString('ascii',36,40)!=='data'||b.readUInt32LE(40)!==b.length-44)
    throw Error('Invalid sound asset '+id);
  sounds[id]=b.subarray(44).toString('base64');
 }
 return sounds;
}
function make(opts={}){
 const modules=entry.map(n=>{
  const file='./'+n+'.cjs';
  let body=fs.readFileSync(path.join(root,'src',file),'utf8').replace(/\r\n/g,'\n');
  if(opts.instrument&&n==='screen')body=opts.instrument(body);
  return JSON.stringify(file)+': function(module,require){\n'+body+'\n}';
 });
 modules.push('"./sound-data.cjs": function(module){module.exports='+JSON.stringify(audioBank())+'}');
 const js="(()=>{'use strict';const units={"+modules.join(',\n')+'};const cache=Object.create(null);function req(n){if(!cache[n]){const m=cache[n]={exports:{}};units[n](m,req)}return cache[n].exports}\n'+
   (opts.boot||"req('./screen.cjs')(req('./desktop.cjs')).catch(err=>{console.error(err);document.getElementById('toast').textContent='启动未完成 · '+err.message})")+'})();\n';
 new vm.Script(js);return js;
}
if(require.main===module){
 fs.mkdirSync(out,{recursive:true});
 fs.cpSync(path.join(root,'src/art'),path.join(out,'art'),{recursive:true});
 for(const name of ['index.html','style.css','brand.png'])fs.copyFileSync(path.join(root,'src',name),path.join(out,name));
 fs.writeFileSync(path.join(out,'main.js'),make());
 console.log('Noesis 0.10.0 · built desktop assets');
}
module.exports=make;module.exports.audioBank=audioBank;

