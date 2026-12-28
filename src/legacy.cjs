'use strict';
const S = require('./space.cjs');
function importCopy(db, src) {
  const d = S.clone(db),
    ids = new Map(),
    map = k => {
      if (!S.cleanId(k) || !ids.has(k)) throw Error('备份的标识或关系端点异常');
      return ids.get(k);
    };
  const make = (k, t) => {
    if (!S.cleanId(k) || ids.has(k)) throw Error('备份标识无效');
    ids.set(k, S.uid(t));
    return map(k);
  };
  if (src.format === 4) {
    const raw = S.inspect(S.clone(src));
    for (const p of raw.pages) make(p.id, 'p');
    for (const g of raw.groups) make(g.id, 'g');
    for (const k of Object.keys(raw.thoughts)) make(k, 't');
    const positions=require('./model.cjs').positions;
    const incoming=positions(raw.pages), placed=positions(d.pages);
    const off=Math.max(...[...placed.values()].map(v=>v[0]))+438-Math.min(...[...incoming.values()].map(v=>v[0]));
    for(const p of d.pages)p.atlas=placed.get(p.id);
    for (const p of raw.pages)
      d.pages.push({
        atlas:[incoming.get(p.id)[0]+off,incoming.get(p.id)[1]],
        id: map(p.id),
        title: p.title,
        ...(p.views?{views:Object.fromEntries(Object.entries(p.views).map(([k,v])=>[map(k),v]))}:{}),
        xy: Object.fromEntries(Object.entries(p.xy).map(([k, v]) => [map(k), v])),
      });
    for (const [k, n] of Object.entries(raw.thoughts))
      d.thoughts[map(k)] = { ...n, home: n.home ? map(n.home) : '',...(n.origin?{origin:map(n.origin)}:{}) };
    for(const b of raw.bookmarks||[])(d.bookmarks??=[]).push({...b,id:S.uid('b'),
      page:b.page?map(b.page):null,x:b.x+(b.page?0:off)});
    for (const g of raw.groups)
      d.groups.push({ ...g, id: map(g.id), page: map(g.page), ids: g.ids.map(map) });
    for (const e of raw.edges) d.edges.push({ ...e, id: S.uid('e'), a: map(e.a), b: map(e.b) });
    return {
      db: S.inspect(d),
      page: map(raw.pages[0].id),
      summary: '追加 ' + raw.pages.length + ' 页。现有笔记不变。',
    };
  }
  if (src.kind || ![2, 3].includes(src.format) || !src.notes || !Array.isArray(src.boards))
    throw Error('请选含正文的 Noesis 备份 JSON，布局文件没有完整正文。');
  if (!Object.keys(src.notes).length) throw Error('这份备份没有正文。');
  const p = S.empty('旧版漫游'),
    at = src.atlas || {};
  d.pages.push(p);
  let i = 0;
  for (const [k, n] of Object.entries(src.notes)) {
    if (n.issue || typeof n.text !== 'string') throw Error('有缺失的正文，请先在旧版修复再备份。');
    const id = make(k, 't'),
      pos = at.xy?.[k];
    const body = [n.title, n.text, n.source]
      .filter(x => typeof x === 'string' && x.trim())
      .join('\n\n')
      .replace(/\r\n?/g, '\n');
    if (!body.trim()) throw Error('旧版中含有空白笔记，请先补全。');
    d.thoughts[id] = { ...S.leaf(body), pin: !!n.star };
    p.xy[id] = pos ? [pos.x, pos.y] : [(i % 5) * 256, Math.floor(i / 5) * 158];
    i++;
  }
  for (const c of at.clouds || [])
    S.makeGroup(
      d,
      p.id,
      c.ids.map(map),
      c.name || '未命名笔记',
      ['#518b76', '#927bb5', '#bf965a', '#568daa', '#b77e92'][c.color]
    );
  for (const e of at.ties || [])
    d.edges.push({
      ...S.link(map(e.a), map(e.b), e.label, e.both ? 2 : e.arrow ? 1 : 0, e.kind === 'dash'),
      width: e.weight || 2,
      tint: e.color || '',
      why: e.reason || '',
    });
  return {
    db: S.inspect(d),
    page: p.id,
    summary:
      '将 ' +
      i +
      ' 条正文、全局位置、群落和全局联系追加到新页。旧版局部画布、画布边和路线不导入，原备份保持不变。',
  };
}
module.exports = importCopy;

