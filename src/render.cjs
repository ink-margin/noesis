'use strict';
const A=require('./appearance.cjs');
const files={
  ink:{paper:'art/xuan.webp',wash:'art/wash.webp',tide:'art/tide.webp',drop:'art/drop.webp'},
  space:{sky:'art/sky.webp',cloud:'art/cloud.webp',ember:'art/ember.webp',veil:'art/veil.webp',galaxies:'art/galaxies.webp',stellar:'art/stellar.webp',suns:'art/suns.webp'}
};
const clamp=x=>Math.min(1,Math.max(0,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
function indexOf(key){
  let n=2166136261;
  for(let j=0;j<key.length;j++)n=Math.imul(n^key.charCodeAt(j),16777619);
  return (n^(n>>>16))>>>0;
}
// Viewing scale is supplied by the same hysteretic band selector used for text.
// Keep the star's temperature and position independent of focus and frame rate.
function orbit(t,seed,r){
  const a=r*2.9,e=.126,M=t*.39+seed*.043;
  let E=M;
  for(let j=0;j<4;j++)E-=(E-e*Math.sin(E)-M)/(1-e*Math.cos(E));
  const x=a*(Math.cos(E)-e),y=a*Math.sqrt(1-e*e)*Math.sin(E);
  return {x,y:y*.51,z:y*Math.sqrt(1-.51*.51)};
}
// Degree is a property of the existing graph. Never spawn extra draggable
// objects or infer a missing relationship from screen-space proximity.
function stellarProfile(ix,k,last,now=Date.now()){
  const links=ix.adjacent.get(k)||[];
  const all=new Set(links.map(e=>e.a===k?e.b:e.a));
  const degree=all.size, hub=degree>=4;
  let pair='';
  if(degree===1){
    const other=all.values().next().value;
    if((ix.adjacent.get(other)||[]).every(e=>e.a===k||e.b===k))pair=other;
  }
  const age=last>0?Math.max(0,(now-last)/86400000):0;
  const gain=1-.29*smooth((age-60)/120);
  return {degree,hub,pair,gain,power:Math.min(1,Math.log2(1+degree)/3.6)};
}
function surface(w,h){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  return canvas.getContext('2d');
}
function place(c,im,x,y,w,h=w){
  if(im)c.drawImage(im,x-w/2,y-h/2,w,h);
}
function washColor(ink,night,pigment=.28){
  const rgb=ink.slice(1).match(/../g).map(n=>parseInt(n,16));
  const base=night?[231,223,205]:[22,28,30];
  return 'rgb('+base.map((v,j)=>Math.round((1-pigment)*v+pigment*rgb[j])).join(',')+')';
}
const cloudKeys=['cloud','ember','veil'];
const ribbonWidth=360,ribbonHeight=264;
// The detailed exposure and the quiet areas under labels stay on the cached
// page. Two smaller translucent dust masks slide past each other behind it.
// Only their transforms change at rest. No timer, animated opacity or readback.
class Currents{
  constructor(root){
    this.root=root;
    this.active=new Map();
    this.pending=new Map();
  }
  add(id,x,y,rx,ry,ink,alpha,level){
    this.pending.set(id,{id,x,y,rx,ry,ink,alpha,level});
  }
  // The ungrouped sky has two diffuse ridges. Project the dust onto the
  // same cropped image as the fixed stars, never over a group colour.
  sky(scene){
    if(!scene.night||!scene.skyView)return;
    const {x,y,w,h}=scene.skyView;
    this.add('/sky/cool',x+.83*w,y+.18*h,.19*w,.21*h,'#84bcf3',.45,2);
    this.add('/sky/warm',x+.19*w,y+.73*h,.18*w,.18*h,'#d17d77',.41,2);
  }
  layer(image,dust,ink){
    const w=ribbonWidth,h=ribbonHeight,c=surface(w,h);
    c.drawImage(image,0,0,w,h);
    if(dust){
      c.globalCompositeOperation='destination-out';
      c.globalAlpha=.73;c.drawImage(dust,w*.13,h*.11,w*.74,h*.78);
    }
    c.globalAlpha=1;c.globalCompositeOperation='source-in';
    c.fillStyle=ink;c.fillRect(0,0,w,h);
    this.root.appendChild(c.canvas);
    return c.canvas;
  }
  sync(scene){
    // Keep existing allocations when panning a crowded page. Limit the extra
    // backing stores to 16 pairs (about 12 MiB). Every group keeps its base.
    for(const [id,row] of this.active){
      if(this.pending.get(id)?.ink===row.ink)continue;
      for(const canvas of row.layers)canvas.remove();
      this.active.delete(id);
    }
    for(const [id,g] of this.pending){
      let row=this.active.get(id);
      if(!row){
        if(this.active.size>=16)continue;
        const seed=indexOf(id),k=(seed>>>3)%3,im=scene.images;
        const a=im[cloudKeys[(k+1)%3]],b=im[cloudKeys[(k+2)%3]];
        if(!a||!b)continue;
        const layers=[this.layer(a,b,g.ink),this.layer(b,a,g.ink)];
        row={layers,ink:g.ink,phase:(seed&65535)*Math.PI/32768,rate:.18+(seed>>>16)%57*.001};
        this.active.set(id,row);
      }
      row.group=g;
      const gain=g.alpha*[.94,1,.96,.72,.45][g.level]*(scene.night?1:.63);
      row.layers[0].style.opacity=String(.46*gain);
      row.layers[1].style.opacity=String(.35*gain);
    }
    this.pending.clear();
  }
  step(time,strength){
    for(const {group:g,layers,phase,rate} of this.active.values()){
      for(let i=0;i<2;i++){
        const sign=i?-1:1,p=phase+2.32*i,t=sign*rate*time*(1+.23*i);
        const u=strength*Math.sin(t+p),v=strength*Math.cos(t*.83+p);
        // Apply local rotation and shear before projection, like Scene.group.
        // Even a very wide cluster stays anchored to its members at every zoom.
        const theta=.96*Math.sin(phase)+sign*.54+.083*u;
        const cos=Math.cos(theta),sin=Math.sin(theta),shear=.085*v;
        const w=(i?2.08:2.67)/ribbonWidth,h=(i?1.75:2.26)/ribbonHeight;
        const x=g.x+g.rx*.17*Math.cos(p)+Math.min(34,g.rx*.13)*u;
        const y=g.y+g.ry*(.14+.16*Math.sin(p))+Math.min(22,g.ry*.13)*v;
        const a=g.rx*w*cos,b=g.ry*w*sin,c=g.rx*h*(cos*shear-sin),d=g.ry*h*(sin*shear+cos);
        const left=x-(ribbonWidth*a+ribbonHeight*c)/2,top=y-(ribbonWidth*b+ribbonHeight*d)/2;
        layers[i].style.transform='matrix('+[a,b,c,d,left,top].join(',')+')';
      }
    }
  }
}
class Scene{
  constructor(canvas,onLoad){
    this.canvas=canvas;this.update=onLoad;this.images={};this.loading={};this.tiles=new Map();this.families=new Map();this.dried=new Map();this.hues=new Map();
    this.cloudWidth=768;this.clouds=new Map();this.smallClouds=new Map();this.cores=new Map();
  }
  load(theme){
    if(!files[theme]||this.loading[theme]||typeof Image==='undefined')return;
    this.loading[theme]=true;
    const loaded={};
    Promise.all(Object.entries(files[theme]).map(([id,path])=>new Promise(done=>{
      const im=new Image();
      im.onload=()=>{loaded[id]=im;done()};im.onerror=()=>done();
      im.decoding='async';im.src=path;
    }))).then(()=>{
      Object.assign(this.images,loaded);
      if(this.theme===theme)this.update();
    });
  }
  backdrop(p,w,h,dpr){
    const v=this.canvas,im=this.images;
    this.theme=p.theme;this.night=A.dark(p.bg);this.lastView='';this.bg=p.bg;
    this.skyView=null;this.skySize=null;
    this.load(p.theme);
    if(!v)return;
    v.hidden=this.theme==='white';v.style.transform='';v.style.opacity='';v.style.filter='';
    if(v.hidden){v.width=v.height=1;return}
    const k=Math.min(1.75,dpr,Math.sqrt(5300000/(w*h)));
    v.width=Math.max(1,Math.round(w*k));v.height=Math.max(1,Math.round(h*k));
    const c=v.getContext('2d');c.setTransform(k,0,0,k,0,0);
    if(this.theme==='ink'&&im.paper){
      // Texture is locked to the writing surface. A change of scale never makes paper grain shimmer.
      c.globalAlpha=this.night?.12:.81;
      // Mirrored seams, a fixed grain scale, and fine warm laid lines. All
      // computed once on resize, never resampled while text is floating.
      const size=1120;
      for(let i=0;i<w;i+=size)for(let j=0;j<h;j+=size){
        const flip=(i/size)%2,turn=(j/size)%2;
        c.save();c.translate(i+flip*size,j+turn*size);
        c.scale(flip?-1:1,turn?-1:1);c.drawImage(im.paper,0,0,size,size);c.restore();
      }
      c.globalAlpha=this.night?.045:.074;
      c.strokeStyle=this.night?'#e9dcb6':'#917246';c.lineWidth=.51;
      c.beginPath();
      for(let y=6;y<=h;y+=4.75){
        c.moveTo(0,y);c.quadraticCurveTo(w*.54,y+Math.sin(y*.51)*1.2,w,y+.35*Math.cos(y));
      }
      c.stroke();
      const fall=c.createRadialGradient(w*.46,h*.43,h*.14,w*.46,h*.43,Math.hypot(w,h)*.62);
      fall.addColorStop(0,'#987b4200');fall.addColorStop(1,this.night?'#00000032':'#86602e22');
      c.globalAlpha=1;c.fillStyle=fall;c.fillRect(0,0,w,h);
    }else if(this.theme==='space'&&im.sky){
      const s=Math.max(w/im.sky.width,h/im.sky.height);
      this.skySize={w,h,iw:im.sky.width*s,ih:im.sky.height*s};
      place(c,im.sky,w/2,h/2,im.sky.width*s,im.sky.height*s);
    }
  }
  view(cam,atlas,animate,grouped=false){
    if(this.theme!=='space'||!this.canvas)return;
    const id=[atlas,cam.x,cam.y,cam.z,animate,grouped].join('/');
    if(this.lastView===id)return;
    this.lastView=id;
    const z=atlas?cam.z*.14:cam.z,s=smooth((Math.log2(Math.max(.1,z))+3.3)/5.6);
    const x=animate?-1.6*Math.tanh(cam.x/1850):0,y=animate?-1.6*Math.tanh(cam.y/1570):0;
    const style=this.canvas.style;
    const scale=1.045+s*.134;
    style.transform='translate3d('+x+'%,'+y+'%,0) scale('+scale+')';
    this.skyView=null;
    if(!atlas&&!grouped&&this.skySize){
      const {w,h,iw,ih}=this.skySize;
      this.skyView={x:(w-iw*scale)/2+w*x/100,y:(h-ih*scale)/2+h*y/100,w:iw*scale,h:ih*scale};
    }
    const depth=atlas?.235:((this.bg===A.themes.space.bg||this.bg==='#0b0e1b')?1:.79)-s*.23;
    // Keep the original sky on empty pages and in the atlas. With active
    // groups, the sky recedes so a blue or orange background cannot override them.
    style.filter=grouped?'saturate(0.16)':'';
    style.opacity=this.night?String(depth*(grouped?.44:1)):'.18';
  }
  hue(ink){
    const id=ink+this.night;
    if(!this.hues.has(id)){
      if(this.hues.size>=128)this.hues.clear();
      this.hues.set(id,washColor(ink,this.night));
    }
    return this.hues.get(id);
  }
  tint(key,color){
    const source=this.images[key],id=key+color;
    if(!source)return null;
    if(this.tiles.has(id))return this.tiles.get(id);
    const c=surface(source.width,source.height);
    c.drawImage(source,0,0);c.globalCompositeOperation='source-in';c.fillStyle=color;
    c.fillRect(0,0,source.width,source.height);
    if(this.tiles.size>=24)this.tiles.delete(this.tiles.keys().next().value);
    this.tiles.set(id,c.canvas);return c.canvas;
  }
  catalog(pages){
    // Track presentation by persistent page ID. Panning, zoom, title and note count cannot re-roll the sky.
    const next=new Map();
    for(let start=0;start<pages.length;start+=6){
      const block=pages.slice(start,start+6);
      const used=new Set();
      for(const p of block){
        const kept=this.families.get(p.id);
        if(kept!=null){used.add(kept);next.set(p.id,kept)}
      }
      for(const p of block)if(!next.has(p.id)){
        const seed=indexOf(p.id);let family=seed%6;
        while(used.has(family))family=(family+1)%6;
        next.set(p.id,family);used.add(family);
      }
    }
    this.families=next;
  }
  family(id){return this.families.get(id)??indexOf(id)%6}
  thumbnail(node,id){
    const slot=this.family(id);
    node.style.backgroundPosition=(slot%3*50)+'% '+(slot>2?100:0)+'%';
    node.style.transform='translateY(var(--cluster-shift,0px)) rotate('+this.tilt(id,slot)+'rad) scale(var(--cluster-scale,1))';
  }
  tilt(id,slot){return ((indexOf(id)>>>9)%101-50)*[.012,.004,.007,.007,.007,.009][slot]}
  galaxy(c,x,y,w,h,key){
    const atlas=this.images.galaxies;
    if(this.theme!=='space'||!atlas||!this.night)return;
    const slot=this.family(key),seed=indexOf(key);
    const tw=atlas.width/3,th=atlas.height/2;
    // Keep some dark space between previews. Only change the projected image,
    // never the position, scale or hit area of the page.
    const width=w*[.54,.82,.87,.75,.72,.87][slot]*(.94+((seed>>>13)%12)/100);
    const height=h*[.83,.78,.81,.79,.86,.79][slot]*(.94+((seed>>>5)%11)/100);
    c.save();c.translate(x,y);c.rotate(this.tilt(key,slot));c.scale(seed&1?1:-1,1);
    c.globalAlpha=.84+((seed>>>3)%13)*.01;
    c.drawImage(atlas,(slot%3)*tw,slot>2?th:0,tw,th,-width/2,-height/2,width,height);
    c.restore();
  }
  // The heat of a star and the ink of a group are separate. Keep a full
  // working set across zoom frames, reducing tile size only on dense pages.
  prepareClouds(count){
    const width=[768,576,384,256,160,96].find(w=>w*w*Math.max(count,1)<=18*768*768)||64;
    if(width!==this.cloudWidth){this.cloudWidth=width;this.clouds.clear()}
  }
  // The input WebPs were originally coloured photographs. Use their density
  // and a narrower highlight mask. No RGB channel from the original survives.
  nebula(key,ink,mini){
    const image=this.images[key];
    if(!image)return null;
    const cache=mini?this.smallClouds:this.clouds;
    const id=key+ink.toLowerCase()+this.night;
    const cached=cache.get(id);
    if(cached){cache.delete(id);cache.set(id,cached);return cached}
    const width=mini?208:this.cloudWidth,height=Math.round(width*image.height/image.width);
    const layer=surface(width,height),mask=key;
    if(!this.cores.has(mask)){
      const w=768,h=Math.round(w*image.height/image.width);
      const core=surface(w,h);
      core.drawImage(image,0,0,w,h);
      core.globalCompositeOperation='destination-in';
      for(let i=0;i<3;i++)core.drawImage(image,0,0,w,h);
      core.globalCompositeOperation='source-in';
      core.fillStyle='#fff';core.fillRect(0,0,w,h);
      // Preserve structure in the saturated white parts of the density map.
      // A second motif carves out thin dust lanes, never contributing its hue.
      const dust=this.images[{cloud:'veil',veil:'ember',ember:'cloud'}[key]];
      if(dust){
        core.globalCompositeOperation='destination-out';
        core.globalAlpha=.76;core.drawImage(dust,w*.06,h*.09,w*.79,h*.83);
        core.globalAlpha=.52;core.drawImage(dust,w*.22,h*.21,w*.48,h*.47);
      }
      this.cores.set(mask,core.canvas);
    }
    layer.drawImage(image,0,0,width,height);
    // Build up transparent filaments without clipping the dense cores.
    layer.globalAlpha=.31;layer.drawImage(image,0,0,width,height);layer.globalAlpha=1;
    // Second, smaller dust structure in the density mask. The only colour
    // source remains the exact group swatch, also on the page atlas.
    const wisps=this.images[{cloud:'ember',ember:'veil',veil:'cloud'}[key]];
    if(wisps){
      layer.save();layer.globalCompositeOperation='destination-out';
      layer.globalAlpha=.28;layer.translate(width*.53,height*.51);
      layer.rotate(-.56);layer.drawImage(wisps,-width*.35,-height*.23,width*.78,height*.49);
      layer.restore();
    }
    layer.globalCompositeOperation='source-in';
    layer.fillStyle=ink;
    layer.fillRect(0,0,width,height);
    if(this.night){
      layer.globalCompositeOperation='source-atop';
      layer.globalAlpha=.29;
      layer.drawImage(this.cores.get(mask),0,0,width,height);
    }
    if(cache.size>=(mini?32:Math.floor(18*768*768/(width*width))))cache.delete(cache.keys().next().value);
    cache.set(id,layer.canvas);
    return layer.canvas;
  }
  group(c,x,y,rx,ry,ink,idx,alpha,level,mini,groupId){
    const phase=groupId?indexOf(groupId)*.0007:idx*1.745;
    c.save();c.translate(x,y);c.scale(rx,ry);
    if(this.theme==='ink'){
      const hue=washColor(ink,this.night,.64);
      const odd=groupId?(indexOf(groupId)&1):idx%2;
      c.rotate(.18*Math.sin(phase+.6));c.scale(odd?-1:1,1);
      c.globalAlpha=clamp(alpha*(mini?.63:[.345,.327,.305,.25,.17][level]));
      place(c,this.tint(odd?'tide':'wash',hue),0,0,2.89,2.88);
      c.rotate(-.41);
      c.globalAlpha=alpha*(mini?.35:.18);
      place(c,this.tint(odd?'wash':'tide',hue),.22*Math.sin(phase),-.13,2.65,2.07);
    }else if(this.theme==='space'){
      // A group's persistent ID controls only the shape. Geometry therefore
      // survives renaming, sorting, recolouring, zooming and atlas projection.
      const seed=indexOf(groupId||String(idx)),angle=(seed&65535)*Math.PI/32768;
      const key=cloudKeys[(seed>>>3)%3];
      const cloud=this.nebula(key,ink,mini);
      const gain=key==='cloud'?.92:1.19;
      const exposure=mini?.58:[1,.99,.92,.68,.46][level];
      c.rotate(.96*Math.sin(angle));c.scale(seed&16?-1:1,seed&32?-1:1);
      c.globalCompositeOperation=this.night?'screen':'source-over';
      c.globalAlpha=clamp(alpha*exposure*gain*(this.night?1:.74));
      place(c,cloud,.09+.14*Math.cos(angle),.18+.1*Math.sin(angle),
        2.96+Math.sin(angle)*.34,2.68+Math.cos(angle)*.16);
    }
    c.restore();
  }
  quiet(c,x,y,w,h){
    // Soft local exposure compensation on the cached layer, aligned to the
    // stationary label bounds. It never pulses or follows a moving glyph.
    if(!this.shade){
      const s=surface(160,160),g=s.createRadialGradient(80,80,0,80,80,80);
      for(const [u,v] of [[0,.46],[.45,.35],[.72,.14],[1,0]])g.addColorStop(u,'rgba(2,6,12,'+v+')');
      s.fillStyle=g;s.fillRect(0,0,160,160);this.shade=s.canvas;
    }
    place(c,this.shade,x,y,Math.max(104,w*1.55+24),Math.max(64,h*1.72+16));
  }
  // Three effects share the same seed and rotation: a pooled core, an asymmetric fringe and a single drying front.
  inkPoint(c,x,y,seed,ink,priority,level,amount,elapsed){
    const width=(priority?14:9.2)*[.73,.87,1,1.2,1.48][level];
    const color=this.hue(ink);
    if(!this.images.drop)return;
    c.save();c.translate(x,y);c.rotate((seed%62)*.101);
    if(elapsed>=2.86){
      const id=color+priority;
      if(!this.dried.has(id)){
        const ctx=surface(224,224);
        ctx.translate(112,112);this.deposit(ctx,color,20,priority,1,1);
        if(this.dried.size>=28)this.dried.delete(this.dried.keys().next().value);
        this.dried.set(id,ctx.canvas);
      }
      c.globalAlpha=amount;place(c,this.dried.get(id),0,0,width*11.2);
    }else{
      this.deposit(c,color,width,priority,amount,smooth((1-Math.exp(-Math.max(0,elapsed)*1.23))/.97033));
    }
    c.restore();
  }
  deposit(c,color,width,priority,amount,wet){
    const drop=this.tint('drop',color);
    // Let the dilute perimeter advance ahead of a darker, uneven reservoir.
    // Its endpoint is identical to the cached dry stamp.
    c.save();c.rotate(.53);
    c.globalAlpha=amount*(.196-.064*wet);
    place(c,drop,width*(.12+.25*wet),-width*.2,width*(3.35+5.9*wet),width*(2.1+4.65*wet));
    c.restore();
    c.globalAlpha=amount*(.236-.064*wet);
    place(c,drop,0,0,width*(2.9+4.85*wet),width*(2.5+4.4*wet));
    c.globalAlpha=amount*(.438-.137*wet);
    place(c,drop,0,0,width*(2.6+1.66*wet),width*(2+1.52*wet));
    if(priority){
      c.globalAlpha=amount*.25;
      place(c,this.tint('wash',color),width*.46,0,width*(3+6.5*wet),width*(2+4.58*wet));
      c.globalAlpha=amount*.33;
      place(c,drop,width*(.48+1.26*wet),width*.7,width*.55,width*.61);
      place(c,drop,width*(.6+1.49*wet),width*1.1,width*.3,width*.34);
    }
    c.globalAlpha=amount*.31;
    place(c,drop,-width*.14,width*.08,width*2.57,width*2.1);
    c.globalAlpha=amount*.978;place(c,drop,0,0,width*2.02,width*1.92);
  }
  brush(c,a,m,b,width,dy,dx){
    const alpha=c.globalAlpha;
    c.save();c.lineCap='round';c.lineJoin='round';
    c.globalAlpha=alpha*.106;c.lineWidth=width*4.3;c.stroke();
    c.globalAlpha=alpha*.155;c.lineWidth=width*2.63;c.stroke();
    c.globalAlpha=alpha*.738;c.fillStyle=c.strokeStyle;
    c.beginPath();c.moveTo(...a);
    c.quadraticCurveTo(m[0]-dy*width*1.53,m[1]+dx*width*1.53,...b);
    c.quadraticCurveTo(m[0]+dy*width*.69,m[1]-dx*width*.69,...a);
    c.closePath();c.fill();
    c.beginPath();c.moveTo(...a);c.quadraticCurveTo(...m,...b);
    c.globalAlpha=alpha*.687;c.lineWidth=width*.57;c.stroke();
    c.restore();
  }
  // Both lights stay on their real nodes. Only the shared veil fades in at
  // close projected separations. Do not add a second companion to each star.
  doubleLight(c,a,b,intensity){
    const source=this.images.stellar;if(!source||!this.night)return;
    const x=b[0]-a[0],y=b[1]-a[1],distance=Math.hypot(x,y);
    const gain=smooth((154-distance)/102);
    if(gain<=0||distance<1)return;
    const span=distance+48,cell=source.width/6;
    c.save();c.translate((a[0]+b[0])*.5,(a[1]+b[1])*.5);c.rotate(Math.atan2(y,x));
    c.globalCompositeOperation='screen';c.globalAlpha=.33*gain*intensity;
    for(const side of [-1,1])c.drawImage(source,(side<0?1:4)*cell,0,cell,source.height*.5,side*distance*.5-span*.5,-20,span,40);
    c.restore();
  }
  // The same stellar temperature is used in the telescope image and the resolved disk.
  // Tangential screen sizes are continuous across the five layout thresholds.
  starPoint(c,x,y,seed,priority,selected,level,z,alpha,t,pin=false,profile){
    const optics=this.images.stellar,disc=this.images.suns;
    if(!this.night||!optics||alpha<=0)return;
    const color=seed%6,luminosity=((seed>>>8)&255)/255;
    const resolved=level===4&&disc?smooth((z-2.47)/.67):0;
    const power=profile?.power??.35;
    if(profile&&!pin&&!selected)alpha*=profile.gain*(profile.degree?.93+.07*power:.86);
    const bright=pin||selected||profile?.hub||(priority&&luminosity>.82);
    const spike=bright&&level>0;
    const zoom=Math.sqrt(Math.min(2.07,z));
    const size=(bright?71+luminosity*16+power*25:32+luminosity**2*21+(priority?6:0)+power*18)*( .3+.7*zoom);
    const influence=.78+.22*luminosity;
    const cell=optics.width/6;
    c.save();c.translate(x,y);
    c.globalAlpha=alpha*(1-resolved*.85)*(bright?1:influence);
    c.globalCompositeOperation='screen';
    c.drawImage(optics,color*cell,spike?optics.height/2:0,cell,optics.height/2,-size/2,-size/2,size,size);
    if(resolved>0){
      const category=color===0?0:color===1?1:color<=3?2:3;
      const radius=(selected?29:pin?23:7.8+luminosity*6)*( .43+resolved*.57);
      const span=radius*400/94,tw=disc.width/4;
      c.globalCompositeOperation='source-over';c.globalAlpha=alpha*resolved;
      c.save();c.rotate((seed%620)*.01);
      c.drawImage(disc,category*tw,0,tw,disc.height,-span/2,-span/2,span,span);
      c.restore();
      if(selected)this.planet(c,t,seed,radius);
    }
    c.restore();
  }
  planet(c,t,seed,radius){
    const q=orbit(t,seed,radius),v=radius*.204;
    c.translate(q.x,q.y);c.rotate(Math.atan2(-q.y,-q.x));
    // The terminator is the projection of a great circle. z is positive toward
    // the observer, so the visible illuminated fraction decreases on the near side.
    const phase=q.z/Math.hypot(q.x,q.y,q.z);
    c.beginPath();c.arc(0,0,v,0,Math.PI*2);c.fillStyle='#08111d';c.fill();
    c.save();c.clip();
    const shade=c.createRadialGradient(v*.68,-v*.29,0,v*.68,-v*.29,v*1.73);
    shade.addColorStop(0,'#e5eced');shade.addColorStop(.37,'#9dbdcb');
    shade.addColorStop(.75,'#3a5c73');shade.addColorStop(1,'#102839');
    c.beginPath();c.arc(0,0,v,-Math.PI/2,Math.PI/2);
    for(let i=1;i<=16;i++){
      const a=Math.PI*i/16;
      c.lineTo(v*phase*Math.sin(a),v*Math.cos(a));
    }
    c.closePath();c.fillStyle=shade;c.fill();
    c.strokeStyle='#c0e2ffab';c.lineWidth=.65;c.beginPath();c.arc(0,0,v-.25,-1.36,1.36);c.stroke();
    c.restore();
  }
}
module.exports={Scene,Currents,files,indexOf,orbit,stellarProfile};

