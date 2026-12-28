'use strict';
// Two independent stereo perspectives per theme. A gesture brings the
// corresponding layer closer, without doubling or retuning a playing loop.
const cues={tap:'点选',write:'收笔',link:'关联',travel:'漫游'};
const movement={move:'移动群落',reshape:'拖动节点'};
const labels={
  white:{ambient:'林间风声',tap:'叶尖',write:'拂叶',link:'枝叶',travel:'林风',move:'松涛',reshape:'叶响'},
  ink:{ambient:'檐下细雨',tap:'雨滴',write:'落雨',link:'滴答',travel:'庭雨',move:'远雨',reshape:'檐滴'},
  space:{ambient:'浅滩潮水',tap:'水珠',write:'波纹',link:'涟漪',travel:'潮汐',move:'远潮',reshape:'细浪'}
};
const detailMix={white:.74,ink:.69,space:.63};
const stereo=id=>id.endsWith('-bed')||id.endsWith('-detail');
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const percent=(v,d)=>Number.isFinite(v)?clamp(Math.round(v),0,100):d;
function normalize(s){
  return {enabled:s?.enabled!==false,volume:percent(s?.volume,35),ambient:percent(s?.ambient,0)};
}
// Only split the affected groups once, after the drag threshold. Their
// translated and fixed bounding boxes give the exact new cloud dimensions
// without revisiting every thought for each pointer event.
function shapeProfile(groups,moving,xy){
  const shapes=[];
  function extend(b,[x,y]){
    b[0]=Math.min(b[0],x);b[1]=Math.max(b[1],x);
    b[2]=Math.min(b[2],y);b[3]=Math.max(b[3],y);
  }
  function area(a,b,x,y){
    const w=Math.max(a[1]+x,b[1])-Math.min(a[0]+x,b[0]);
    const h=Math.max(a[3]+y,b[3])-Math.min(a[2]+y,b[2]);
    return (.57*w+133)*(.58*h+95);
  }
  for(const g of groups){
    if(!g.wash)continue;
    const a=[Infinity,-Infinity,Infinity,-Infinity],b=a.slice();
    for(const k of g.ids)if(xy[k])extend(moving.has(k)?a:b,xy[k]);
    if(Number.isFinite(a[0]+b[0]))shapes.push({a,b,initial:area(a,b,0,0)});
  }
  return (dx,dy)=>{
    let delta=0;
    for(const {a,b,initial} of shapes){
      const ratio=Math.log2(area(a,b,dx,dy)/initial);
      if(Math.abs(ratio)>Math.abs(delta))delta=ratio;
    }
    return Math.tanh(1.65*delta);
  };
}
function soundField(group,speed,spread,pan){
  const energy=Math.sqrt(clamp(speed/1150,0,1));
  const open=clamp(spread,-1,1);
  return {
    gain:group ? .126+.265*energy+.044*Math.abs(open)
               : .095+.243*energy+.068*open+.030*Math.abs(open),
    cutoff:clamp((group?8000:7280)+1040*energy+2280*open,5000,10800),
    pan:clamp(pan,-1,1)*(group?.15:.24)
  };
}
function target(param,value,t,tau){
  param.cancelScheduledValues(t);
  param.setTargetAtTime(value,t,tau);
}
class Effects{
  constructor(bank,prefs,host=window){
    this.bank=bank;this.host=host;this.prefs=normalize(prefs);
    this.ctx=null;this.buffers=new Map();this.voice=null;
    this.wind=null;this.bed=null;this.detail=null;this.theme='white';
    this.listening=false;
    this.serial=0;this.last=-Infinity;this.lastCue='';this.timer=0;
    this.unlocked=false;
  }
  get audible(){return this.prefs.enabled&&this.prefs.volume>0}
  get volume(){return this.prefs.volume/100}
  get bedLevel(){return .60*(this.listening ? .70 : this.prefs.ambient/100)}
  level(v,motion=0){
    const base=this.bedLevel*(v.group?1:detailMix[v.theme]);
    return this.volume*(base+(1-base)*motion);
  }
  get allowed(){
    return this.audible&&!this.host.document.hidden&&this.host.navigator?.userActivation?.hasBeenActive!==false;
  }
  set(prefs){
    this.prefs=normalize(prefs);
    if(!this.audible||this.prefs.ambient)this.listening=false;
    if(!this.audible){this.silence();return}
    try{
      if(this.voice)target(this.voice.gain.gain,this.volume,this.ctx.currentTime,.024);
      if(this.wind?.demo)this.endDrag(.03);
      this.background();
    }catch{}
  }
  switchTheme(theme){
    if(theme===this.theme)return;
    this.theme=theme;this.silence(.115);this.background();
  }
  // Never open an audio device on load. Arming a pressed node allows a
  // pointer gesture to unlock Web Audio even before the first movement.
  activate(theme,arm=false){
    if(theme)this.theme=theme;
    this.unlocked=true;
    if(!this.allowed)return;
    if(this.bedLevel)this.background();
    else if(arm&&(!this.ctx||this.ctx.state==='suspended')){
      try{const c=this.context();if(c?.state==='suspended')c.resume().catch(()=>{});if(c)this.idle(12000)}catch{}
    }
  }
  context(){
    if(!this.allowed)return null;
    if(!this.ctx||this.ctx.state==='closed'){
      const Audio=this.host.AudioContext||this.host.webkitAudioContext;
      if(!Audio)return null;
      this.ctx=new Audio({latencyHint:'interactive'});
      this.buffers.clear();
    }
    this.host.clearTimeout(this.timer);return this.ctx;
  }
  buffer(id){
    if(this.buffers.has(id))return this.buffers.get(id);
    const b64=this.bank[id],channels=stereo(id)?2:1;
    // Native base64 decoding in recent WebView2, with a fallback for older engines.
    const bytes=Uint8Array.fromBase64?.(b64);
    const raw=bytes?new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength):this.host.atob(b64);
    const n=(bytes?raw.byteLength:raw.length)/(2*channels);
    const buffer=this.ctx.createBuffer(channels,n,24000);
    for(let c=0;c<channels;c++){
      const data=buffer.getChannelData(c);
      if(bytes){
        for(let j=0,i=c*2;j<n;j++,i+=2*channels)data[j]=raw.getInt16(i,true)/32768;
      }else{
        for(let j=0,i=c*2;j<n;j++,i+=2*channels){
          const word=raw.charCodeAt(i)|(raw.charCodeAt(i+1)<<8);
          data[j]=((word<<16)>>16)/32768;
        }
      }
    }
    this.buffers.set(id,buffer);
    return buffer;
  }
  idle(delay){
    const h=this.host;
    h.clearTimeout(this.timer);
    this.timer=h.setTimeout(()=>{
      const ctx=this.ctx;
      if(!this.voice&&!this.detail&&!this.bed&&ctx?.state==='running'){
        try{ctx.suspend().catch(()=>{})}catch{}
      }
    },delay);
  }
  release(slot,tau){
    const v=this[slot];
    if(!v)return;
    this[slot]=null;
    if(this.wind===v)this.wind=null;
    if(!v.source)return;
    try{
      const t=this.ctx.currentTime;
      target(v.gain.gain,0,t,tau);
      v.source.stop(t+tau*6.5);
    }catch{try{v.source.disconnect()}catch{}}
  }
  endDrag(tau=.135){
    const v=this.wind;
    if(!v)return;
    this.wind=null;v.demo=false;
    if(v.expires||!this.bedLevel||!this.allowed){this.release(v.slot,tau);return}
    if(v.source)this.settle(v,tau);
  }
  settle(v,tau){
    const t=this.ctx.currentTime;
    target(v.gain.gain,this.level(v),t,tau);
    target(v.filter.frequency,10800,t,.28);
    if(v.pan)target(v.pan.pan,0,t,.23);
  }
  listen(on){
    this.unlocked=true;
    this.listening=!!on&&this.allowed&&!this.prefs.ambient;
    if(this.wind?.demo)this.endDrag(.08);
    return this.background();
  }
  stopPreview(theme){
    ++this.serial;this.last=-Infinity;this.listening=false;
    this.release('voice',.049);this.endDrag(.08);
    if(theme===this.theme)this.background();
    else this.switchTheme(theme);
  }
  silence(tau=.009){
    ++this.serial;this.last=-Infinity;
    for(const slot of ['voice','detail','bed'])this.release(slot,tau);
    if(this.ctx)this.idle(Math.ceil(7000*tau)+20);
  }
  dispose(){
    this.silence();this.host.clearTimeout(this.timer);
    const c=this.ctx;this.ctx=null;this.buffers.clear();this.unlocked=false;
    if(c)try{c.close().catch(()=>{})}catch{}
  }
  connect(v,slot,buffer){
    const ctx=this.ctx,source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;gain.gain.value=0;source.loop=slot!=='voice';
    const nodes=[source];
    if(slot!=='voice'){
      v.filter=ctx.createBiquadFilter();v.filter.type='lowpass';v.filter.Q.value=-3;v.filter.frequency.value=10800;
      nodes.push(v.filter);
      if(ctx.createStereoPanner){v.pan=ctx.createStereoPanner();nodes.push(v.pan)}
    }
    nodes.push(gain);
    for(let i=1;i<nodes.length;i++)nodes[i-1].connect(nodes[i]);
    gain.connect(ctx.destination);
    Object.assign(v,{gain,source});
    source.onended=()=>{
      for(const node of nodes)node.disconnect();
      if(this[slot]===v)this[slot]=null;
      if(this.wind===v)this.wind=null;
      if(this.ctx===ctx&&!this.bed&&!this.voice&&!this.detail)this.idle(12000);
    };
  }
  async play(theme,cue,preview=false){
    if(!this.allowed)return false;
    this.unlocked=true;
    const host=this.host,id=theme+'-'+cue;
    if(!Object.hasOwn(this.bank,id)||!Object.hasOwn(cues,cue))return false;
    const start=host.performance.now(),elapsed=start-this.last;
    if(!preview&&(elapsed<105||(cue==='tap'&&elapsed<520)||
        (cue==='travel'&&this.lastCue===cue&&elapsed<320)))return false;
    const token=++this.serial;
    this.last=start;this.lastCue=cue;
    if(this.wind?.demo)this.endDrag(.054);
    try{
      const ctx=this.context();if(!ctx)return false;
      if(ctx.state!=='running')await ctx.resume();
      if(token!==this.serial||!this.allowed||this.ctx!==ctx)return null;
      if(ctx.state!=='running'||host.performance.now()-start>400){this.idle(30);return false}
      const buffer=this.buffer(id);
      this.release('voice',.052);
      const v={};this.connect(v,'voice',buffer);
      v.gain.gain.value=this.volume;
      v.source.start();this.voice=v;
      return true;
    }catch{
      if(token!==this.serial)return null;
      this.last=-Infinity;if(this.ctx)this.idle(1000);
      return false;
    }
  }
  background(){
    if(!this.unlocked||!this.allowed||!this.bedLevel){
      for(const slot of ['bed','detail']){
        if(this[slot]&&(this[slot]!==this.wind||!this.allowed))this.release(slot,.14);
      }
      return Promise.resolve(true);
    }
    return Promise.all(['bed','detail'].map(slot=>{
      const v=this[slot];
      if(!v||v.theme!==this.theme)return this.startLayer(slot,this.theme);
      if(v!==this.wind&&v.source)this.settle(v,.16);
      return v.ready;
    })).then(results=>results.includes(false)?false:results.includes(null)?null:true);
  }
  startLayer(slot,theme,field=null,demo=false){
    this.release(slot,.08);
    const v=this[slot]={theme,slot,group:slot==='bed',field,demo};
    if(field||demo)this.wind=v;
    return v.ready=this.loop(v);
  }
  async loop(v){
    const slot=v.slot;
    try{
      const ctx=this.context();
      if(!ctx)throw Error();
      if(ctx.state!=='running')await ctx.resume();
      if(this[slot]!==v||ctx!==this.ctx)return null;
      if(!this.allowed||ctx.state!=='running')throw Error();
      const buffer=this.buffer(v.theme+'-'+slot),t=ctx.currentTime;
      this.connect(v,slot,buffer);
      // Maintain the environmental time line even with the ambience slider
      // at zero. A new drag continues where the sound would now have been.
      const length=buffer.length/buffer.sampleRate;
      v.source.start(t,t%length);
      if(this.wind!==v)this.settle(v,.38);
      else if(v.demo)this.previewCurve(v,t);
      else this.follow(v);
      return true;
    }catch{
      if(this[slot]===v)this.release(slot,.01);
      if(this.ctx)this.idle(1500);
      return false;
    }
  }
  follow(v){
    const f=v.field,t=this.ctx.currentTime;
    target(v.filter.frequency,f.cutoff,t,.13);
    if(v.pan)target(v.pan.pan,f.pan,t,.14);
    target(v.gain.gain,this.level(v,f.gain),t,.073);
    // A resting pointer returns to the existing ambience, or to silence.
    v.gain.gain.setTargetAtTime(this.level(v),t+.14,.205);
    v.filter.frequency.setTargetAtTime(10800,t+.18,.31);
    if(v.pan)v.pan.pan.setTargetAtTime(0,t+.18,.26);
  }
  motion(theme,group,field,demo){
    const slot=group?'bed':'detail';
    this.endDrag(.085);this.release('voice',.06);++this.serial;
    const v=this[slot];
    if(!v||v.theme!==theme)return this.startLayer(slot,theme,field,demo);
    this.wind=v;v.field=field;v.demo=demo;
    if(v.source){
      if(demo)this.previewCurve(v,this.ctx.currentTime);
      else this.follow(v);
    }
    return v.ready;
  }
  drag(theme,group,speed,spread,pan){
    if(!this.allowed)return;
    const field=soundField(group,speed,spread,pan);
    const old=this.wind;
    try{
      if(!old||old.demo||old.theme!==theme||old.group!==group){
        void this.motion(theme,group,field,false);return;
      }
      old.field=field;
      if(old.source)this.follow(old);
    }catch{this.endDrag(.02)}
  }
  preview(theme,action){
    if(!this.allowed||!Object.hasOwn(movement,action))return Promise.resolve(false);
    this.unlocked=true;
    return this.motion(theme,action==='move',null,true);
  }
  previewCurve(v,t){
    for(const p of [v.filter.frequency,v.pan?.pan,v.gain.gain])p?.cancelScheduledValues(t);
    for(let j=0;j<=25;j++){
      const x=j/25,at=t+x*2.5;
      const f=soundField(v.group,130+700*Math.sin(x*Math.PI)**2,
        v.group?0:.92*Math.sin(x*2*Math.PI-.9),2*x-1);
      v.filter.frequency.setTargetAtTime(f.cutoff,at,.13);
      if(v.pan)v.pan.pan.setTargetAtTime(f.pan,at,.14);
      v.gain.gain.setTargetAtTime(this.level(v,f.gain),at,.094);
    }
    v.gain.gain.setTargetAtTime(this.level(v),t+2.53,.16);
    v.filter.frequency.setTargetAtTime(10800,t+2.53,.29);
    if(v.pan)v.pan.pan.setTargetAtTime(0,t+2.53,.25);
    if(!this.bedLevel){v.expires=true;v.source.stop(t+3.72)}
  }
}
module.exports={Effects,cues,movement,labels,normalize,shapeProfile,soundField,detailMix};
