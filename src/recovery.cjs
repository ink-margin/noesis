'use strict';
const S=require('./space.cjs');
// A detached fragment carries original IDs, view modes, relationships and ordering.
// Live objects are never shared with mutable copies in a restored document.
function take(d,ids,now=Date.now()){
  const keys=new Set(ids), selected=k=>keys.has(k);
  if(!keys.size||ids.some(k=>!S.own(d.thoughts,k)))throw Error('没有可移除的想法');
  const clip=o=>Object.fromEntries(Object.entries(o).filter(([k])=>selected(k)));
  const pages=d.pages.filter(p=>ids.some(k=>S.own(p.xy,k))).map(p=>({
    ...p,xy:clip(p.xy),...(p.views?{views:clip(p.views)}:{})
  }));
  const groups=d.groups.filter(g=>g.ids.some(selected)).map(g=>({
    ...g,order:g.ids.slice(),ids:g.ids.filter(selected)
  }));
  const fragment=S.clone({format:4,pages,groups,thoughts:clip(d.thoughts),
    edges:d.edges.filter(e=>selected(e.a)&&selected(e.b))});
  const links=S.clone(d.edges.filter(e=>selected(e.a)!==selected(e.b)));
  S.inspect(fragment);
  d.trash=[{at:now,fragment,links},...(d.trash||[])].slice(0,50);
  for(const p of d.pages)for(const k of keys)S.dropPosition(p,k);
  for(const g of d.groups)g.ids=g.ids.filter(k=>!selected(k));
  d.groups=d.groups.filter(g=>g.ids.length);
  d.edges=d.edges.filter(e=>!selected(e.a)&&!selected(e.b));
  for(const k of keys)delete d.thoughts[k];
}
function validate(rows){
  if(!Array.isArray(rows)||!rows.length||rows.length>50)throw Error('回收站记录异常');
  for(const r of rows){
    if(!r||!Number.isSafeInteger(r.at)||r.at<0||!Array.isArray(r.links)||!r.fragment||
       !Object.keys(r.fragment.thoughts||{}).length||r.fragment.trash)throw Error('回收站记录异常');
    S.inspect(r.fragment);
    for(const g of r.fragment.groups)if(!Array.isArray(g.order)||!g.order.every(S.cleanId))throw Error('回收站分组异常');
    for(const e of r.links)if(!e||![e.id,e.a,e.b].every(S.cleanId)||S.own(r.fragment.thoughts,e.a)===S.own(r.fragment.thoughts,e.b))throw Error('回收站联系异常');
  }
  return rows;
}
function restore(d,index){
  const entry=d.trash?.[index];if(!entry)throw Error('删除记录已更新');
  const {fragment:f,links}=S.clone(entry);
  for(const k of Object.keys(f.thoughts))if(S.own(d.thoughts,k))throw Error('原想法已经存在，未覆盖');
  Object.assign(d.thoughts,f.thoughts);
  for(const p of f.pages){
    const q=S.page(d,p.id);
    if(!q){d.pages.push(p);continue}
    Object.assign(q.xy,p.xy);
    if(p.views)Object.assign(q.views??={},p.views);
  }
  for(const g of f.groups){
    const old=S.group(d,g.id),order=g.order;delete g.order;
    if(!old){d.groups.push(g);continue}
    if(old.page!==g.page){
      // A group was moved after deletion. Recreate the old group on its original page.
      const id=S.uid('g');
      for(const k of g.ids)if(d.thoughts[k].home===g.id)d.thoughts[k].home=id;
      g.id=id;d.groups.push(g);continue;
    }
    for(const k of g.ids){
      const anchor=order.slice(order.indexOf(k)+1).find(x=>old.ids.includes(x));
      old.ids.splice(anchor?old.ids.indexOf(anchor):old.ids.length,0,k);
    }
  }
  d.edges.push(...f.edges);
  const missing=[];
  for(const e of links){
    const k=S.own(d.thoughts,e.a)?e.b:e.a;
    if(S.own(d.thoughts,k))d.edges.push(e);
    else missing.push([k,e]);
  }
  d.trash.splice(index,1);
  // A second deletion may have removed the neighbour. Carry the link with it.
  for(const [k,e] of missing){
    const other=d.trash.find(r=>S.own(r.fragment.thoughts,k));
    if(other&&!other.links.some(x=>x.id===e.id))other.links.push(e);
  }
  if(!d.trash.length)delete d.trash;
  S.inspect(d);
  return f.pages[0].id;
}
module.exports={take,restore,validate};
