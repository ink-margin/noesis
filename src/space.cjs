'use strict';
// F1. Shared deterministic rules. No file or DOM access.
const palette = [
  ['竹青', '#518b76', '#e2f1ea'],
  ['青瓷', '#518d91', '#ddefef'],
  ['天水碧', '#568daa', '#e0eff6'],
  ['雾蓝', '#7087b1', '#e5eaf6'],
  ['藤紫', '#927bb5', '#ede7f6'],
  ['丁香', '#a67fa6', '#f1e6f1'],
  ['藕荷', '#b77e92', '#f5e5ea'],
  ['桃花', '#c68c78', '#f8e7e1'],
  ['杏黄', '#bf965a', '#f8eedc'],
  ['秋香', '#999b59', '#f0f0db'],
  ['柳绿', '#7d9e65', '#e8f1df'],
  ['松烟', '#78888b', '#e8ebeb'],
];
const distinct = a => [...new Set(a)],
  clone = d => JSON.parse(JSON.stringify(d));
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const cleanId = k =>
  typeof k === 'string' && /^[a-zA-Z][A-Za-z0-9_-]{0,63}$/.test(k) && !(k in Object.prototype);
const ink = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const displays = {auto:'随缩放', name:'短标题', text:'正文', detail:'展开摘要', dot:'只看圆点'};
const validTime = t=>Number.isSafeInteger(t)&&t>=0&&t<=8640000000000000;
const validAlias = v=>typeof v==='string'&&[...v].length<=64&&!/[\r\n]/.test(v);
const clamp = (x, l, h) => Math.max(l, Math.min(h, x));
const page = (d, k) => d.pages.find(p => p.id === k),
  group = (d, k) => d.groups.find(g => g.id === k);
const groups = (d, p) => d.groups.filter(g => g.page === p);
function check(v, text = '空间数据不完整') {
  if (!v) throw Error(text);
}
function bounds(points) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity;
  for (const p of points) {
    l = Math.min(l, p[0]);
    r = Math.max(r, p[0]);
    t = Math.min(t, p[1]);
    b = Math.max(b, p[1]);
  }
  if (!points.length) l = r = t = b = 0;
  return { l, r, t, b, w: r - l, h: b - t, x: (l + r) / 2, y: (t + b) / 2 };
}
const checkedHistory=new WeakSet();
function inspect(d) {
  check(
    d &&
      d.format === 4 &&
      Array.isArray(d.pages) &&
      d.pages.length &&
      Array.isArray(d.groups) &&
      Array.isArray(d.edges) &&
      d.thoughts &&
      typeof d.thoughts === 'object' &&
      !Array.isArray(d.thoughts)
  );
  const set = new Set(),
    seen = new Map(),
    where = new Map(),
    allowed = new Set();
  const add = k => {
    check(cleanId(k) && !set.has(k), '标识重复或无效');
    set.add(k);
  };
  const title = t => typeof t === 'string' && t.trim() && [...t].length <= 80 && !/[\r\n]/.test(t);
  for (const [k, n] of Object.entries(d.thoughts)) {
    add(k);
    check(
      n &&
        typeof n.body === 'string' &&
        n.body.trim() &&
        !n.body.includes('\r') &&
        typeof n.pin === 'boolean' &&
        typeof n.home === 'string',
      '文字或固定状态异常'
    );
    if(n.alias!==undefined)check(validAlias(n.alias),'思想别名无效');
    if(n.updated!==undefined)check(validTime(n.updated),'修改时间无效');
    if(n.revisions!==undefined&&!checkedHistory.has(n.revisions)){
      check(Array.isArray(n.revisions)&&n.revisions.every(r=>r&&validTime(r.at)&&
        typeof r.body==='string'&&r.body.trim()&&!r.body.includes('\r')&&validAlias(r.alias)),'历史版本无效');
      if(Object.isFrozen(n.revisions)&&n.revisions.every(Object.isFrozen))checkedHistory.add(n.revisions);
    }
    seen.set(k, []);
    where.set(k, new Set());
  }
  for (const p of d.pages) {
    add(p.id);
    check(title(p.title) && p.xy && typeof p.xy === 'object' && !Array.isArray(p.xy), '页面无效');
    if(p.atlas!==undefined)check(Array.isArray(p.atlas)&&p.atlas.length===2&&p.atlas.every(v=>Number.isFinite(v)&&Math.abs(v)<1e8),'全局页面坐标无效');
    allowed.add(p.id);
    if(p.views!==undefined)check(p.views&&typeof p.views==='object'&&!Array.isArray(p.views)&&
      Object.entries(p.views).every(([k,m])=>own(p.xy,k)&&typeof m==='string'&&own(displays,m)),'页面显示方式无效');
    for (const [id, v] of Object.entries(p.xy)) {
      check(
        where.has(id) &&
          Array.isArray(v) &&
          v.length === 2 &&
          v.every(q => Number.isFinite(q) && Math.abs(q) < 1e9),
        '坐标无效'
      );
      where.get(id).add(p.id);
    }
  }
  if(d.bookmarks!==undefined){
    check(Array.isArray(d.bookmarks),'书签列表无效');
    for(const m of d.bookmarks){
      check(m&&title(m.name)&&(m.page===null||allowed.has(m.page))&&
        [m.x,m.y,m.z].every(Number.isFinite)&&m.z>=.01&&m.z<=4,'书签位置无效');
      add(m.id);
    }
  }
  for (const g of d.groups) {
    add(g.id);
    check(
      title(g.title) &&
        allowed.has(g.page) &&
        ink(g.ink) &&
        typeof g.wash === 'boolean' &&
        Array.isArray(g.ids) &&
        g.ids.length &&
        distinct(g.ids).length === g.ids.length,
      '群落无效'
    );
    for (const k of g.ids) {
      check(where.get(k)?.has(g.page), '群落与页面不一致');
      seen.get(k).push(g.id);
    }
  }
  for (const [k, n] of Object.entries(d.thoughts)) {
    const inGroups = seen.get(k);
    check(
      inGroups.length
        ? inGroups.includes(n.home) && n.origin===undefined
        : !n.home && (n.origin===undefined ? where.get(k).size === 1 : where.get(k).has(n.origin)),
      '正文归属或摆放错误'
    );
  }
  for (const e of d.edges) {
    add(e.id);
    check(
      seen.has(e.a) &&
        seen.has(e.b) &&
        e.a !== e.b &&
        [0, 1, 2].includes(e.dir) &&
        typeof e.word === 'string' &&
        [...e.word].length <= 80 &&
        !/[\r\n]/.test(e.word) &&
        typeof e.dash === 'boolean' &&
        [1, 2, 3].includes(e.width) &&
        (e.tint === '' || ink(e.tint)) &&
        typeof e.why === 'string',
      '联系无效'
    );
  }
  return d;
}
function uid(k) {
  return (
    k + Array.from(crypto.getRandomValues(new Uint8Array(10)), x => x.toString(16).padStart(2, '0')).join('')
  );
}
function leaf(body) {
  return { body, home: '', pin: false };
}
function link(a, b, word = '', dir = 0, dash = false) {
  return { id: uid('e'), a, b, word, dir, dash, width: 2, tint: '', why: '' };
}
function empty(title = '未命名页面') {
  return { id: uid('p'), title, xy: {} };
}
function blank() {
  return { format: 4, pages: [empty('随想')], groups: [], thoughts: {}, edges: [] };
}
// Once the twelve presets are taken, spread new accents across the colour
// wheel. Only creation uses this function. Explicit choices and saved hues win.
function nextInk(used,near){
  const rgb=c=>c.slice(1).match(/../g).map(n=>parseInt(n,16));
  const distance=(a,b)=>2*(a[0]-b[0])**2+3*(a[1]-b[1])**2+2*(a[2]-b[2])**2;
  const neighbors=near.slice(0,6).map(t=>rgb(t.c));
  const all=Array.from(used,rgb);
  let best='',score=-1;
  for(let j=0;j<72;j++){
    const h=(j*137.507764+7)%360/60;
    const top=[185,161,202][j%3],bottom=[72,69,111][j%3];
    const v=[0,4,2].map(n=>{
      const k=(n+h)%6;
      return Math.round(bottom+(top-bottom)*Math.max(0,Math.min(1,Math.abs(k-3)-1)));
    });
    const hex='#'+v.map(n=>n.toString(16).padStart(2,'0')).join('');
    if(used.has(hex))continue;
    let min=Infinity,local=Infinity;
    for(const c of all)min=Math.min(min,distance(c,v));
    for(const c of neighbors)local=Math.min(local,distance(c,v));
    const value=min+.23*local;
    if(value>score){score=value;best=hex}
  }
  if(best)return best;
  // Exhaustion of the candidate set must not silently reuse an existing hex.
  // Walk a coprime stride over the 24-bit RGB cube, preferring midtones.
  for(let i=0;i<0x1000000;i++){
    const n=(i*0x9e3779+0x649393)&0xffffff;
    const max=Math.max(n>>16,(n>>8)&255,n&255);
    if(max<122||max>211)continue;
    const hex='#'+n.toString(16).padStart(6,'0');
    if(!used.has(hex))return hex;
  }
  return palette[0][1];
}
function inksFor(d, pid, ids) {
  const p = page(d, pid),
    r = bounds(ids.map(k => p.xy[k]));
  const taken = groups(d, pid)
    .map(g => {
      const b = bounds(g.ids.map(k => p.xy[k]));
      return { c: g.ink.toLowerCase(), dist: Math.hypot(r.x - b.x, r.y - b.y) };
    })
    .sort((a, b) => a.dist - b.dist);
  const order = [0, 4, 8, 2, 6, 10, 3, 7, 1, 5, 9, 11].map(i => palette[i][1]);
  const used=new Set(taken.map(t=>t.c));
  return order.find(c=>!used.has(c)) || nextInk(used,taken);
}
function makeGroup(d, pid, ids, title, color, obs = true) {
  const g = { id: uid('g'), page: pid, title, ink: color || inksFor(d, pid, ids), wash: obs, ids: [] };
  d.groups.push(g);
  attach(d, g, ids);
  return g;
}
function attach(d, g, ids) {
  for (const k of ids) {
    check(own(page(d, g.page).xy, k));
    if (!g.ids.includes(k)) g.ids.push(k);
    if (!d.thoughts[k].home) {d.thoughts[k].home = g.id;delete d.thoughts[k].origin}
  }
}
function detach(d, g, ids) {
  g.ids = g.ids.filter(k => !ids.includes(k));
  if (!g.ids.length) d.groups = d.groups.filter(z => z !== g);
  for (const k of ids) {
    const rest = d.groups.filter(z => z.ids.includes(k));
    if (d.thoughts[k].home === g.id) d.thoughts[k].home = rest[0]?.id || '';
    if(!rest.length)chooseOrigin(d,k,g.page);
  }
}
// An ungrouped thought must have exactly one Markdown owner, even when referenced elsewhere.
function chooseOrigin(d,k,preferred){
  const n=d.thoughts[k];
  if(n.home){delete n.origin;return}
  const ids=d.pages.filter(p=>own(p.xy,k)).map(p=>p.id);
  if(ids.length<=1)delete n.origin;
  else if(!ids.includes(n.origin)) n.origin=ids.includes(preferred)?preferred:ids[0];
}
function display(p,k,m){
  check(own(p.xy,k)&&own(displays,m),'没有这个想法或显示方式');
  if(m!=='auto')(p.views??={})[k]=m;
  else if(p.views){delete p.views[k];if(!Object.keys(p.views).length)delete p.views}
}
function dropPosition(p,k){
  if(!own(p.xy,k))return;
  display(p,k,'auto');delete p.xy[k];
}
function reference(d,k,from,dst,xy,mode='auto'){
  const p=page(d,dst);
  check(p&&own(page(d,from).xy,k)&&!own(p.xy,k),'目标页已引用或来源无效');
  check(Array.isArray(xy)&&xy.length===2&&xy.every(v=>Number.isFinite(v)&&Math.abs(v)<1e9)&&own(displays,mode),'引用位置无效');
  p.xy[k]=xy.slice();display(p,k,mode);chooseOrigin(d,k,from);
}
function unlink(d,pid,k){
  const p=page(d,pid);
  check(own(p.xy,k)&&d.pages.some(q=>q!==p&&own(q.xy,k)),'这是最后一处，不能移除引用');
  for(const g of groups(d,pid))if(g.ids.includes(k))detach(d,g,[k]);
  dropPosition(p,k);chooseOrigin(d,k);
}
function revise(n,body,alias=n.alias||'',now=Date.now()){
  check(typeof body==='string'&&body.trim()&&!body.includes('\r')&&validAlias(alias),'正文或别名无效');
  alias=alias.trim();
  if(n.body===body&&(n.alias||'')===alias)return false;
  const saved={at:n.updated||0,body:n.body,alias:n.alias||''};
  n.revisions=[saved,...(n.revisions||[])].slice(0,80);
  n.updated=now;n.body=body;
  if(alias)n.alias=alias;else delete n.alias;
  return true;
}
function shiftInto(to, from, ids) {
  const incoming = ids.filter(k => !own(to.xy, k));
  if (!incoming.length) {
    const k=ids[0];
    return k?[to.xy[k][0]-from.xy[k][0],to.xy[k][1]-from.xy[k][1]]:[0,0];
  }
  const old = Object.values(to.xy),
    l = bounds(old),
    r = bounds(incoming.map(k => from.xy[k]));
  const dx = old.length ? l.r + 310 - r.l : 0,
    dy = old.length ? l.y - r.y : 0;
  for (const k of incoming) {
    const [x, y] = from.xy[k];
    to.xy[k] = [x + dx, y + dy];
    if(from.views?.[k])display(to,k,from.views[k]);
  }
  return [dx,dy];
}
// An overlap shares one thought and has at most one position on each page.
function transfer(d, src, dst, gids, loose = []) {
  check(src !== dst && page(d, dst) && page(d, src), '不能移到原页');
  const s = page(d, src),
    t = page(d, dst),
    gs = gids.map(k => group(d, k));
  check(
    gs.every(g => g && g.page === src) && loose.every(k => own(s.xy, k) && !d.thoughts[k].home),
    '移动范围无效'
  );
  const ids = distinct([...gs.flatMap(g => g.ids), ...loose]);
  check(ids.length);
  shiftInto(t, s, ids);
  for (const g of gs) g.page = dst;
  const stay = new Set(groups(d, src).flatMap(g => g.ids));
  for (const k of ids) if (!stay.has(k)){dropPosition(s,k);chooseOrigin(d,k,dst)}
  return inspect(d);
}
function combine(d, dst, sources) {
  check(
    !!page(d, dst) &&
      sources.length > 0 &&
      sources.every(k => page(d, k) && k !== dst) &&
      distinct(sources).length === sources.length
  );
  for (const src of sources) {
    const s = page(d, src);
    const [dx,dy]=shiftInto(page(d, dst), s, Object.keys(s.xy));
    for(const mark of d.bookmarks||[])if(mark.page===src){mark.page=dst;mark.x+=dx;mark.y+=dy}
    for(const k in s.xy)if(d.thoughts[k].origin===src)d.thoughts[k].origin=dst;
    for (const g of groups(d, src)) g.page = dst;
    d.pages = d.pages.filter(p => p !== s);
  }
  return inspect(d);
}
function clip(t, n) {
  const a = Array.from(t);
  return a.length > n ? a.slice(0, n).join('') + '…' : t;
}
function single(t) {
  return t.replace(/\s+/g, ' ').trim();
}
function expansion(d, keys, depth = 1) {
  const roots = new Set(keys),
    near = new Map(),
    pairs = new Map();
  for (const k of keys) pairs.set(k, new Set());
  for (const e of d.edges)
    for (const [a, b] of [
      [e.a, e.b],
      [e.b, e.a],
    ])
      if (roots.has(a) && !roots.has(b)) pairs.get(a).add(b);
  for (const set of pairs.values()) for (const b of set) near.set(b, (near.get(b) || 0) + 1);
  return { near, common: new Set([...near].filter(([k, n]) => n === roots.size && n > 1).map(x => x[0])) };
}
function scope(d, opt) {
  const pages = opt.all ? d.pages : [page(d, opt.page)];
  const list = [],
    seen = new Set();
  for (const p of pages) {
    if (opt.ids) {
      const ids = distinct(opt.ids.filter(k => own(p.xy, k)));
      if (ids.length) list.push({ pageId: p.id, page: p.title, name: '所选思想', ids });
      continue;
    }
    for (const g of groups(d, p.id)) {
      if (opt.group && g.id !== opt.group) continue;
      list.push({ pageId: p.id, page: p.title, name: g.title, ids: g.ids.slice() });
    }
    const grouped=new Set(groups(d,p.id).flatMap(g=>g.ids));
    const free = Object.keys(p.xy).filter(k => !grouped.has(k));
    if (free.length && !opt.group) list.push({ pageId: p.id, page: p.title, name: '散记', ids: free });
  }
  for (const r of list) for (const k of r.ids) seen.add(k);
  return { list, seen };
}
function markdown(d, opt) {
  const { list, seen } = scope(d, opt);
  check(seen.size, '这里还没有文字');
  const out = [
    '# ' +
      (opt.all
        ? '全部页面'
        : opt.group
          ? group(d, opt.group).title
          : opt.ids
            ? '所选思想'
            : page(d, opt.page).title),
    '',
  ];
  const index = new Map([...seen].map((k, i) => [k, 'T' + String(i + 1).padStart(2, '0')])),
    printed = new Set();
  let last = '';
  for (const sec of list) {
    if (opt.all && last !== sec.pageId) {
      last = sec.pageId;
      out.push('## ' + sec.page, '');
    }
    if (!opt.group && !opt.ids) out.push((opt.all ? '### ' : '## ') + sec.name, '');
    for (const k of sec.ids) {
      const no = index.get(k);
      if (printed.has(k)) {
        out.push('同一思想　' + no, '');
        continue;
      }
      printed.add(k);
      out.push('**' + no + '**', '', d.thoughts[k].body, '');
    }
  }
  const lines = d.edges.filter(e => seen.has(e.a) && seen.has(e.b));
  if (lines.length) out.push('## 明确建立的联系', '');
  for (const e of lines) {
    const r = index.get(e.a) + ' ' + ['—', '→', '↔'][e.dir] + ' ' + index.get(e.b);
    out.push(
      '- ' +
        r +
        (e.word ? '　' + e.word : '') +
        (e.dash ? '（虚线）' : '') +
        (e.why ? '　' + single(e.why) : '')
    );
  }
  return out.join('\n').trimEnd() + '\n';
}
module.exports = {
  displays,display,dropPosition,reference,unlink,revise,
  palette,
  distinct,
  clone,
  cleanId,
  clamp,
  own,
  page,
  group,
  groups,
  bounds,
  inspect,
  uid,
  leaf,
  link,
  empty,
  blank,
  inksFor,
  makeGroup,
  attach,
  detach,
  transfer,
  combine,
  clip,
  single,
  expansion,
  scope,
  markdown,
};

