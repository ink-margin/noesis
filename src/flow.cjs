'use strict';
// Pure deterministic helpers for Noesis 0.8.0 continuous writing and path reading.
// No DOM, clock, disk, window access, or input mutation.

const LIMIT = 1e9;

function validCoord(v) {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < LIMIT;
}

// Only proposed new coordinates are computed here. Existing positions are never normalized.
const modes={auto:'智能延伸',wrap:'折行',right:'向右',down:'向下',radial:'环绕'};
function nextPosition(points,origin,opt={}){
  if(!Array.isArray(origin)||origin.length<2||!origin.every(validCoord))return null;
  const [x,y]=origin, [cx,cy]=opt.start||origin;
  const list=Array.isArray(points)?points:[], mode=modes[opt.mode]?opt.mode:'auto';
  const w=276,h=174,cols=Math.max(2,Math.min(6,opt.cols||4));
  const spaces=new Map(),id=(a,b)=>a+'_'+b;
  for(const [px,py] of list){const k=id(Math.floor(px/w),Math.floor(py/h));if(!spaces.has(k))spaces.set(k,[]);spaces.get(k).push([px,py])}
  function free(a,b){
    if(!validCoord(a)||!validCoord(b))return false;
    for(let i=Math.floor(a/w)-1;i<=Math.floor(a/w)+1;i++)
      for(let j=Math.floor(b/h)-1;j<=Math.floor(b/h)+1;j++)
        if(spaces.get(id(i,j))?.some(([px,py])=>Math.abs(px-a)<w-16&&Math.abs(py-b)<h-12))return false;
    return true
  }
  if(mode==='radial'){
    for(let r=1;r<Math.ceil(Math.sqrt(list.length+1))+4;r++)
      for(let j=0;j<6*r;j++){
        const ang=2*Math.PI*j/(6*r);
        const a=cx+Math.round(Math.cos(ang)*r*w*1.13), b=cy+Math.round(Math.sin(ang)*r*h*1.13);
        if(free(a,b))return [a,b];
      }
  }
  const row=Math.round((y-cy)/h), dir=Math.abs(row)%2?-1:1;
  if(mode==='auto'||mode==='wrap'){
    const col=Math.round((x-cx)/w);
    if(col+dir>=0&&col+dir<cols&&free(x+w*dir,y))return [x+w*dir,y];
    if(free(x,y+h))return [x,y+h];
    if(mode==='auto')for(const [a,b] of [[x-w*dir,y],[x,y-h],[x-w*dir,y+h],[x+w*dir,y+h]])if(free(a,b))return [a,b];
  }
  for(let i=1;i<=list.length+4;i++){
    const cases=mode==='down'?[[x,y+i*h],[x,y-i*h]]:mode==='right'?[[x+i*w,y],[x-i*w,y]]:[[x,y+i*h],[x,y-i*h],[x+i*w,y],[x-i*w,y]];
    for(const [a,b] of cases)if(free(a,b))return [a,b];
  }
  return null;
}

function groupFor(db, pid, k) {
  if (!db || !Array.isArray(db.groups) || !pid || !k) return '';
  let found = '';
  for (let i = 0; i < db.groups.length; i++) {
    const g = db.groups[i];
    if (g && g.page === pid && Array.isArray(g.ids) && g.ids.includes(k)) {
      if (found) return '';
      found = g.id;
    }
  }
  return found;
}

function advance(path, from, to) {
  const base =
    Array.isArray(path) && path.length > 0 && path[path.length - 1] === from
      ? path.slice()
      : from
        ? [from]
        : [];
  if (!to) return base;
  const idx = base.indexOf(to);
  if (idx !== -1) return base.slice(0, idx + 1);
  base.push(to);
  return base;
}

function describeStep(db, from, to) {
  if (!db || !Array.isArray(db.edges) || !from || !to || from === to) return null;
  for (let i = 0; i < db.edges.length; i++) {
    const e = db.edges[i];
    if (!e) continue;
    const forward = e.a === from && e.b === to,
      backward = e.a === to && e.b === from;
    if (!forward && !backward) continue;
    const arrow = e.dir === 0 ? '—' : e.dir === 2 ? '↔' : forward ? '→' : '←';
    return { id: e.id, arrow, word: e.word, why: e.why };
  }
  return null;
}

module.exports = {
  modes,
  nextPosition,
  groupFor,
  advance,
  describeStep,
};

