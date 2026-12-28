'use strict';
const pack=require('./build.cjs'),fs=require('node:fs'),path=require('node:path');
const src=path.resolve(__dirname,'../src');
const boot="const S=req('./space.cjs');req('./screen.cjs')({demo:true,audition:true,platform:()=> 'web',frameAction:async()=>false,open:async()=>({db:S.blank(),appearance:{theme:'space'},platform:'web',status:'离线预览 · 不保存'}),save(){},draft(){},page(){},views(){},prefs(){},download:async()=>{throw new Error('离线预览不保存或导出，请在桌面版写作。')}}).catch(e=>{document.getElementById('toast').textContent=String(e)})";
function inline(opts={}){
  const read=name=>fs.readFileSync(path.join(src,name),'utf8');
  return read('index.html').replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>')
    .replace('<script src="main.js"></script>',()=>'<script>'+pack({boot,...opts})+'</script>')
    .replace('<title>Noesis · 思想漫游</title>','<title>Noesis 0.10.0 · 离线预览 · 刷新后重置</title>')
    .replace(/art\/\w+\.webp|brand\.png/g,file=>'data:image/'+path.extname(file).slice(1)+';base64,'+fs.readFileSync(path.join(src,file),'base64'));
}
if(require.main===module)fs.writeFileSync(path.resolve(process.argv[2]||'Preview.html'),inline());
module.exports=inline;
