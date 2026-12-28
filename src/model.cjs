'use strict';
// Immutable baselines allow undo/redo and asynchronous writers to share untouched records.
const S=require('./space.cjs');
const eq=(a,b)=>a===b || (!!a&&!!b&&typeof a==='object'&&typeof b==='object'&&
  Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>S.own(b,k)&&eq(a[k],b[k])));
// Revisions are append-only. Sharing frozen versions with the undo baseline
// avoids deep-copying and comparing every old paragraph on each pointer-up.
function share(n){
  if(!n.revisions||Object.isFrozen(n.revisions))return;
  for(const row of n.revisions)Object.freeze(row);
  Object.freeze(n.revisions);
}
function initial(d){
  const {thoughts,...rest}=d,out=S.clone(rest);out.thoughts={};
  for(const [k,n]of Object.entries(thoughts)){share(n);out.thoughts[k]={...n}}
  return out;
}
function snapshot(d,base){
  if(!base) return initial(d);
  let same=true;
  function list(key){
    const prev=base[key], old=new Map(prev.map(p=>[p.id,p]));
    const fresh=d[key].map(v=>eq(old.get(v.id),v)?old.get(v.id):S.clone(v));
    if(fresh.length===prev.length&&fresh.every((v,i)=>v===prev[i]))return prev;
    same=false;return fresh;
  }
  const thoughts={}; let clean=Object.keys(base.thoughts).length===Object.keys(d.thoughts).length;
  for(const k in d.thoughts){
    const v=d.thoughts[k],q=base.thoughts[k];
    if(eq(q,v))thoughts[k]=q;else{share(v);thoughts[k]={...v};clean=false}
  }
  const out={...d,pages:list('pages'),groups:list('groups'),edges:list('edges'),thoughts:clean?base.thoughts:thoughts};
  if(!eq(base.trash,d.trash)){
    same=false;if(d.trash)out.trash=S.clone(d.trash);
  }else if(base.trash)out.trash=base.trash;
  if(!eq(base.bookmarks,d.bookmarks)){
    same=false;if(d.bookmarks)out.bookmarks=S.clone(d.bookmarks);
  }else if(base.bookmarks)out.bookmarks=base.bookmarks;
  return same&&clean?base:out;
}
function index(d){
  const locations=new Map(), adjacent=new Map(), groups=new Map(), pages=new Map(), edges=new Map(), bridges=new Map();
  const pull=(m,k,v)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(v)};
  for(const p of d.pages){
    pages.set(p.id,p);
    for(const k in p.xy)pull(locations,k,p.id);
  }
  for(const g of d.groups)pull(groups,g.page,g);
  for(const e of d.edges){
    pull(adjacent,e.a,e);pull(adjacent,e.b,e);
    const a=locations.get(e.a)||[], b=locations.get(e.b)||[];
    const covered=new Set();
    for(const l of a)for(const r of b){
      if(l===r){pull(edges,l,e);continue}
      const key=l<r?l+':'+r:r+':'+l;
      if(covered.has(key))continue;covered.add(key);
      if(!bridges.has(key))bridges.set(key,{l,r,pairs:[]});
      bridges.get(key).pairs.push({l,r,e});
    }
  }
  return {locations,adjacent,groups,pages,edges,bridges:[...bridges.values()]};
}
function affected(a,b){
  const dirty=new Set(),ids=new Set();
  const changes=(name,fn)=>{
    if(a[name]===b[name])return;
    const old=new Map(a[name].map(x=>[x.id,x]));
    for(const v of b[name]){
      const q=old.get(v.id);old.delete(v.id);
      if(q!==v)fn(q,v);
    }
    for(const q of old.values())fn(q,null);
  };
  changes('pages',(q,v)=>{if(!v||!q||q.title!==v.title||!eq(q.xy,v.xy))dirty.add((q||v).id)});
  changes('groups',(q,v)=>{for(const g of [q,v])if(g)dirty.add(g.page)});
  changes('edges',(q,v)=>{for(const e of [q,v])if(e){ids.add(e.a);ids.add(e.b)}});
  if(a.thoughts!==b.thoughts)for(const k in b.thoughts)if(a.thoughts[k]?.pin!==b.thoughts[k].pin)ids.add(k);
  if(ids.size)for(const p of b.pages)for(const k of ids)if(S.own(p.xy,k)){dirty.add(p.id); break}
  return dirty;
}
// Layout for the page atlas is independent of window size and never changes existing positions.
function positions(pages){
  const m=new Map(), valid=v=>Array.isArray(v)&&v.length===2&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<1e8);
  for(const p of pages)if(valid(p.atlas))m.set(p.id,p.atlas.slice());
  const cols=Math.max(1,Math.ceil(Math.sqrt(pages.length*1.45)));
  let slot=0;
  for(const p of pages){
    if(m.has(p.id))continue;
    let xy;
    do{xy=[(slot%cols)*438,Math.floor(slot/cols)*315];slot++}
    while([...m.values()].some(pt=>Math.abs(pt[0]-xy[0])<390&&Math.abs(pt[1]-xy[1])<275));
    m.set(p.id,xy);
  }
  return m;
}
function band(z,prev=-1){
  const cuts=[.32,.68,1.52,2.42];
  let n=prev<0?0:prev;
  const gap=prev<0?0:.04;
  while(n<4&&z>=cuts[n]*(1+gap))n++;
  while(n>0&&z<cuts[n-1]*(1-gap))n--;
  return n;
}
class Blocks {
  constructor(size=100){this.size=size;this.cells=new Map()}
  each([x,y,w,h],fn){
    const s=this.size;
    for(let i=Math.floor(x/s);i<=Math.floor((x+w)/s);i++)
      for(let j=Math.floor(y/s);j<=Math.floor((y+h)/s);j++)if(fn(i+':'+j))return true;
    return false
  }
  put(rect){
    this.each(rect,k=>{if(!this.cells.has(k))this.cells.set(k,[]);this.cells.get(k).push(rect)});
  }
  hits(rect){
    const [x,y,w,h]=rect;
    return this.each(rect,k=>this.cells.get(k)?.some(([a,b,u,v])=>x<a+u&&x+w>a&&y<b+v&&y+h>b));
  }
}
function queryIndex(d){
  const rows=[],p=new Map(d.pages.map(x=>[x.id,x.title]));
  const add=(kind,key,page,title,body='')=>rows.push({kind,key,page,title,body,hay:(title+' '+body).toLowerCase()});
  for(const page of d.pages)add('page',page.id,page.id,page.title);
  for(const g of d.groups)add('group',g.id,g.page,g.title);
  const seen=new Set();
  for(const page of d.pages)for(const k in page.xy)if(!seen.has(k)){
    const n=d.thoughts[k];
    seen.add(k);add('note',k,page.id,(n.alias?n.alias+' · ':'')+n.body);
  }
  for(const e of d.edges)if(e.word||e.why)add('link',e.id,'',e.word||'联系',e.why);
  return {rows,p}
}
// Breadth-first traversal across all pages. A lens owns its geometry and cannot mutate a page.
function neighborhood(ix,root,depth){
  if(!ix.locations.has(root)||![1,2,3].includes(depth))throw Error('聚焦范围无效');
  const distances=new Map([[root,0]]),tiers=[[root]],xy={[root]:[0,0]},edges=new Set();
  for(let i=1;i<=depth;i++){
    const ring=[];
    for(const k of tiers[i-1])for(const e of ix.adjacent.get(k)||[]){
      const other=e.a===k?e.b:e.a;
      if(!distances.has(other)){distances.set(other,i);ring.push(other)}
    }
    tiers.push(ring);
    // Keep inner rings fixed as the depth changes. Split busy rings into bands.
  }
  let radius=1;
  for(const tier of tiers.slice(1)){
    let start=0;
    while(start<tier.length){
      const count=Math.min(tier.length-start,6*radius);
      for(let j=0;j<count;j++){
        const a=(j/count)*Math.PI*2+(radius-1)*.37;
        xy[tier[start+j]]=[Math.cos(a)*radius*320,Math.sin(a)*radius*173];
      }
      start+=count;radius++;
    }
  }
  for(const k of distances.keys())for(const e of ix.adjacent.get(k)||[])
    if(distances.has(e.a)&&distances.has(e.b))edges.add(e);
  return {root,depth,distances,edges:[...edges],page:{id:'@lens',xy,title:'临时聚焦'}};
}
module.exports={initial,snapshot,index,affected,positions,band,Blocks,queryIndex,eq,neighborhood};

