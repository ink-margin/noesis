'use strict';
// Local visual preferences. User font names are quoted and restricted to a single family.
const themes={
  white:{name:'淡彩云雾',note:'留白 · 清风',bg:'#fbfbf8',font:''},
  ink:{name:'宣纸洇墨',note:'纸纤维 · 湿墨',bg:'#f6f2e7',font:'"Source Han Serif SC","Noto Serif CJK SC","Songti SC","SimSun",serif'},
  space:{name:'深空星云',note:'星团 · 星轨',bg:'#060a12',font:'Inter,"Segoe UI","Microsoft YaHei UI","PingFang SC",sans-serif'}
};
const limit=(v,a,b,d)=>Number.isFinite(v)?Math.max(a,Math.min(b,Math.round(v))):d;
function fontName(name){
  return typeof name==='string'&&/^[\p{L}\p{N} _().+-]{1,60}$/u.test(name)?name.trim():'';
}
function normalize(p={}){
  p=p||{};
  const theme=typeof p.theme==='string'&&Object.hasOwn(themes,p.theme)?p.theme:'white';
  return {theme,font:fontName(p.font),size:limit(p.size,12,26,16),opacity:limit(p.opacity,45,100,100),
    glass:limit(p.glass,55,100,82),motion:limit(p.motion,0,160,100),
    bg:typeof p.bg==='string'&&/^#[\da-f]{6}$/i.test(p.bg)?p.bg:themes[theme].bg};
}
function dark(bg){
  const rgb=bg.slice(1).match(/../g).map(t=>parseInt(t,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
  return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722<.21;
}
function tint(c,f){
  return '#'+c.slice(1).match(/../g).map(t=>{const v=parseInt(t,16);return Math.round(f>0?v+(255-v)*f:v*(1+f)).toString(16).padStart(2,'0')}).join('');
}
function accent(c,style){
  if(dark(style.bg))return tint(c,.42);
  return style.theme==='ink'?tint(c,-.28):c;
}
const serifFaces=new Set([
  '宋体','新宋体','楷体','仿宋','隶书','华文宋体','华文楷体','华文仿宋','华文中宋',
  '思源宋体','source han serif sc','noto serif sc','songti sc','kaiti sc','stsong','stkaiti',
  '霞鹜文楷','lxgw wenkai','方正书宋',
  'times new roman','georgia','garamond','palatino linotype','palatino','cambria','baskerville',
  'book antiqua','didot','hoefler text','constantia'
]);
function apply(body,p){
  const t=themes[p.theme],night=dark(p.bg);
  body.dataset.theme=p.theme;body.dataset.tone=night?'night':'day';
  const v=(name,value)=>body.style.setProperty('--'+name,String(value));
  v('paper',p.bg);v('frost',p.glass/100);v('type-alpha',p.opacity/100);
  v('font-base',p.size+'px');v('font-detail',Math.round(p.size*.875)+'px');
  const fallback=t.font||(p.font&&serifFaces.has(p.font.toLowerCase())?themes.ink.font:'var(--ui)');
  const face=p.font?'"'+p.font+'",'+fallback:t.font;
  v('serif',face);v('motion',p.motion/100);
  v('reading-size',(p.size+3)+'px');v('editor-size',(p.size+2)+'px');
  v('family-title',face||'var(--ui)');
}
module.exports={themes,normalize,dark,accent,apply,fontName};
