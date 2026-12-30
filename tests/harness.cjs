'use strict';
const vm=require("node:vm"), make=require("../tools/build.cjs"), fixture=require("./fixture.cjs");
const script=new vm.Script(make({
 instrument:s=>s.replace("io.ready?.({",`io.ready?.({
    get:()=>({pid,cam,world,worldCam,chosen,route,level,previews:previews.size,visible:visible.size,atlasXY,active:pathActive,items,points,labels,frameItems,frameCurves,frameGroups,stable,ix,badges,flight,motion,ambientTime,atlasTime,scene,look,pg:pg(),reading,paused,scrollMode}),
    groupSettings,paintLook,previewFor,select:selected,follow,zoomTo,fit,render:animate,renderAtlas:animateAtlas,previous,go,overview,refresh,search,openPathReader,enterReading,change,layout,queuePreviews,edgeAt,continueNext,connect,history,editAt,finish,bridgeMenu,menuAction,
    editOne:k=>change(()=>{db.thoughts[k].body+='修改'}),
  `),
 boot:`
 const S=req('./space.cjs'),codec=req('./codec.cjs');
 const d=window.fixture();
 if(window.params){
   const [np,n]=window.params;d.pages=[];d.edges=[];d.groups=[];d.thoughts={};
   for(let i=0;i<np;i++){
     const p={id:'p'+i,title:'测试页面 '+i,xy:{}};d.pages.push(p);let prev='';
     for(let j=0;j<n;j++){
       const k='t'+i+'_'+j;
       d.thoughts[k]=S.leaf('一共十二个字用来测试布局');
       p.xy[k]=[j*256,0];
       if(prev)d.edges.push(S.link(prev,k,'推演',1));prev=k;
     }
   }
 }
 let written=S.clone(d);
 const plat=window.hostPlatform||'windows';
 req('./screen.cjs')({platform:()=>plat,frameAction:async act=>window.onFrameAction?window.onFrameAction(act):false,
 open:async()=>({platform:plat,db:d,baseline:written,prefs:window.initPrefs||null,status:'本地工作区'}),
 prefs:v=>{window.lastPrefs=v},
 save:v=>{window.lastPatch=codec.plan(v,written);written=v;},draft(){},page(){},ready(ui){window.ui=ui;}
 }).catch(e=>{console.error(e.stack);window.error=e});
 `}));
async function mount(params,width=1440,height=900,reduce=true,program=script,extra={}){
let created=0,ctx=0,req=0; const tasks=new Map(), handlers={},all={},idle=new Map();
const listen=(id,k,f)=>{const name=id+':'+k;(handlers[name]??=[]).push(f)};
const setup=id=>new E('div',id);
class E{
  constructor(tagName,id=''){
    created++;this.tagName=tagName;this.id=id;this.style={setProperty(k,v){this[k]=v}};this.dataset={};
    this.classList={add(){},remove(){},toggle(){}};this.textContent='';this.value='';this.innerHTML='';
  }
  set textContent(x){this.t=x;this.children=[]}get textContent(){return this.t+this.children.map(e=>e.textContent).join('')}
  set id(s){this.name=s;if(s)all[s]=this}get id(){return this.name}
  appendChild(b){b.remove();b.parent=this;this.children.push(b);return b}replaceChildren(){this.children=[]}
  setAttribute(name,val){this[name]=val} removeAttribute(name){delete this[name]}
  addEventListener(k,f){listen(this.id,k,f)}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(p=>p!==this)}
  getBoundingClientRect(){return {top:0,bottom:0,left:0,right:0,width:0,height:0}}
  getContext(){let g={canvas:this,createRadialGradient(){return{addColorStop(){}}},createLinearGradient(){return{addColorStop(){}}}};return new Proxy(g,{get(o,p){if(p in o)return o[p];return ()=>{ctx++}}})}
  get offsetWidth(){return Math.min(parseInt(this.style.maxWidth)||170,Math.max(18,[...this.textContent].length*(parseFloat(this.style.fontSize)||14)))} get offsetHeight(){return this.tagName==='button'?32:45}
  contains(x){return x===this||this.children.some(v=>v.contains(x))}
  focus(){} blur(){} select(){} matches(){return false} closest(k){return !k.startsWith(".")&&(this.dataset.page||this.dataset.k||this.dataset.g)?this:null}
  querySelector(t){return this.children.find(b=>b.tagName===t)||null}
}
for(const id of 'frame planes atmosphere pageLayer currents atlas atlasNodes atlasLinks atlasFx peek nodes wires bar hint float shade write rectangle water lines bottom toast top right zoom pageTools logo trail'.split(' '))setup(id)
const doc={getElementById:id=>all[id]||null,elementFromPoint:()=>all.planes,createElement:t=>new E(t),body:setup('body'),addEventListener:(t,f)=>listen('doc',t,f),hidden:false};
const env={params,fixture,document:doc,innerWidth:width,innerHeight:height,devicePixelRatio:1,console,performance,setTimeout(){},clearTimeout(){},navigator:{platform:'Win32'},addEventListener:(t,f)=>listen('win',t,f),matchMedia:()=>({matches:reduce,addEventListener(){}}),requestAnimationFrame(f){tasks.set(++req,f);return req},cancelAnimationFrame(id){tasks.delete(id)},requestIdleCallback(f){idle.set(++req,f);return req},cancelIdleCallback(id){idle.delete(id)}};
env.window=env;env.crypto={getRandomValues:a=>crypto.getRandomValues(a)};
Object.assign(env,extra);program.runInNewContext(env,{timeout:4000,contextCodeGeneration:{strings:false,wasm:false}});
await new Promise(r=>setImmediate(r));
function settle(){for(let i=0;i<5&&idle.size;i++){const q=[...idle.values()];idle.clear();q.forEach(fn=>fn({timeRemaining:()=>12}))}}
const event=(name,p={})=>{let prevent=false;for(const f of handlers[name]||[])f({preventDefault(){prevent=true},target:all.planes,clientX:720,clientY:450,...p});return prevent};
const tick=()=>{const copy=[...tasks.values()];tasks.clear();copy.forEach(f=>f(performance.now()+600))};return {tick,ui:env.ui,tests:env.tests,all,env,settle,event,get counts(){return {created,ctx,req,waiting:tasks.size}}};
}

module.exports=mount;

