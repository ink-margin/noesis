'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const mount=require('./harness.cjs'),pack=require('../tools/build.cjs'),preview=require('../tools/preview.cjs');
const {Effects,normalize,soundField,shapeProfile}=require('../src/sound.cjs'),codec=require('../src/codec.cjs'),sample=require('./fixture.cjs');
const bank=pack.audioBank(),wait=()=>new Promise(r=>setImmediate(r));
const click=b=>{assert.ok(b&&!b.disabled);b.onclick({stopPropagation(){}})};
const tree=el=>[el,...el.children.flatMap(tree)];
const button=(el,title)=>tree(el).find(b=>b.tagName==='button'&&b.title===title);
const byClass=(el,c)=>tree(el).filter(b=>b.className===c);
function sounds(h){
  click(button(h.all.right,'更多'));click(button(h.all.float,'设置'));click(button(h.all.shade,'音效'));
}
function device(){
  let now=500;
  const contexts=[],played=[],buffers=[],gains=[];
  const filters=[],pans=[];
  function param(value){
    return {value,changes:[],cancelScheduledValues(t){this.changes=this.changes.filter(r=>r.t<t)},
      setTargetAtTime(v,t,tau){this.value=v;this.changes.push({v,t,tau})}};
  }
  class AudioContext{
    constructor(){contexts.push(this);this.currentTime=0;this.state='running';this.destination={}}
    createBuffer(channels,size,rate){
      assert.ok(channels===1||channels===2);assert.equal(rate,24000);
      const data=Array.from({length:channels},()=>new Float32Array(size));buffers.push(data);
      return {numberOfChannels:channels,length:size,sampleRate:rate,getChannelData:c=>data[c]};
    }
    createGain(){
      const gain=param(1);
      gains.push(gain);return {gain,connect(){},disconnect(){}};
    }
    createBiquadFilter(){
      const frequency=param(350);filters.push(frequency);
      return {frequency,Q:param(1),connect(){},disconnect(){}};
    }
    createStereoPanner(){
      const pan=param(0);pans.push(pan);return {pan,connect(){},disconnect(){}};
    }
    createBufferSource(){
      return {playbackRate:param(1),connect(){},disconnect(){},
        start(t=0,offset=0){
          assert.ok(offset>=0&&offset<this.buffer.length/this.buffer.sampleRate);
          this.startAt=t;this.offset=offset;played.push(this);
        },
        stop(t=0){this.stopAt=t;this.stopped=true;if(t<1)this.onended()}};
    }
    async close(){this.state='closed'}
    async resume(){this.state='running'}
    async suspend(){this.state='suspended'}
  }
  const api={AudioContext,atob,performance:{now:()=>now}};
  return {contexts,api,played,buffers,gains,filters,pans,advance:(dt=260)=>{now+=dt;for(const c of contexts)c.currentTime+=dt/1000}};
}
function checkVoice(voice,id){
  const raw=Buffer.from(bank[id],'base64'),nc=/-(bed|detail)$/.test(id)?2:1;
  assert.equal(voice.buffer.numberOfChannels,nc);
  for(let c=0;c<nc;c++){
    const f=voice.buffer.getChannelData(c);assert.equal(f.length*2*nc,raw.length,id);
    for(let j=0;j<f.length;j++)assert.equal(f[j],raw.readInt16LE((j*nc+c)*2)/32768,id);
  }
}
test('12 nature cues and six independent stereo loops have bounded levels and match the packaged bytes',()=>{
  assert.equal(Object.keys(bank).length,18);assert.equal(new Set(Object.values(bank)).size,18);
  const built=pack();
  for(const [id,encoded] of Object.entries(bank)){
    const pcm=Buffer.from(encoded,'base64');
    const wav=fs.readFileSync(path.resolve(__dirname,'../src/sounds',id+'.wav'));
    assert.deepEqual(pcm,wav.subarray(44));assert.ok(built.includes(encoded));

    let peak=0,sum=0;
    for(let j=0;j<pcm.length;j+=2){const x=pcm.readInt16LE(j)/32768;peak=Math.max(peak,Math.abs(x));sum+=x*x}
    assert.ok(peak>.045&&peak<.48&&sum>.5,id);
    const rms=Math.sqrt(sum/(pcm.length/2));
    if(/-(bed|detail)$/.test(id)){
      assert.equal(wav.readUInt16LE(22),2);
      const seconds=pcm.length/96000;
      assert.ok(id.endsWith('-bed')?seconds>21&&seconds<28:seconds>15&&seconds<20,id);
      assert.ok(rms>.05&&rms<.08,id);
      for(let ch=0;ch<4;ch+=2){
        const seam=Math.abs(pcm.readInt16LE(ch)-pcm.readInt16LE(pcm.length-4+ch));
        let worst=0;
        for(let i=4+ch;i<pcm.length;i+=4)worst=Math.max(worst,Math.abs(pcm.readInt16LE(i)-pcm.readInt16LE(i-4)));
        assert.ok(seam<worst/2,'seam '+id);
      }
    }else{
      assert.equal(wav.readUInt16LE(22),1);
      assert.equal(pcm.readInt16LE(0),0);assert.equal(pcm.readInt16LE(pcm.length-2),0);
      assert.ok(pcm.length/48000>=.3&&pcm.length/48000<=1.9);
      assert.ok(rms>.009&&rms<.028);
      if(id.endsWith('-tap'))assert.ok(rms<.015&&pcm.length/48000<.5);
    }
  }
  assert.deepEqual(normalize(null),{enabled:true,volume:35,ambient:0});
  assert.deepEqual(normalize({enabled:false,volume:200,ambient:301}),{enabled:false,volume:100,ambient:100});
  assert.equal(normalize({volume:-5}).volume,0);assert.equal(normalize({volume:NaN}).volume,35);
});
test('the self-contained preview opens silently and plays all four actions in every theme without changing appearance',async()=>{
  const dev=device(),html=preview(),js=html.split('<script>')[1].split('</script>')[0];
  const h=await mount(null,1440,900,false,new vm.Script(js),dev.api),pane=h.all.shade;
  assert.equal(dev.contexts.length,0);assert.equal(h.all.body.dataset.theme,'white');
  const tabs=byClass(pane,'lookTab'),actions=byClass(pane,'soundSample');
  assert.equal(tabs.length,3);assert.equal(actions.length,4);
  for(const t of tabs){
    click(t);assert.equal(t['aria-pressed'],'true');
    assert.equal(h.all.body.dataset.theme,'white');
    for(const [j,b] of actions.entries()){
      click(b);await wait();
      checkVoice(dev.played.at(-1),t.dataset.look+'-'+['tap','write','link','travel'][j]);
      dev.advance();
    }
  }
  assert.equal(dev.contexts.length,1);assert.equal(dev.buffers.length,12);
  click(actions[0]);assert.equal(dev.buffers.length,12);
  assert.equal(dev.gains.at(-1).value,.35);
  const slider=h.all['sound-volume'];slider.value=14;slider.oninput();slider.onchange();
  assert.equal(dev.gains.at(-1).value,.14);
  const sw=byClass(pane,'soundSwitch')[0];click(sw);
  assert.ok(dev.played.at(-1).stopped&&actions.every(b=>b.disabled));
  click(sw);slider.value=0;slider.oninput();assert.ok(actions.every(b=>b.disabled));
  click(button(pane,'完成'));assert.equal(pane.children.length,0);
  h.event('win:keydown',{key:'Tab'});assert.equal(dev.played.length,13);
  h.event('win:pagehide');assert.equal(dev.contexts[0].state,'closed');
});
test('real gesture handlers sound once on selection, a changed text, a new connection and navigation',async()=>{
  const dev=device(),h=await mount(null,1440,900,false,undefined,dev.api),u=h.ui;
  const tap=k=>{
    const target=u.get().items.find(a=>a.k===k).v;
    h.event('planes:pointerdown',{button:0,pointerId:2,target});
    h.event('win:pointerup',{button:0,pointerId:2,target});
  };
  tap('ka');checkVoice(dev.played[0],'white-tap');
  dev.advance();u.editAt('ka');u.finish();u.editAt('ka');u.finish(true);
  u.editAt('',[30,80]);assert.equal(u.finish(false,true).ok,false);u.finish(true);
  assert.equal(dev.played.length,1);
  u.paintLook({theme:'ink'});u.editAt('ka');const text=h.all.write.querySelector('textarea');
  text.value+='。';text.oninput?.();assert.equal(dev.played.length,1);
  u.finish();checkVoice(dev.played[1],'ink-write');dev.advance();
  for(const action of ['取消','完成']){
    u.connect('ka','ma',{x:420,y:280});click(button(h.all.float,action));dev.advance();
  }
  assert.equal(dev.played.length,3);checkVoice(dev.played[2],'ink-link');
  u.paintLook({theme:'space'});u.zoomTo(1.3);for(let i=0;i<60;i++){dev.advance(16);u.render(dev.api.performance.now())}
  assert.equal(dev.played.length,3);
  u.overview();checkVoice(dev.played[3],'space-travel');dev.advance(440);u.overview();
  assert.equal(dev.played.length,5);checkVoice(dev.played[4],'space-travel');
  h.env.document.hidden=true;h.event('doc:visibilitychange');assert.ok(dev.played.at(-1).stopped);
  dev.advance();u.go('sources');assert.equal(dev.played.length,5);
});
test('a pending audio unlock cannot emit stale sounds after mute, and rapid taps are bounded',async()=>{
  const dev=device(),timers=new Map();
  const host={...dev.api,document:{hidden:false},setTimeout:(fn,ms)=>{timers.set(ms,fn);return ms},clearTimeout:id=>timers.delete(id)};
  const e=new Effects(bank,{},host);await e.play('ink','tap');dev.advance(25);
  assert.equal(await e.play('ink','tap'),false);dev.advance();
  assert.equal(await e.play('ink','tap'),false);dev.advance(240);
  await e.play('ink','tap');assert.equal(dev.contexts.length,1);assert.equal(dev.buffers.length,1);
  assert.equal(dev.played.length,2);assert.ok(dev.played[0].stopped);
  dev.played[1].onended();timers.get(12000)();assert.equal(e.ctx.state,'suspended');
  let unlock;e.ctx.resume=()=>new Promise(r=>{unlock=()=>{e.ctx.state='running';r()}});
  dev.advance();const pending=e.play('space','write');
  e.set({enabled:false,volume:20});unlock();await pending;
  assert.equal(dev.played.length,2);e.dispose();
});
test('settings survive a new desktop session without touching the workspace, writing direction or appearance',async()=>{
  const memory=new Map([['noesis:appearance:1','{"theme":"ink"}']]);
  const localStorage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
  const calls=[],disk={revision:'test',files:codec.encode(sample())};
  const invoke=async cmd=>{calls.push(cmd);if(cmd==='open_space')return {disk,first:false,path:'test',platform:'windows'};return false};
  const boot=async()=>mount(null,1200,800,false,new vm.Script(pack()),{localStorage,__TAURI__:{core:{invoke}}});
  const first=await boot();sounds(first);
  const range=first.all['sound-volume'];range.value='47';range.oninput();range.onchange();
  const ambient=first.all['sound-ambient'];ambient.value='27';ambient.oninput();ambient.onchange();
  click(byClass(first.all.shade,'soundSwitch')[0]);
  assert.deepEqual(JSON.parse(memory.get('noesis:sound:1')),{enabled:false,volume:47,ambient:27});
  const second=await boot();sounds(second);
  assert.equal(second.all['sound-volume'].value,'47');assert.equal(second.all['sound-volume'].disabled,true);
  assert.equal(second.all['sound-ambient'].value,'27');
  assert.equal(second.all.body.dataset.theme,'ink');assert.ok(!calls.includes('save_space'));
  assert.deepEqual([...memory.keys()].filter(k=>k.startsWith('noesis:prefs:')),[]);
});
test('unavailable audio hardware cannot block editing, including when playback throws',async()=>{
  const h=await mount(null,1200,800,false,undefined,{AudioContext:class {constructor(){throw Error('disabled')}}});
  h.ui.editAt('ka');h.all.write.querySelector('textarea').value='仍可正常写作';assert.ok(h.ui.finish().ok);
  assert.equal(h.ui.get().stable.thoughts.ka.body,'仍可正常写作');
  sounds(h);click(byClass(h.all.shade,'soundSample')[0]);await wait();
  assert.match(h.all.toast.textContent,/无法播放/);
});
test('only an applied visual theme changes the action bank, and a grouped selection has a single cue',async()=>{
  const dev=device(),h=await mount(null,1440,900,false,undefined,dev.api),u=h.ui;
  function choose(id,apply){
    click(button(h.all.right,'更多'));click(button(h.all.float,'设置'));click(button(h.all.shade,'外观'));
    click(byClass(h.all.shade,'lookTab').find(v=>v.dataset.look===id));
    click(button(h.all.shade,apply?'应用外观':'取消'));
  }
  choose('space',false);assert.equal(dev.played.length,0);assert.equal(h.all.body.dataset.theme,'white');
  choose('ink',true);assert.equal(h.all.body.dataset.theme,'ink');checkVoice(dev.played[0],'ink-write');
  dev.advance();sounds(h);
  click(byClass(h.all.shade,'lookTab').find(v=>v.dataset.look==='space'));
  click(byClass(h.all.shade,'soundSample')[0]);checkVoice(dev.played[1],'space-tap');
  assert.equal(h.all.body.dataset.theme,'ink');click(button(h.all.shade,'完成'));
  assert.equal(dev.played[1].stopped,true);
  u.select('ka');u.select('kb',true);
  const group=tree(h.all.bar).find(v=>v.tagName==='button'&&v.textContent.includes('组成'));
  click(group);tree(h.all.shade).find(v=>v.tagName==='input').value='两段笔记';
  click(button(h.all.shade,'确定'));checkVoice(dev.played[2],'ink-link');
  assert.equal(dev.played.length,3);
});
test('shape response tracks expanding, shrinking and translating the same visible group',()=>{
  const xy={a:[0,0],b:[200,120],c:[500,400]},g={wash:true,ids:['a','b']};
  const change=shapeProfile([g],new Set(['b']),xy);
  assert.equal(change(0,0),0);assert.ok(change(120,55)>.5);assert.ok(change(-140,-80)<-.5);
  assert.equal(shapeProfile([g],new Set(['a','b']),xy)(300,113),0);
  assert.equal(shapeProfile([{...g,wash:false}],new Set(['a']),xy)(300,113),0);
  const a=soundField(false,375,change(90,25),.5),b=soundField(false,375,change(-90,-25),-.5);
  assert.ok(a.cutoff>b.cutoff+1100&&a.gain>b.gain&&a.pan>0&&b.pan<0);
  for(const group of [true,false])for(const speed of [10,500,2100])for(const open of [-1,0,1]){
    const f=soundField(group,speed,open,2);
    assert.ok(f.cutoff>=5000&&f.cutoff<=10800&&f.gain<.46&&f.pan<=.24);
  }
  assert.ok(soundField(true,500,0,0).gain>soundField(false,500,0,0).gain);
  assert.ok(soundField(false,1000,0,0).gain>soundField(false,20,0,0).gain);
});
function dragEvents(h,dev,target){
  const event={button:0,pointerId:6,clientX:610,clientY:350,target};
  h.event('planes:pointerdown',event);
  return {
    move:(dx,dy=0)=>{dev.advance(20);h.event('win:pointermove',{...event,clientX:610+dx,clientY:350+dy})},
    end:(type='win:pointerup')=>h.event(type,event)
  };
}
test('a real node drag follows group deformation and speed with one loop, a soft release and no click',async()=>{
  const dev=device(),h=await mount(null,1440,900,false,undefined,dev.api);
  const u=h.ui;u.paintLook({theme:'ink'});
  const item=u.get().items.find(i=>i.k==='ka'),start=u.get().pg.xy.ka.slice();
  const gesture=dragEvents(h,dev,item.v);
  gesture.move(3);assert.equal(dev.played.length,0);
  gesture.move(-13);gesture.move(-125);const out=dev.filters[0].changes.at(-2).v;
  gesture.move(105);assert.ok(dev.filters[0].changes.at(-2).v<out);
  for(let i=0;i<140;i++)gesture.move(100+i,3);
  assert.equal(dev.played.length,1);checkVoice(dev.played[0],'ink-detail');
  assert.equal(dev.played[0].playbackRate.value,1);
  assert.ok(dev.played[0].loop);assert.equal(dev.buffers.length,1);
  const waitForIdle=dev.gains[0].changes.at(-1);
  assert.equal(waitForIdle.v,0);assert.ok(waitForIdle.t>dev.contexts[0].currentTime);
  gesture.end();assert.ok(dev.played[0].stopped);
  assert.ok(dev.played[0].stopAt>dev.contexts[0].currentTime+.5);
  assert.notEqual(u.get().pg.xy.ka[0],start[0]);assert.equal(dev.played.length,1);
  u.history();assert.equal(u.get().pg.xy.ka[0],start[0]);
});
test('group drags sound once, cancel and lost capture silence it, empty canvas pan stays quiet',async()=>{
  const dev=device(),h=await mount(null,1440,900,false,undefined,dev.api);const u=h.ui;
  const init=JSON.stringify(u.get().pg.xy);
  for(const key of ['win:pointercancel','planes:lostpointercapture','escape','blur']){
    const g=dragEvents(h,dev,u.get().labels.find(l=>l.g.id==='kant').v);
    g.move(-48);g.move(172);
    const voice=dev.played.at(-1);assert.ok(voice.loop&&!voice.stopped);
    assert.equal(voice.playbackRate.value,1);assert.ok(voice.offset>=0);
    if(key==='escape')h.event('win:keydown',{key:'Escape'});
    else if(key==='blur')h.event('win:blur');
    else g.end(key);
    assert.ok(voice.stopped);assert.equal(JSON.stringify(u.get().pg.xy),init);
  }
  checkVoice(dev.played[0],'white-bed');
  assert.equal(new Set(dev.played.map(s=>s.offset)).size,4);
  const pan=dragEvents(h,dev,h.all.planes);pan.move(167);pan.end();
  assert.equal(dev.played.length,4);assert.equal(dev.buffers.length,1);
});
test('ambient gestures use existing layers without restarting either, then return to the correct level',async()=>{
  const dev=device(),h=await mount(null,1440,900,false,undefined,dev.api);sounds(h);
  const slider=h.all['sound-ambient'],box=h.all.shade;
  assert.equal(slider.value,'0');assert.equal(dev.played.length,0);
  slider.value='52';slider.oninput();slider.onchange();checkVoice(dev.played[0],'white-bed');
  checkVoice(dev.played[1],'white-detail');
  const bed=dev.played[0];slider.value='25';slider.oninput();assert.equal(dev.played.length,2);
  const actions=byClass(box,'soundSample soundMotion');assert.equal(actions.length,2);
  for(const tab of byClass(box,'lookTab')){
    click(tab);
    const n=dev.played.length,base=dev.gains.slice(-2).map(g=>g.value);
    for(const [j,action] of actions.entries()){
      const v=dev.played[n-2+j];
      checkVoice(v,tab.dataset.look+(j?'-detail':'-bed'));
      click(action);await wait();
      assert.equal(dev.played.length,n);assert.ok(v.loop&&!v.stopped);
      assert.equal(v.playbackRate.value,1);
      assert.ok(dev.filters[n-2+j].changes.length>20);
      const changes=dev.gains[n-2+j].changes;
      assert.equal(changes.at(-1).v,base[j]);assert.ok(changes.some(c=>c.v>base[j]));
      dev.advance(4300);
    }
  }
  assert.ok(bed.stopped);click(button(box,'完成'));assert.equal(h.all.body.dataset.theme,'white');
  checkVoice(dev.played.at(-2),'white-bed');checkVoice(dev.played.at(-1),'white-detail');
  h.env.document.hidden=true;h.event('doc:visibilitychange');
  assert.ok(dev.played.every(v=>v.stopped));
  h.env.document.hidden=false;h.event('doc:visibilitychange');
  const last=dev.played.slice(-2);assert.ok(last.every(v=>v.loop&&!v.stopped));
  const n=dev.played.length,steady=dev.gains.slice(-2).map(g=>g.value);
  for(const [i,target] of [h.ui.get().labels[0].v,h.ui.get().items.find(v=>v.k==='ka').v].entries()){
    const gesture=dragEvents(h,dev,target);
    for(let j=1;j<62;j++)gesture.move(3*j);
    const g=dev.gains[n-2+i];assert.ok(g.changes.at(-2).v>steady[i]);
    assert.equal(g.changes.at(-1).v,steady[i]);
    gesture.end();assert.equal(g.value,steady[i]);assert.ok(!last[i].stopped);
    assert.equal(dev.played.length,n);
  }
  sounds(h);click(byClass(box,'soundSwitch')[0]);assert.ok(last.every(v=>v.stopped));assert.ok(h.all['sound-ambient'].disabled);
  click(button(box,'完成'));
  const gesture=dragEvents(h,dev,h.ui.get().labels[0].v);gesture.move(54);gesture.end();
  assert.equal(dev.played.length,n);
});
test('one-click nature audition is temporary and switches perspectives without changing the canvas',async()=>{
  const dev=device(),h=await mount(null,1440,900,false,undefined,dev.api);sounds(h);
  const panel=h.all.shade,listen=byClass(panel,'soundListen')[0],slider=h.all['sound-ambient'];
  const tabs=byClass(panel,'lookTab'),moves=byClass(panel,'soundSample soundMotion');
  assert.equal(dev.played.length,0);assert.ok(!listen.hidden);
  for(const [index,tab] of tabs.entries()){
    click(tab);
    if(!index)click(listen);
    await wait();
    assert.equal(listen['aria-pressed'],'true');
    assert.equal(slider.value,'0');assert.equal(h.all.body.dataset.theme,'white');
    assert.equal(dev.played.length,2*index+2);assert.ok(dev.played.slice(0,-2).every(v=>v.stopped));
    assert.ok(dev.played.slice(-2).every(v=>v.loop&&!v.stopped));
  }
  click(listen);await wait();assert.ok(dev.played.every(v=>v.stopped));
  for(const [j,m] of moves.entries()){
    click(m);await wait();const v=dev.played.at(-1);assert.ok(v.loop&&v.stopAt>v.startAt+3);
    checkVoice(v,j?'space-detail':'space-bed');
  }
  click(listen);await wait();
  assert.ok(dev.played.slice(-2).every(v=>v.loop&&!v.stopped));
  click(button(panel,'完成'));assert.ok(dev.played.every(v=>v.stopped));
  sounds(h);assert.equal(h.all['sound-ambient'].value,'0');assert.equal(h.all.body.dataset.theme,'white');
});
test('raise ambience during a motion audition, then mute before resume or hide',async()=>{
  const dev=device(),host={...dev.api,document:{hidden:false},setTimeout(){},clearTimeout(){}};
  const e=new Effects(bank,{},host);
  await e.preview('white','reshape');
  assert.ok(dev.played[0].stopped);
  e.set({ambient:50});assert.ok(dev.played.slice(-2).every(v=>!v.stopped));
  assert.equal(dev.played.length,3);
  e.silence();e.ctx.state='suspended';
  let unlock;const pending=new Promise(r=>{unlock=r});e.ctx.resume=()=>pending;
  const p=e.background();e.set({enabled:false});unlock();await p;
  assert.equal(dev.played.length,3);assert.ok(dev.played.every(v=>v.stopped));e.dispose();
});
