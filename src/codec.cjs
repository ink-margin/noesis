'use strict';
const S = require('./space.cjs'),
  index = '.noesis/space.json';
const pathFor = id => 'Noesis/' + id + '.md';
const requireOk = (v, t) => {
  if (!v) throw Error(t);
};
function owners(d) {
  const out = new Map();
  for (const g of d.groups)
    out.set(pathFor(g.id), { title: g.title, keys: g.ids.filter(k => d.thoughts[k].home === g.id) });
  for (const p of d.pages) {
    const keys = Object.keys(p.xy).filter(k => !d.thoughts[k].home && (!d.thoughts[k].origin||d.thoughts[k].origin===p.id));
    if (keys.length) out.set(pathFor(p.id), { title: p.title + ' · 散记', keys });
  }
  return out;
}
const protect = s => s.replace(/^(\\*)(<!-- \/?noesis:)/gm, '\\$1$2'),
  recover = s => s.replace(/^\\(\\*)(<!-- \/?noesis:)/gm, '$1$2');
const start = k => '<!-- noesis:' + k + ' -->',
  end = k => '<!-- /noesis:' + k + ' -->';
// These are logical block IDs, never paths. The desktop store publishes immutable
// objects before the index and includes only their digests in rollback records.
function bucket(k){
  let h=0;
  for(let i=0;i<k.length;i++)h=(Math.imul(h,31)+k.charCodeAt(i))|0;
  return '@h'+((h^(h>>>8))&255).toString(16).padStart(2,'0');
}
function histories(d){
  const parts=new Map();
  for(const [k,n] of Object.entries(d.thoughts))if(n.revisions!==undefined){
    const slot=bucket(k);
    if(!parts.has(slot))parts.set(slot,{});
    parts.get(slot)[k]=n.revisions;
  }
  if(d.trash)parts.set('@trash',d.trash);
  return parts;
}
function splitHistories(d,base,files,legacy){
  const next=histories(d),prev=base&&!legacy?histories(base):new Map();
  for(const [slot,rows]of next){
    const prior=prev.get(slot);
    if(rows===prior)continue;
    if(prior&&slot!=='@trash'&&Object.keys(rows).length===Object.keys(prior).length&&
       Object.keys(rows).every(k=>prior[k]===rows[k]))continue;
    files[slot]=JSON.stringify(rows);
  }
  const blocks=[...next.keys()].sort();
  return blocks;
}
function plan(d,base=null,legacy=false){
  // 'base' is always the immutable last acknowledged revision, never an in-flight writer.
  const files={}, names=owners(d), prev=base?owners(base):new Map();
  const removed=[...prev.keys()].filter(k=>!names.has(k));
  for (const [f,{title,keys}] of names){
    const before=prev.get(f);
    if(before&&title===before.title&&keys.length===before.keys.length&&
       keys.every((k,i)=>k===before.keys[i]&&d.thoughts[k].body===base.thoughts[k].body))continue;
    files[f]='# '+title+'\n\n'+keys.map(k=>start(k)+'\n'+protect(d.thoughts[k].body)+'\n'+end(k)+'\n').join('\n');
  }
  const changed=legacy||!base||base.trash!==d.trash||base.pages!==d.pages||base.groups!==d.groups||base.edges!==d.edges||base.bookmarks!==d.bookmarks||
    Object.keys(base.thoughts).length!==Object.keys(d.thoughts).length||
    Object.keys(d.thoughts).some(k=>{
      const before=base.thoughts[k],now=d.thoughts[k];
      return !before||(before!==now&&['pin','home','origin','alias','updated','revisions'].some(f=>before[f]!==now[f]));
    });
  if(changed){
    const thoughts={},blocks=splitHistories(d,base,files,legacy);
    for (const [k,n] of Object.entries(d.thoughts)){ const {body,revisions,...meta}=n;thoughts[k]=meta }
    const {trash,...active}=d;
    files[index]=JSON.stringify({...active,thoughts,...(blocks.length?{format:5,blocks}:{}),managed:[...names.keys()].sort()})+'\n';
  }
  return {files,removed}
}
function encode(d){ S.inspect(d);return plan(d).files }
function decode(files) {
  const x = JSON.parse(files[index]),
    { managed } = x;
  const split=x.format===5;
  const blocks=split?x.blocks:[];
  requireOk(Array.isArray(blocks)&&new Set(blocks).size===blocks.length&&blocks.length<=257&&
    blocks.every(k=>/^@(?:h[a-f0-9]{2}|trash)$/.test(k)&&typeof files[k]==='string'),'历史分块缺失或损坏');
  requireOk(Array.isArray(managed) && managed.length + blocks.length + 1 === Object.keys(files).length, '清单与文件不匹配');
  delete x.managed;
  if(split){
    delete x.blocks;delete x.archive;x.format=4;
    for(const key of blocks){
      const rows=JSON.parse(files[key]);
      if(key==='@trash'){x.trash=require('./recovery.cjs').validate(rows);continue}
      requireOk(rows&&typeof rows==='object'&&!Array.isArray(rows),'历史分块无效');
      for(const [k,r]of Object.entries(rows)){
        requireOk(S.own(x.thoughts,k)&&bucket(k)===key&&Array.isArray(r)&&x.thoughts[k].revisions===undefined,'历史记录归属异常');
        x.thoughts[k].revisions=r;
      }
    }
  }
  for (const n of Object.values(x.thoughts)) {
    requireOk(!('body' in n), '布局不应包含正文');
    n.body = '…';
  }
  S.inspect(x);
  const map = owners(x);
  requireOk(map.size === managed.length, '受管文件数不一致');
  for (const [f, { title, keys }] of map) {
    const err = '笔记结构已在外部改变，请保留原文件并核对标题、段落边界及顺序 · ' + f;
    requireOk(managed.includes(f) && typeof files[f] === 'string', err);
    const raw = files[f].replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'),
      head = '# ' + title + '\n';
    requireOk(raw.startsWith(head), err);
    let rest = raw.slice(head.length);
    for (const k of keys) {
      rest = rest.replace(/^\n+/, '');
      const a = start(k) + '\n',
        b = '\n' + end(k);
      requireOk(rest.startsWith(a), err);
      rest = rest.slice(a.length);
      const at = rest.indexOf(b);
      requireOk(at >= 0, err);
      const body = rest.slice(0, at);
      requireOk(body.trim() && !/^<!-- \/?noesis:/m.test(body), err);
      x.thoughts[k].body = recover(body);
      rest = rest.slice(at + b.length);
      requireOk(rest === '' || rest[0] === '\n', err);
    }
    requireOk(!rest.trim(), err);
  }
  return S.inspect(x);
}
module.exports = { encode, decode, index, plan };

