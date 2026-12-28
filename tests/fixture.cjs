'use strict';
// Synthetic test graph used solely by automated unit/regression tests.
const S = require('../src/space.cjs');
const d = { format: 4, pages: [], groups: [], thoughts: {}, edges: [] };
function makePage(id, title) {
  const p = { id, title, xy: {} };
  d.pages.push(p);
  return p;
}
function plant(p, id, title, c, entries) {
  const g = { id, page: p.id, title, ink: S.palette[c][1], wash: true, ids: [] };
  if (id) d.groups.push(g);
  for (const [k, x, y, body] of entries) {
    p.xy[k] = [x, y];
    d.thoughts[k] = { body, home: id, pin: false };
    g.ids.push(k);
  }
}
function relate(a, b, word = '', dir = 0, dash = false, why = '') {
  d.edges.push({ a, b, id: 'e' + d.edges.length, word, dir, dash, why, width: 2, tint: '' });
}
const p = makePage('home', '页面一');
plant(p, '', '', 0, [['focus', 0, -40, '中心节点\n用于测试缩放与聚焦的中心文本。']]);
d.thoughts.focus.pin = true;
plant(p, 'kant', '分组甲', 0, [
  ['ka', -473, -197, '节点甲一\n第一组中的第一条测试记录。'],
  ['kb', -272, -233, '节点甲二\n第一组中的第二条测试记录。'],
  ['kc', -319, -107, '节点甲三\n第一组中的第三条测试记录。'],
]);
plant(p, 'shell', '分组乙', 4, [
  ['sa', 261, -225, '节点乙一\n第二组中的第一条测试记录。'],
  ['sb', 470, -192, '节点乙二\n第二组中的第二条测试记录。'],
  ['sc', 344, -90, '节点乙三\n第二组中的第三条测试记录。'],
]);
plant(p, 'dhamma', '分组丙', 8, [
  ['ba', -452, 76, '节点丙一\n第三组中的第一条测试记录。'],
  ['bb', -226, 117, '节点丙二\n第三组中的第二条测试记录。'],
  ['bc', -393, 222, '节点丙三\n第三组中的第三条测试记录。'],
]);
plant(p, 'hegel', '分组丁', 2, [
  ['ha', 253, 85, '节点丁一\n第四组中的第一条测试记录。'],
  ['hb', 473, 119, '节点丁二\n第四组中的第二条测试记录。'],
  ['hc', 359, 243, '节点丁三\n第四组中的第三条测试记录。'],
]);
plant(p, 'marx', '分组戊', 6, [
  ['ma', -6, 144, '节点戊一\n第五组中的第一条测试记录。'],
  ['mb', -106, 266, '节点戊二\n第五组中的第二条测试记录。'],
  ['mc', 128, 247, '节点戊三\n第五组中的第三条测试记录。'],
]);
relate('ka', 'kb', '推进', 1);
relate('kb', 'kc', '校验', 1);
relate('kc', 'ka', '例证', 0, true);
relate('sa', 'sb', '展开', 1);
relate('sb', 'sc', '转向', 1);
relate('sc', 'sa', '回问', 0, true);
relate('ba', 'bb', '关系词甲', 1);
relate('bb', 'bc', '延伸', 1);
relate('ba', 'bc', '展开', 1);
relate('ha', 'hb', '对照', 0);
relate('ha', 'hc', '展开', 1);
relate('hb', 'hc', '条件', 0, true);
relate('ma', 'mb', '路径', 1);
relate('mb', 'mc', '延续', 1);
relate('ma', 'mc', '区分', 0, true);
relate('focus', 'kc', '线索甲', 0);
relate('focus', 'sa', '线索乙', 0);
relate('focus', 'ha', '线索丙', 0);
relate('focus', 'ma', '线索丁', 0);
relate('focus', 'ba', '线索戊', 0, true, '用于验证关联理由字段的读取与保存。');
relate('kb', 'sa', '对照甲', 0, true, '用于验证跨组对照连线的理由。');
relate('hc', 'mc', '对照乙', 0, true);
relate('bb', 'kc', '对照丙', 0, true, '测试搜索理由关键字。');

const r = makePage('sources', '页面二');
plant(r, 'readA', '分组己', 0, [
  ['rk', -359, -154, '节点己一\n第二页第一组第一条测试记录。'],
  ['rs', -85, -110, '节点己二\n第二页第一组第二条测试记录。'],
]);
plant(r, 'readB', '分组庚', 2, [
  ['rh', 204, -184, '节点庚一\n第二页第二组第一条测试记录。'],
  ['rm', 351, -29, '节点庚二\n第二页第二组第二条测试记录。'],
]);
plant(r, 'readC', '分组辛', 8, [
  ['rd', -297, 127, '节点辛一\n第二页第三组第一条测试记录。'],
  ['rf', -29, 192, '节点辛二\n第二页第三组第二条测试记录。'],
  ['rp', 210, 133, '节点辛三\n第二页第三组第三条测试记录。'],
]);
relate('rk', 'rs', '并列甲', 0, true);
relate('rh', 'rm', '并列乙', 0, true);
relate('rd', 'rf', '并列丙', 0);
relate('rf', 'rp', '延续', 1);
for (const [a, b] of [['kb', 'rk'], ['sb', 'rs'], ['ha', 'rh'], ['mb', 'rm'], ['bb', 'rd'], ['bc', 'rf']])
  relate(a, b, '跨页甲', 1);

const q = makePage('questions', '页面三');
plant(q, 'qone', '分组壬', 4, [
  ['q1', -371, -76, '节点壬一\n第三页第一组第一条测试记录。'],
  ['q2', -155, 106, '节点壬二\n第三页第一组第二条测试记录。'],
]);
plant(q, 'qtwo', '分组癸', 6, [
  ['q3', 130, -128, '节点癸一\n第三页第二组第一条测试记录。'],
  ['q4', 362, 15, '节点癸二\n第三页第二组第二条测试记录。'],
]);
plant(q, '', '', 0, [['q5', 34, 209, '第三页散记\n用于测试无分组节点。']]);
relate('q1', 'q2', '联系甲', 0, true);
relate('q3', 'q4', '联系乙', 0);
relate('q3', 'q5', '联系丙', 0, true);
for (const [a, b] of [['ka', 'q1'], ['sa', 'q2'], ['ma', 'q3'], ['hb', 'q4'], ['ba', 'q5']])
  relate(a, b, '跨页乙', 0, true);

module.exports = () => S.inspect(S.clone(d));
