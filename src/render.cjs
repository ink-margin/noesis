'use strict';
const A=require('./appearance.cjs');
const skyClouds={cloud:'art/cloud.webp',ember:'art/ember.webp',veil:'art/veil.webp'};
const files={
  ink:{paper:'art/xuan.webp',wash:'art/wash.webp',tide:'art/tide.webp',drop:'art/drop.webp'},
  space:{sky:'art/sky.webp',...skyClouds,galaxies:'art/galaxies.webp',stellar:'art/stellar.webp',suns:'art/suns.webp'}
};
const tau=Math.PI*2;
const clamp=x=>Math.min(1,Math.max(0,x)),smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
function indexOf(key){
  let n=2166136261;
  for(let j=0;j<key.length;j++)n=Math.imul(n^key.charCodeAt(j),16777619);
  return (n^(n>>>16))>>>0;
}
function rand(seed,salt=0){
  let n=Math.imul(seed^Math.imul((salt|0)+1,2654435761),1597334677);
  n=Math.imul(n^(n>>>15),2246822519);
  return ((n^(n>>>13))>>>0)/4294967296;
}
function hexRgb(hex){
  if(typeof hex!=='string')return [84,136,120];
  const m=hex.match(/^#?([0-9a-f]{6})$/i);
  if(!m)return [84,136,120];
  const n=parseInt(m[1],16);
  return [(n>>16)&255,(n>>8)&255,n&255];
}
function mixRgb(rgb,target,f){
  return rgb.map((v,i)=>Math.round(v+(target[i]-v)*f));
}
function rgba(rgb,a){
  return 'rgba('+rgb[0]+','+rgb[1]+','+rgb[2]+','+clamp(a).toFixed(3)+')';
}
// Fast deterministic 2D value noise & 4-octave fractal Brownian motion (fBm)
// for organic pastel watercolor cloud & wind-combed mist textures.
function h2(ix,iy,seed){
  let n=Math.imul(ix,374761393)+Math.imul(iy,668265263)+Math.imul(seed,1442695041);
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/4294967296;
}
function vnoise(x,y,seed){
  const ix=Math.floor(x),iy=Math.floor(y);
  const fx=x-ix,fy=y-iy;
  const u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);
  const a=h2(ix,iy,seed),b=h2(ix+1,iy,seed),c=h2(ix,iy+1,seed),d=h2(ix+1,iy+1,seed);
  return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;
}
function fbm4(x,y,seed){
  let sum=0,amp=.52,freq=1;
  for(let o=0;o<4;o++){
    sum+=amp*vnoise(x*freq,y*freq,seed+o*97);
    freq*=2.04;amp*=.50;
  }
  return sum;
}
function smin(a,b,k){
  const h=Math.max(k-Math.abs(a-b),0)/k;
  return Math.min(a,b)-h*h*k*.25;
}
function ellipseDist(x,y,cx,cy,rx,ry){
  const dx=(x-cx)/rx,dy=(y-cy)/ry;
  return Math.sqrt(dx*dx+dy*dy);
}
// Three distinct daytime pastel watercolor cloud archetypes sharing one prevailing breeze:
//   0: 轻积云 (Light cumulus — fuller sunlit upwind crown, billowing organic domes, soft base)
//   1: 顺风卷云/丝云 (Wind-swept cirrus — sleek combed downwind silk cloud tails)
//   2: 山岚薄云带 (Twin-layered valley mist — two staggered horizontal cloud bands)
function buildWatercolorCloud(rx,ry,seed,style,ink,night,mini){
  const ratio=rx/Math.max(40,ry);
  const maxSide=mini?156:256;
  const cw=ratio>=1?maxSide:Math.max(mini?104:156,Math.round(maxSide*Math.max(.62,ratio)));
  const ch=ratio<=1?maxSide:Math.max(mini?96:144,Math.round(maxSide/Math.min(1.85,ratio)));
  const out=surface(cw,ch);
  const img=out.createImageData?.(cw,ch);
  const base=hexRgb(ink);
  const bodyRgb=night?mixRgb(base,[224,242,255],.38):mixRgb(base,[255,255,253],.14);
  const rimRgb=night?mixRgb(base,[244,251,255],.65):mixRgb(base,[16,42,46],.10);
  const shadeRgb=night?mixRgb(base,[164,196,228],.28):mixRgb(base,[48,68,82],.14);
  const sunlit=night?[232,246,255]:[255,255,253];
  // Safe fallback for minimal headless test mocks without ImageData.
  if(!img||!img.data){
    const gr=out.createRadialGradient(cw*.5,ch*.48,cw*.05,cw*.5,ch*.48,cw*.44);
    if(gr){
      gr.addColorStop(0,rgba(bodyRgb,.26));gr.addColorStop(.65,rgba(bodyRgb,.12));gr.addColorStop(1,rgba(bodyRgb,0));
      out.fillStyle=gr;out.fillRect(0,0,cw,ch);
    }
    return {canvas:out.canvas,w:rx*3.04,h:ry*2.96,rx};
  }
  const ox=rand(seed,1)*23,oy=rand(seed,2)*23;
  const j1=(rand(seed,3)-.5)*.16,j2=(rand(seed,4)-.5)*.14,j3=(rand(seed,5)-.5)*.16;
  const density=new Float32Array(cw*ch);
  const maskX=1.48,maskY=1.42;
  // Pass 1: evaluate continuous wind-sculpted cloud density field.
  for(let py=0;py<ch;py++){
    const ny=(py/(ch-1)*2-1)*maskY;
    for(let px=0;px<cw;px++){
      const nx=(px/(cw-1)*2-1)*maskX;
      // Gentle shared breeze tilt (left-to-right, slight upward lift).
      const wx=nx+ny*.14,wy=ny-nx*.065;
      const warp=fbm4(wx*1.35+ox,wy*1.85+oy,seed+17)-.5;
      let macro,n,d;
      if(style===0){
        // Style 0: 轻积云 — fuller sunlit upwind crown, lush billows, generous base cradling lower thoughts.
        const d1=ellipseDist(nx,ny,-.28+j1,-.16+j2*.5,.66,.62);
        const d2=ellipseDist(nx,ny,.24+j3,-.10-j2*.4,.58,.54);
        const d3=ellipseDist(nx,ny,-.56+j1*.5,.18,.52,.48);
        const d4=ellipseDist(nx,ny,.62+j3*.5,.12,.54,.42);
        const dBase=ellipseDist(nx,ny,-.02,.32,.96,.58);
        let dist=smin(smin(d1,d2,.36),smin(d3,d4,.34),.38);
        dist=smin(dist,dBase,.40);
        macro=clamp(1.18-dist*.90);
        n=fbm4(wx*2.15+warp*.62+ox,wy*2.55+warp*.42+oy,seed+53);
        const wispGain=.46+.24*smooth((nx+.15)/1.2);
        d=macro+(n-.49)*wispGain;
      }else if(style===1){
        // Style 1: 顺风卷云/丝云 — fuller upwind head & lower-right silk body cradling edge thoughts, tapering into sleek combed tails.
        const curve=-.09*nx+.08*Math.sin(nx*2.2+j1*4);
        const dHead=ellipseDist(nx,ny,-.34+j1*.5,-.08+curve,.68,.58);
        const dTail1=ellipseDist(nx,ny,.34,-.18+curve,.86,.34);
        const dTail2=ellipseDist(nx,ny,.24,.34+curve*.6,.86,.50);
        const dMid=ellipseDist(nx,ny,.02,.08+curve,.88,.56);
        const dist=smin(smin(dHead,dMid,.38),smin(dTail1,dTail2,.38),.40);
        macro=clamp(1.17-dist*.89);
        // Strongly wind-stretched anisotropic fBm for real combed silk-cirrus texture.
        n=fbm4(wx*1.12+warp*.70+ox,wy*3.85+warp*.34+oy,seed+71);
        const nFine=fbm4(wx*2.3+ox,wy*5.4+oy,seed+131);
        d=macro+(n-.48)*.54+(nFine-.50)*.18*smooth((nx+.2)/1.1);
      }else{
        // Style 2: 山岚薄云带 — rolling sunlit mist crests above a wide stratified valley mist apron (no flat bar edge).
        const wave=.08*Math.sin(nx*2.5+j2*5);
        const dP1=ellipseDist(nx,ny,-.46+j1*.4,-.26+wave,.62,.42);
        const dP2=ellipseDist(nx,ny,.06+j3*.4,-.32-wave*.5,.68,.46);
        const dP3=ellipseDist(nx,ny,.56,-.20+wave*.7,.58,.40);
        const dLower=ellipseDist(nx,ny,.12,.26-wave*.5,1.08,.48);
        const dBridge=ellipseDist(nx,ny,-.02,.04,.84,.46);
        let dist=smin(smin(dP1,dP2,.34),dP3,.34);
        dist=smin(smin(dist,dLower,.34),dBridge,.48);
        macro=clamp(1.16-dist*.90);
        n=fbm4(wx*1.28+warp*.60+ox,wy*3.05+warp*.38+oy,seed+89);
        d=macro+(n-.49)*.52;
      }
      // Smooth outer guard so cloud vapor NEVER clips against the stamp canvas border.
      const guardX=smooth((maskX-Math.abs(nx))/.30);
      const guardY=smooth((maskY-Math.abs(ny))/.28);
      density[py*cw+px]=d*guardX*guardY;
    }
  }
  // Pass 2: shade 3 layered watercolor densities + directional sunlit top lighting + 上实下虚 / 迎风清、背风化 edge!
  const data=img.data;
  for(let py=0;py<ch;py++){
    const ny=(py/(ch-1)*2-1)*maskY;
    const py2=Math.min(ch-1,py+3);
    for(let px=0;px<cw;px++){
      const idx=py*cw+px;
      const d=density[idx];
      if(d<.16)continue;
      const nx=(px/(cw-1)*2-1)*maskX;
      // 上实下虚 / 迎风清、背风化:
      // Upwind & upper cloud crests get a crisp, clear yet watercolor-soft edge (edgeW ~0.06);
      // Downwind tails & bottom cloud bases feather softly into white paper (edgeW ~0.30).
      const topClear=smooth((.38-ny)/.88);
      const windwardClear=smooth((.58-nx)/1.18);
      const clarity=topClear*(.45+.55*windwardClear);
      const edgeW=.058+.23*(1-clarity);
      // 3 layered translucent watercolor depths ("云头厚、云尾薄" + 内部明暗层叠):
      const aVeil=smooth((d-(.34-edgeW*.45))/(edgeW*1.38));
      const aBody=smooth((d-(.47-edgeW*.25))/(edgeW*.95));
      const aHead=smooth((d-.59)/(.13+.10*(1-clarity)))*smooth((.48-nx)/1.05);
      // Soft feathering fade along the very underside so the cloud rests weightlessly on paper
      // while still cradling edge notes softly.
      const bottomDissolve=1-.42*smooth((ny-.56)/.76);
      // Pure pastel watercolor edge-bloom right along the crisp upper/windward crest.
      const rimBand=aVeil*(1-aBody*.82)*clarity;
      // Fake-3D sunlit billow slope: brighter when facing upper-left sunlight, softer pastel belly underneath.
      const px2=Math.min(cw-1,px+2);
      const slope=clamp(((d-density[py2*cw+px2])*5.2+.5));
      const sunFactor=smooth((slope-.42)/.58)*(.35+.65*topClear);
      const shadowFactor=smooth((.52-slope)/.52)*(1-topClear*.45)*aBody;
      // Compose watercolor RGB.
      let r=bodyRgb[0],g=bodyRgb[1],b=bodyRgb[2];
      // Bright sunlit cloud crown glow (luminous daylight watercolor).
      const sMix=sunFactor*(.30+.34*aHead);
      r+=(sunlit[0]-r)*sMix;g+=(sunlit[1]-g)*sMix;b+=(sunlit[2]-b)*sMix;
      // Soft lower-belly pastel depth.
      const shMix=shadowFactor*.26;
      r+=(shadeRgb[0]-r)*shMix;g+=(shadeRgb[1]-g)*shMix;b+=(shadeRgb[2]-b)*shMix;
      // Delicate pure-pastel watercolor edge-bloom along crisp upper/windward rim.
      const rmMix=rimBand*.36;
      r+=(rimRgb[0]-r)*rmMix;g+=(rimRgb[1]-g)*rmMix;b+=(rimRgb[2]-b)*rmMix;
      // Layered airy opacity (crisp enough to read boundaries clearly, airy enough to keep text razor-sharp).
      const a=(aVeil*.145+aBody*.195+aHead*.135+rimBand*.095)*bottomDissolve*(mini?1.22:1);
      const o=idx*4;
      data[o]=Math.round(r);data[o+1]=Math.round(g);data[o+2]=Math.round(b);
      data[o+3]=Math.round(clamp(a)*255);
    }
  }
  out.putImageData(img,0,0);
  // World footprint matches normalized maskX / maskY with generous margin around edge thoughts.
  return {canvas:out.canvas,w:rx*3.04,h:ry*2.96,rx};
}
// Wind-combed sheer cloud-mist veil (for unidirectional downwind drift in Currents, whiteBreeze & Tab thumbnails).
// Carves genuine airy sky-gaps (云隙) between wispy watercolor cloud ribbons & puffs so 60fps drift reads unmistakably,
// matching the living visual vitality of ink wash and nebula filaments while staying light & airy on paper.
function buildCloudVeil(seed,variant,ink,night,mini=false){
  const cw=mini?132:224,ch=mini?92:156;
  const out=surface(cw,ch);
  const img=out.createImageData?.(cw,ch);
  const base=hexRgb(ink);
  const rgb=night?mixRgb(base,[228,244,255],.42):mixRgb(base,[255,255,253],.12);
  const deepRgb=night?mixRgb(base,[166,206,238],.22):mixRgb(base,[26,54,60],.14);
  const sunlit=night?[244,251,255]:[255,255,253];
  if(!img||!img.data){
    out.fillStyle=ink;
    return out.canvas;
  }
  const s=seed^Math.imul(variant+1,1103515245);
  const ox=rand(s,1)*31,oy=rand(s,2)*31;
  const data=img.data;
  for(let py=0;py<ch;py++){
    const ny=(py/(ch-1)*2-1)*1.34;
    for(let px=0;px<cw;px++){
      const nx=(px/(cw-1)*2-1)*1.38;
      // Wind-combed coordinates (flowing left -> right with slight upward lift).
      const wx=nx+ny*.16,wy=ny-nx*.08;
      const warp=fbm4(wx*1.35+ox,wy*2.45+oy,s+19)-.5;
      // Variant 0: distinct drifting cumulus puffs & sunlit crests; Variant 1: sleek wind-combed cirrus bands.
      const n1=fbm4(wx*(variant?1.22:1.78)+warp*.92+ox,wy*(variant?5.1:3.55)+warp*.42+oy,s+47);
      const nCut=fbm4(wx*(variant?1.75:2.25)-warp*.65+ox+7.3,wy*(variant?3.6:2.9)+oy+4.1,s+137);
      const nFine=fbm4(wx*(variant?2.8:3.4)+ox,wy*(variant?7.0:5.4)+oy,s+91);
      // Separated drifting lobes (with real open air between wisps) so sliding motion never blurs into a flat puddle.
      const d1=ellipseDist(nx,ny,variant?-.34:-.28,variant?-.26:-.08,.70,.50);
      const d2=ellipseDist(nx,ny,variant?.36:.32,variant?.20:.12,.76,.44);
      const d3=ellipseDist(nx,ny,variant?.06:-.02,variant?-.04:-.26,.58,.36);
      const dist=smin(smin(d1,d2,.22),d3,.24);
      const env=clamp(1.08-dist*.98)*smooth((1.38-Math.abs(nx))/.32)*smooth((1.34-Math.abs(ny))/.30);
      // Carve wind-swept transparent sky gaps (nCut) right through the cloud mass for clear filamentous motion.
      const gap=smooth((nCut-.50)/.22)*.52;
      const mist=env+(n1-.46)*.92+(nFine-.50)*.24-gap;
      const wisp=smooth((mist-.42)/.22);
      const crest=smooth((mist-.56)/.18);
      const a=(wisp*.28+crest*.34)*(.78+.30*smooth((.35-ny)/.85));
      if(a<.008)continue;
      const hi=smooth((.34-ny)/.84)*smooth((n1-.45)/.32)*.52;
      const sh=smooth((ny+.16)/.90)*crest*.22;
      let r=rgb[0]+(deepRgb[0]-rgb[0])*sh;
      let g=rgb[1]+(deepRgb[1]-rgb[1])*sh;
      let b=rgb[2]+(deepRgb[2]-rgb[2])*sh;
      const o=(py*cw+px)*4;
      data[o]=Math.round(r+(sunlit[0]-r)*hi);
      data[o+1]=Math.round(g+(sunlit[1]-g)*hi);
      data[o+2]=Math.round(b+(sunlit[2]-b)*hi);
      data[o+3]=Math.round(clamp(a)*255);
    }
  }
  out.putImageData(img,0,0);
  out.fillStyle=ink;
  return out.canvas;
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
  const rgb=hexRgb(ink);
  const base=night?[231,223,205]:[22,28,30];
  return 'rgb('+base.map((v,j)=>Math.round((1-pigment)*v+pigment*rgb[j])).join(',')+')';
}
const cloudKeys=['cloud','ember','veil'];
const starPalette=[[226,239,255],[255,244,224],[182,216,255],[255,213,174],[228,214,255],[198,242,248]];
const ribbonWidth=360,ribbonHeight=264;
// The detailed exposure and the quiet areas under labels stay on the cached
// page. Two smaller translucent dust/cloud-mist layers slide behind it on the GPU.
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
  layer(image,dust,ink,cut=.73){
    const w=ribbonWidth,h=ribbonHeight,c=surface(w,h);
    c.drawImage(image,0,0,w,h);
    if(dust&&cut>0){
      c.globalCompositeOperation='destination-out';
      c.globalAlpha=cut;c.drawImage(dust,w*.13,h*.11,w*.74,h*.78);
    }
    c.globalAlpha=1;c.globalCompositeOperation='source-in';
    c.fillStyle=ink;c.fillRect(0,0,w,h);
    this.root.appendChild(c.canvas);
    return c.canvas;
  }
  // Wind-combed fBm cloud-mist veil for the white theme.
  // Glides strictly one-way downwind, stretching and dissolving softly like real cloud vapor.
  windLayer(seed,variant,ink,night){
    const canvas=buildCloudVeil(seed,variant,ink,night,false);
    this.root.appendChild(canvas);
    return canvas;
  }
  sync(scene){
    // Keep existing allocations when panning a crowded page. Limit the extra
    // backing stores to 16 pairs (about 12 MiB). Every group keeps its base.
    const theme=scene.theme||'white',night=!!scene.night;
    const sig=ink=>theme+':'+(night?1:0)+':'+ink;
    for(const [id,row] of this.active){
      const next=this.pending.get(id);
      if(next&&sig(next.ink)===row.sig)continue;
      for(const canvas of row.layers)canvas.remove();
      this.active.delete(id);
    }
    for(const [id,g] of this.pending){
      let row=this.active.get(id);
      if(!row){
        if(this.active.size>=16)continue;
        const seed=indexOf(id),im=scene.images;
        let layers;
        if(theme==='white'){
          layers=[this.windLayer(seed,0,g.ink,night),this.windLayer(seed,1,g.ink,night)];
        }else if(theme==='ink'){
          const odd=seed&1;
          const a=im[odd?'wash':'tide'],b=im[odd?'tide':'wash'];
          if(!a||!b)continue;
          const tint=washColor(g.ink,night,.64);
          layers=[this.layer(a,b,tint,.36),this.layer(b,a,tint,.36)];
        }else{
          const k=(seed>>>3)%3;
          const a=im[cloudKeys[(k+1)%3]],b=im[cloudKeys[(k+2)%3]];
          if(!a||!b)continue;
          layers=[this.layer(a,b,g.ink,.73),this.layer(b,a,g.ink,.73)];
        }
        const baseRate=theme==='ink'?.22:theme==='white'?.165:.17;
        const spread=theme==='ink'?.0010:theme==='white'?.00085:.0011;
        row={
          layers,ink:g.ink,sig:sig(g.ink),theme,seed,
          style:(seed>>>15)%3,spin:(seed&1)?1:-1,
          windAngle:-.08+(rand(seed,7)-.5)*.05,
          phase:(seed&65535)*Math.PI/32768,
          phaseUnit:rand(seed,8),
          rate:baseRate+(seed>>>16)%57*spread,
          baseOp:[0,0]
        };
        this.active.set(id,row);
      }
      row.group=g;
      const levelGain=[.94,1,.96,.72,.45][g.level];
      const gain=g.alpha*levelGain*(theme==='space'?(night?1:.66):theme==='white'?(night?1.18:1):1);
      const op=theme==='white'?[.88,.76]:theme==='ink'?[.24,.17]:[.48,.37];
      row.baseOp=[op[0]*gain,op[1]*gain];
      row.layers[0].style.opacity=String(row.baseOp[0]);
      row.layers[1].style.opacity=String(row.baseOp[1]);
    }
    this.pending.clear();
  }
  step(time,strength){
    for(const row of this.active.values()){
      const {group:g,layers,theme,phase,phaseUnit,rate,windAngle,spin,style,baseOp}=row;
      for(let i=0;i<2;i++){
        const lw=layers[i].width||ribbonWidth,lh=layers[i].height||ribbonHeight;
        let a,b,c,d,left,top;
        if(theme==='white'){
          // Seamless dual-phase unidirectional cloud-mist drift matched in vitality to ink & space:
          // non-harmonic parallax layers ensure distinct wispy puffs & cirrus trails continually shift shape.
          const u=strength>0?((time*rate*strength*(i?1.38:1)+phaseUnit+i*.43)%1+1)%1:(i?.66:.34);
          const env=strength>0?Math.pow(Math.sin(u*Math.PI),.44):.76;
          layers[i].style.opacity=String(baseOp[i]*env);
          const pitch=windAngle+(strength>0?.065*strength*Math.sin(time*.42+phase+i*2.1):0);
          const cos=Math.cos(pitch),sin=Math.sin(pitch);
          const stretch=1+(.28*(u-.5))+(i?.09:0);
          const swell=1+.13*Math.sin(u*Math.PI)+(strength>0?.06*strength*Math.sin(time*.52+phase+i*1.7):0);
          const shear=.20*(u-.5);
          const sx=(i?3.48:3.72)*stretch;
          const sy=(i?2.68:2.98)*swell;
          const w=sx/lw,h=sy/lh;
          const travel=Math.min(315,g.rx*1.52)*(i?1.24:1);
          const along=(u-.44)*travel;
          const across=(i?-g.ry*.24:g.ry*.16)-Math.sin(u*Math.PI)*Math.min(30,g.ry*.20)
            +(strength>0?Math.sin(time*.46+phase+i*1.9)*Math.min(18,g.ry*.12)*strength:0);
          const x=g.x+along*cos-across*sin;
          const y=g.y+along*sin+across*cos;
          a=g.rx*w*cos;b=g.ry*w*sin;c=g.rx*h*(cos*shear-sin);d=g.ry*h*(sin*shear+cos);
          left=x-(lw*a+lh*c)/2;top=y-(lw*b+lh*d)/2;
        }else{
          const sign=(i?-1:1)*(theme==='space'?spin:1),p=phase+2.32*i,t=sign*rate*time*(1+.20*i);
          const u=strength*Math.sin(t+p),v=strength*Math.cos(t*.83+p);
          const bFreq=theme==='ink'?.36:(.26+style*.02);
          const bAmp=theme==='ink'?.055:(.042+style*.005);
          const breath=1+strength*(bAmp*Math.sin(bFreq*time+phase+i*1.5)+.014*Math.cos(bFreq*.68*time-p));
          const baseAngle=theme==='ink'?.24*Math.sin(phase)+sign*.38:.96*Math.sin(phase)+sign*(.46+style*.06);
          const theta=baseAngle+(theme==='ink'?.11:.11)*u;
          const cos=Math.cos(theta),sin=Math.sin(theta),shear=(theme==='ink'?.09:.10)*v;
          const sw=theme==='ink'?(i?2.28:2.76):(i?2.14:2.74);
          const sh=theme==='ink'?(i?2.04:2.48):(i?1.82:2.34);
          const w=sw*breath/lw,h=sh*breath/lh;
          const dxMax=theme==='ink'?32:40,dyMax=theme==='ink'?22:28;
          const dxFrac=theme==='ink'?.13:.16,dyFrac=theme==='ink'?.12:.15;
          const x=g.x+g.rx*.15*Math.cos(p)+Math.min(dxMax,g.rx*dxFrac)*u;
          const y=g.y+g.ry*(.11+.14*Math.sin(p))+Math.min(dyMax,g.ry*dyFrac)*v;
          a=g.rx*w*cos;b=g.ry*w*sin;c=g.rx*h*(cos*shear-sin);d=g.ry*h*(sin*shear+cos);
          left=x-(lw*a+lh*c)/2;top=y-(lw*b+lh*d)/2;
        }
        layers[i].style.transform='matrix('+[a,b,c,d,left,top].join(',')+')';
      }
    }
  }
}
class Scene{
  constructor(canvas,onLoad){
    this.canvas=canvas;this.update=onLoad;this.images={};this.loading={};this.tiles=new Map();this.families=new Map();this.dried=new Map();this.hues=new Map();
    this.cloudWidth=768;this.clouds=new Map();this.smallClouds=new Map();this.cores=new Map();this.cloudStamps=new Map();this.cloudVeils=new Map();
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
  thumbnail(node,id,t=0){
    const slot=this.family(id),seed=indexOf(id);
    const spin=t?((seed&1)?1:-1)*(.032+rand(seed,9)*.028)*t:0;
    node.style.backgroundPosition=(slot%3*50)+'% '+(slot>2?100:0)+'%';
    node.style.transform='translateY(var(--cluster-shift,0px)) rotate('+(this.tilt(id,slot)+spin).toFixed(4)+'rad) scale(var(--cluster-scale,1))';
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
  cloudStamp(rx,ry,seed,style,ink,mini){
    const aspectKey=Math.round(Math.min(4,Math.max(.25,rx/Math.max(40,ry)))*8);
    const id=[seed,style,aspectKey,ink.toLowerCase(),this.night?1:0,mini?1:0].join(':');
    const cached=this.cloudStamps.get(id);
    if(cached){this.cloudStamps.delete(id);this.cloudStamps.set(id,cached);return cached}
    const stamp=buildWatercolorCloud(rx,ry,seed,style,ink,this.night,mini);
    if(this.cloudStamps.size>=36)this.cloudStamps.delete(this.cloudStamps.keys().next().value);
    this.cloudStamps.set(id,stamp);
    return stamp;
  }
  cloudVeil(seed,variant,ink){
    const id=[seed,variant,ink.toLowerCase(),this.night?1:0].join(':');
    const cached=this.cloudVeils.get(id);
    if(cached){this.cloudVeils.delete(id);this.cloudVeils.set(id,cached);return cached}
    const veil=buildCloudVeil(seed,variant,ink,this.night,true);
    if(this.cloudVeils.size>=36)this.cloudVeils.delete(this.cloudVeils.keys().next().value);
    this.cloudVeils.set(id,veil);
    return veil;
  }
  group(c,x,y,rx,ry,ink,idx,alpha,level,mini,groupId){
    if(this.theme==='white'){
      const seed=indexOf(groupId||String(idx)),style=(seed>>>15)%3;
      // Keep the static anchor light & airy (like ink's base wash) so the 3 moving parallax cloud layers
      // carry the visual weight and make cloud motion unmistakably alive while keeping text crisp.
      const exposure=(mini?.88:[.46,.44,.40,.34,.26][level])*(this.night?1.15:1);
      const stamp=this.cloudStamp(rx,ry,seed,style,ink,mini);
      // Pre-warm foreground drifting mist veil during base wash render so live frames allocate zero canvases.
      if(!mini)this.cloudVeil(seed,1,ink);
      const scale=rx/Math.max(1,stamp.rx);
      c.save();
      c.globalAlpha=clamp(alpha*exposure);
      place(c,stamp.canvas,x,y,stamp.w*scale,stamp.h*scale);
      c.restore();
      return;
    }
    const phase=groupId?indexOf(groupId)*.0007:idx*1.745;
    c.save();c.translate(x,y);c.scale(rx,ry);
    if(this.theme==='ink'){
      const hue=washColor(ink,this.night,.64);
      const odd=groupId?(indexOf(groupId)&1):idx%2;
      c.rotate(.18*Math.sin(phase+.6));c.scale(odd?-1:1,1);
      c.globalAlpha=clamp(alpha*(mini?.50:[.22,.21,.195,.16,.11][level]));
      place(c,this.tint(odd?'tide':'wash',hue),0,0,2.89,2.88);
      c.rotate(-.41);
      c.globalAlpha=alpha*(mini?.24:.11);
      place(c,this.tint(odd?'wash':'tide',hue),.22*Math.sin(phase),-.13,2.65,2.07);
    }else if(this.theme==='space'){
      // A group's persistent ID controls only the shape. Geometry therefore
      // survives renaming, sorting, recolouring, zooming and atlas projection.
      const seed=indexOf(groupId||String(idx)),angle=(seed&65535)*Math.PI/32768;
      const key=cloudKeys[(seed>>>3)%3];
      const cloud=this.nebula(key,ink,mini);
      const gain=key==='cloud'?.92:1.19;
      const exposure=mini?.48:[1,.99,.92,.68,.46][level];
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
  // Helper: draw one very faint, very slow, slender cloud-vapor wisp drifting along the wind.
  drawVaporWisp(c,cx,cy,len,amp,angle,wavePhase,rgb,alpha,width){
    const cs=Math.cos(angle),sn=Math.sin(angle);
    const x0=cx-len*.5*cs,y0=cy-len*.5*sn,x1=cx+len*.5*cs,y1=cy+len*.5*sn;
    const gr=c.createLinearGradient?.(x0,y0,x1,y1);
    if(gr){
      gr.addColorStop(0,rgba(rgb,0));
      gr.addColorStop(.28,rgba(rgb,alpha));
      gr.addColorStop(.72,rgba(rgb,alpha*.82));
      gr.addColorStop(1,rgba(rgb,0));
      c.strokeStyle=gr;
    }else c.strokeStyle=rgba(rgb,alpha*.7);
    c.lineWidth=width;
    c.beginPath();
    const segs=12;
    for(let k=0;k<=segs;k++){
      const f=k/segs,lx=(f-.5)*len;
      const ly=amp*Math.sin(f*Math.PI*1.35+wavePhase);
      const px=cx+lx*cs-ly*sn,py=cy+lx*sn+ly*cs;
      if(k===0)c.moveTo(px,py);else c.lineTo(px,py);
    }
    c.stroke();
  }
  // Living white-theme atmospheric pass (drawn on #lines — in front of static base clouds, behind text):
  // 1) Translucent parallax cloud-mist veils gliding downwind across the face of each group cloud;
  // 2) Graceful wind-combed vapor ribbons sweeping across the open sky at calm, clearly perceptible speed.
  whiteBreeze(c,W,H,t,strength,cam,groups,z=1){
    if(this.theme!=='white'||strength<=0)return;
    const night=this.night;
    const angle=-.08,cs=Math.cos(angle),sn=Math.sin(angle);
    c.save();
    // 1) Per-group foreground drifting cirrus-mist stream (creates airy 3-layer parallax right across each cloud).
    if(groups&&groups.length){
      const limit=Math.min(groups.length,12);
      for(let i=0;i<limit;i++){
        const g=groups[i];
        const seed=indexOf(g.id);
        const veil=this.cloudVeils.get([seed,1,g.ink.toLowerCase(),night?1:0].join(':'));
        if(!veil)continue;
        const rate=.195+rand(seed,9)*.045;
        const phaseUnit=rand(seed,11);
        const u=((t*rate*strength+phaseUnit)%1+1)%1;
        const env=Math.pow(Math.sin(u*Math.PI),.50);
        if(env<.03)continue;
        const travel=Math.min(265,g.rx*1.32);
        const along=(u-.46)*travel;
        const across=(Math.sin(u*Math.PI)*-.14+Math.sin(t*.46+seed*.01)*.08)*g.ry;
        const gx=g.x+along*cs-across*sn;
        const gy=g.y+along*sn+across*cs;
        const stretch=1+.24*(u-.5);
        const swell=1+.10*Math.sin(u*Math.PI);
        c.save();
        c.translate(gx,gy);
        c.rotate(angle);
        c.globalAlpha=clamp(g.alpha*(night?.46:.38)*env);
        place(c,veil,0,0,g.rx*3.05*stretch,g.ry*2.38*swell);
        c.restore();
      }
    }
    // 2) Graceful downwind vapor ribbons sweeping steadily across the sky.
    const baseColor=night?[176,220,214]:[92,134,122];
    c.lineCap='round';
    const count=groups?5:3;
    for(let i=0;i<count;i++){
      const seed=indexOf('vw:'+i);
      const period=12.5+rand(seed,1)*5.5;
      const u=((t*Math.min(1.4,strength)+rand(seed,2)*period)%period)/period;
      const env=Math.sin(u*Math.PI);
      if(env<.04)continue;
      const span=W+420;
      const dist=(u-.5)*span;
      const lane=(((H*(.14+.19*i+rand(seed,3)*.08)-(cam?.y||0)*.06)%H)+H)%H;
      const cx=W*.5+dist*cs;
      const cy=lane+dist*sn*.3;
      const len=240+rand(seed,4)*190;
      const amp=9+rand(seed,5)*8;
      const tint=groups&&groups.length?mixRgb(baseColor,hexRgb(groups[i%groups.length].ink),.42):baseColor;
      const a=(night?.22:.19)*Math.pow(env,1.35);
      const wave=t*.52+i*2.1;
      // Soft misty halo + crisp delicate silk core
      this.drawVaporWisp(c,cx,cy,len,amp,angle,wave,tint,a*.30,5.2+rand(seed,6)*2.2);
      this.drawVaporWisp(c,cx,cy,len,amp,angle,wave,tint,a,1.35+rand(seed,6)*.55);
    }
    c.restore();
  }
  // Tranquil deep-space starfield + one ultra-rare distant shooting star (never hectic).
  drawStarfield(c,W,H,t,strength,cam,density=1){
    const count=Math.round(46*density);
    const pad=90,spanW=W+pad*2,spanH=H+pad*2;
    const cx=cam?.x||0,cy=cam?.y||0;
    c.save();
    for(let i=0;i<count;i++){
      const seed=indexOf('sf:'+i);
      const plane=i%3===0?.11:.05;
      const bx=rand(seed,1)*spanW-cx*plane;
      const by=rand(seed,2)*spanH-cy*plane;
      const x=((bx%spanW)+spanW)%spanW-pad;
      const y=((by%spanH)+spanH)%spanH-pad;
      const freq=.32+rand(seed,3)*.58;
      const phase=rand(seed,4)*tau;
      const tw=.58+.42*(.5+.5*Math.sin(t*freq*Math.max(.2,strength)+phase));
      const r=.52+rand(seed,5)*.92;
      const col=starPalette[seed%starPalette.length];
      const a=(.16+rand(seed,6)*.34)*tw;
      c.fillStyle=rgba(col,a);
      c.beginPath();c.arc(x,y,r,0,tau);c.fill();
    }
    // Single ultra-rare, soft shooting star (~once every 22s, calm quiet surprise).
    if(strength>0){
      const period=22.5;
      const shifted=t+6.5;
      const cycle=Math.floor(shifted/period);
      const local=shifted-cycle*period;
      const dur=1.05;
      if(local>=0&&local<=dur){
        const u=local/dur,env=Math.sin(u*Math.PI);
        const mSeed=indexOf('mt:0:'+cycle);
        const sx=W*(.16+.68*rand(mSeed,1)),sy=H*(.10+.42*rand(mSeed,2));
        const ang=.34+rand(mSeed,3)*.44+(mSeed&1?0:Math.PI-.70);
        const travel=180+rand(mSeed,4)*140,tailLen=56+rand(mSeed,5)*54;
        const hx=sx+Math.cos(ang)*travel*u,hy=sy+Math.sin(ang)*travel*u;
        const tx=hx-Math.cos(ang)*tailLen*Math.min(1,u*2.2),ty=hy-Math.sin(ang)*tailLen*Math.min(1,u*2.2);
        const col=starPalette[mSeed%starPalette.length];
        const gr=c.createLinearGradient?.(tx,ty,hx,hy);
        if(gr){
          gr.addColorStop(0,rgba(col,0));
          gr.addColorStop(.72,rgba(col,.18*env));
          gr.addColorStop(1,rgba([255,255,255],.46*env));
          c.strokeStyle=gr;
        }else c.strokeStyle=rgba(col,.26*env);
        c.lineWidth=1.05;c.lineCap='round';
        c.beginPath();c.moveTo(tx,ty);c.lineTo(hx,hy);c.stroke();
        c.fillStyle=rgba([255,255,255],.52*env);
        c.beginPath();c.arc(hx,hy,1.25,0,tau);c.fill();
      }
    }
    c.restore();
  }
  // Recessed, soft-glow per-group cosmic depth signature (zero sharp wireframe lines that
  // could compete with semantic links; 4 varied serene archetypes per group ID).
  drawGroupCosmos(c,g,t,strength,mini=false){
    const seed=indexOf(g.id),kind=(seed>>>7)%4;
    const rgb=mixRgb(hexRgb(g.ink),[224,240,255],.40);
    const bright=mixRgb(hexRgb(g.ink),[255,255,255],.74);
    const spin=(seed&1)?1:-1;
    const tilt=(rand(seed,1)-.5)*.90;
    const baseA=clamp(g.alpha)*(mini?.85:.88);
    const rx=g.rx,ry=g.ry;
    const s=mini?.58:1;
    c.save();
    c.translate(g.x,g.y);
    c.globalCompositeOperation='screen';
    if(kind===0){
      // Kind 0: Quiet open star cluster — fine warm/cool jewel-like pinpoints breathing slowly.
      const stars=mini?7:11;
      for(let k=0;k<stars;k++){
        const a=rand(seed,20+k)*tau+spin*t*.008*strength;
        const rad=Math.pow(rand(seed,30+k),.65)*.78;
        const px=Math.cos(a)*rx*rad,py=Math.sin(a)*ry*rad;
        const tw=.52+.48*(.5+.5*Math.sin(t*(.42+rand(seed,40+k)*.55)+k*2.1));
        const col=k%3===0?[255,244,224]:k%3===1?bright:rgb;
        const r=(mini?.85:1.1)+rand(seed,50+k)*(.65*s);
        c.fillStyle=rgba(col,.58*tw*baseA);
        c.beginPath();c.arc(px,py,r,0,tau);c.fill();
        if(k%5===0){
          c.fillStyle=rgba(col,.16*tw*baseA);
          c.beginPath();c.arc(px,py,r*3.2,0,tau);c.fill();
        }
      }
    }else if(kind===1){
      // Kind 1: Distant deep-field micro-galaxy nestled quietly in the nebula depth (photographic, zero hard lines).
      const atlas=this.images.galaxies;
      const gx=(rand(seed,60)-.5)*rx*.42,gy=(rand(seed,61)-.5)*ry*.34;
      const rot=tilt+spin*t*.014*strength;
      if(atlas){
        const slot=(seed>>>5)%6,tw=atlas.width/3,th=atlas.height/2;
        const size=Math.min(mini?42:86,Math.max(mini?24:46,Math.min(rx,ry)*.46));
        c.save();c.translate(gx,gy);c.rotate(rot);
        c.globalAlpha=.34*baseA;
        c.drawImage(atlas,(slot%3)*tw,slot>2?th:0,tw,th,-size*.6,-size*.45,size*1.2,size*.9);
        c.restore();
      }else{
        const gr=c.createRadialGradient(gx,gy,0,gx,gy,Math.min(rx,ry)*.26);
        if(gr){
          gr.addColorStop(0,rgba(bright,.26*baseA));gr.addColorStop(1,rgba(rgb,0));
          c.fillStyle=gr;c.beginPath();c.arc(gx,gy,Math.min(rx,ry)*.26,0,tau);c.fill();
        }
      }
    }else if(kind===2){
      // Kind 2: Soft diffuse Saturnian dust-glow band + one glacially slow micro-moon (no hard wireframe).
      const orx=rx*(.64+rand(seed,70)*.10),ory=ry*(.34+rand(seed,71)*.12);
      c.save();c.rotate(tilt);
      c.strokeStyle=rgba(rgb,.078*baseA);
      c.lineWidth=(mini?4.0:8.5);
      c.beginPath();
      if(c.ellipse)c.ellipse(0,0,orx,ory,0,0,tau);else c.arc(0,0,orx*.7,0,tau);
      c.stroke();
      c.strokeStyle=rgba(bright,.072*baseA);
      c.lineWidth=(mini?1.5:2.8);
      c.beginPath();
      if(c.ellipse)c.ellipse(0,0,orx,ory,0,.15,2.45);
      c.stroke();
      const ang=spin*t*(mini?.14:.085)*Math.max(.15,strength)+rand(seed,74)*tau;
      const mx=Math.cos(ang)*orx,my=Math.sin(ang)*ory;
      const depth=.60+.40*Math.sin(ang);
      const mr=(mini?1.35:1.85)*(.85+.2*depth);
      c.fillStyle=rgba([246,252,255],.74*depth*baseA);
      c.beginPath();c.arc(mx,my,mr,0,tau);c.fill();
      c.fillStyle=rgba(rgb,.24*depth*baseA);
      c.beginPath();c.arc(mx,my,mr*3.2,0,tau);c.fill();
      c.restore();
    }else{
      // Kind 3: Quiet breathing nebula heart shimmer + sparse fine cosmic dust.
      const fx=(rand(seed,80)-.5)*rx*.32,fy=(rand(seed,81)-.5)*ry*.28;
      const breath=.5+.5*Math.sin(t*.38+rand(seed,82)*tau);
      const rad=Math.min(rx,ry)*(.34+.08*breath);
      const gr=c.createRadialGradient(fx,fy,0,fx,fy,rad);
      if(gr){
        gr.addColorStop(0,rgba(bright,(.14+.07*breath)*baseA));
        gr.addColorStop(.55,rgba(rgb,(.06+.03*breath)*baseA));
        gr.addColorStop(1,rgba(rgb,0));
        c.fillStyle=gr;c.beginPath();c.arc(fx,fy,rad,0,tau);c.fill();
      }
      const dust=mini?4:7;
      for(let k=0;k<dust;k++){
        const a=rand(seed,90+k)*tau+spin*t*.012*strength;
        const dist=.24+rand(seed,100+k)*.62;
        const px=fx+Math.cos(a)*rx*dist,py=fy+Math.sin(a)*ry*dist;
        const tw=.50+.50*(.5+.5*Math.sin(t*.52+k*2.2));
        c.fillStyle=rgba(k%2?bright:rgb,.48*tw*baseA);
        c.beginPath();c.arc(px,py,(mini?.75:1.05)+rand(seed,110+k)*.4,0,tau);c.fill();
      }
    }
    c.restore();
  }
  // Serene cosmic layer for the space theme: tranquil starfield, rare meteor, recessed per-group depth, and calm pin/selected orbit.
  spaceCosmos(c,W,H,t,strength,cam,z,level,groups,items,points,activeSet){
    if(this.theme!=='space'||!this.night)return;
    this.drawStarfield(c,W,H,t,strength,cam,1);
    if(groups&&groups.length){
      const limit=Math.min(groups.length,16);
      for(let i=0;i<limit;i++)this.drawGroupCosmos(c,groups[i],t,strength,false);
    }
    // Understated, slow planetary orbit ONLY on pinned or single-selected stars.
    if(items&&z>=.48){
      const zoom=Math.sqrt(Math.min(2.0,z));
      const fadeOut=level===4?1-smooth((z-2.47)/.67):1;
      c.save();
      c.globalCompositeOperation='screen';
      for(const a of items){
        if(a.outside||a.opacity==='0')continue;
        const isPin=!!a.n.pin,isSel=activeSet?.has(a.k)&&activeSet.size===1;
        if(!isPin&&!isSel)continue;
        const pt=points[a.k];if(!pt)continue;
        const op=+a.opacity*fadeOut;if(op<=.03)continue;
        const seed=a.seed,tilt=(rand(seed,201)-.5)*.9;
        const rBase=(isSel?14.5:13)*(.44+.60*zoom);
        const rx=rBase*2.15,ry=rx*.46;
        const rgb=mixRgb(hexRgb(a.ink),[212,236,255],.52);
        c.save();c.translate(pt[0],pt[1]);c.rotate(tilt);
        c.strokeStyle=rgba(rgb,(isSel?.26:.18)*op);
        c.lineWidth=.85;
        c.beginPath();
        if(c.ellipse)c.ellipse(0,0,rx,ry,0,0,tau);else c.arc(0,0,rBase*1.4,0,tau);
        c.stroke();
        const speed=(.40+rand(seed,202)*.14)*Math.max(.15,strength);
        const q=orbit(t*speed,seed,rBase*.74);
        const depth=.60+.40*(q.z/(Math.hypot(q.x,q.y,q.z)||1));
        const mr=(isSel?2.2:1.8)*(.82+.24*zoom);
        c.fillStyle=rgba([244,251,255],.84*depth*op);
        c.beginPath();c.arc(q.x,q.y,mr,0,tau);c.fill();
        c.fillStyle=rgba(rgb,.28*depth*op);
        c.beginPath();c.arc(q.x,q.y,mr*2.9,0,tau);c.fill();
        c.restore();
      }
      c.restore();
    }
  }
  // Background atmosphere for Tab atlas view.
  atlasAtmosphere(c,W,H,t,strength,cam){
    if(strength<=0)return;
    if(this.theme==='space'&&this.night){
      this.drawStarfield(c,W,H,t,strength,cam,.85);
    }else if(this.theme==='white'){
      this.whiteBreeze(c,W,H,t,strength*.88,cam,null,1);
    }
  }
  // Calm, clean live overlay inside each visible thumbnail card in Tab overview.
  atlasThumbnail(c,m,k,t,strength,rich=true,hovered=false){
    const meta=m.meta;
    if(!meta||strength<=0)return;
    const w=374,h=184,hBoost=hovered?1.26:1;
    const ox=Math.round(m.x-k*w/2),oy=Math.round(m.y-k*246/2);
    c.save();
    c.translate(ox,oy);
    c.scale(k,k);
    // Soft elliptical clip strictly inside the thumbnail's graphic window (never covers title text below y=184).
    c.beginPath();
    if(c.ellipse)c.ellipse(w/2,h/2,w*.485,h*.485,0,0,tau);
    else c.rect(0,0,w,h);
    c.clip();
    if(this.theme==='space'&&this.night){
      // 1) Calm, slow-breathing miniature nebula wisps over each group.
      if(rich){
        c.save();
        c.globalCompositeOperation='screen';
        for(let i=0;i<Math.min(meta.groups.length,6);i++){
          const g=meta.groups[i];
          const key=cloudKeys[((g.seed>>>3)+1)%3];
          const cloud=this.nebula(key,g.ink,true);
          if(!cloud)continue;
          const phase=(g.seed&65535)*Math.PI/32768;
          const spin=(g.seed&1)?1:-1;
          const breath=1+strength*(hovered?.12:.09)*Math.sin(t*.42+phase);
          const ang=.5*Math.sin(phase)+spin*t*.14*strength;
          const dx=Math.min(12,g.rx*.16)*strength*Math.sin(t*.32+phase);
          const dy=Math.min(8,g.ry*.14)*strength*Math.cos(t*.26+phase);
          c.save();
          c.translate(g.x+dx,g.y+dy);
          c.rotate(ang);
          c.globalAlpha=.38*hBoost;
          place(c,cloud,0,0,g.rx*2.55*breath,g.ry*2.25*breath);
          c.restore();
        }
        c.restore();
      }
      // 2) Recessed miniature per-group cosmic depth signature.
      for(let i=0;i<Math.min(meta.groups.length,5);i++){
        this.drawGroupCosmos(c,meta.groups[i],t,strength,true);
      }
      // 3) Calm starlight beads gliding along miniature page edges.
      if(meta.edges&&meta.edges.length){
        c.save();c.globalCompositeOperation='screen';
        for(let i=0;i<meta.edges.length;i++){
          const [ax,ay,bx,by,ink,dir]=meta.edges[i];
          const q=(t*(.13+(i%3)*.02)+i*.273)%1;
          const u=dir?q:(1-Math.cos(tau*q))/2;
          const px=ax+(bx-ax)*u,py=ay+(by-ay)*u;
          const col=mixRgb(hexRgb(ink),[236,246,255],.65);
          c.fillStyle=rgba(col,.26*hBoost);c.beginPath();c.arc(px,py,hovered?3.3:2.8,0,tau);c.fill();
          c.fillStyle=rgba([255,255,255],.76*hBoost);c.beginPath();c.arc(px,py,hovered?1.35:1.15,0,tau);c.fill();
        }
        c.restore();
      }
      // 4) Gentle asynchronous star shimmer + understated slow orbit on pinned stars.
      c.save();
      c.globalCompositeOperation='screen';
      for(const pt of meta.pts){
        const freq=.62+rand(pt.seed,1)*.95;
        const tw=.46+.54*(.5+.5*Math.sin(t*freq+rand(pt.seed,2)*tau));
        const r=(pt.pin?4.2:2.1)*(.82+.28*tw)*(hovered?1.12:1);
        const col=pt.pin?[255,244,218]:starPalette[pt.seed%starPalette.length];
        c.fillStyle=rgba(col,(pt.pin?.54:.38)*tw*hBoost);
        c.beginPath();c.arc(pt.x,pt.y,r,0,tau);c.fill();
        if(pt.pin){
          const tilt=(rand(pt.seed,201)-.5)*.9;
          c.save();c.translate(pt.x,pt.y);c.rotate(tilt);
          c.strokeStyle=rgba([210,235,255],.22*hBoost);c.lineWidth=.7;
          c.beginPath();if(c.ellipse)c.ellipse(0,0,14,6.5,0,0,tau);c.stroke();
          const ang=t*.55+pt.seed*.01;
          c.fillStyle=rgba([255,255,255],.82*hBoost);
          c.beginPath();c.arc(Math.cos(ang)*14,Math.sin(ang)*6.5,1.45,0,tau);c.fill();
          c.restore();
        }
      }
      c.restore();
    }else if(this.theme==='white'){
      const night=this.night;
      // 1) Wind-combed fBm cloud-mist veils drifting strictly ONE-WAY downwind over each miniature watercolor cloud.
      if(rich){
        const windAng=-.08,cs=Math.cos(windAng),sn=Math.sin(windAng);
        for(let i=0;i<Math.min(meta.groups.length,6);i++){
          const g=meta.groups[i];
          const phaseUnit=rand(g.seed,8);
          const rate=.165+rand(g.seed,9)*.04;
          for(let layer=0;layer<2;layer++){
            const u=((t*rate*strength*(1+.16*layer)+phaseUnit+layer*.5)%1+1)%1;
            const env=Math.pow(Math.sin(u*Math.PI),.52);
            if(env<.04)continue;
            const veil=this.cloudVeil(g.seed,layer,g.ink);
            const travel=Math.min(62,g.rx*1.10);
            const along=(u-.44)*travel;
            const across=(layer?-g.ry*.14:g.ry*.08)-Math.sin(u*Math.PI)*4;
            c.save();
            c.translate(g.x+along*cs-across*sn,g.y+along*sn+across*cs);
            c.rotate(windAng);
            c.globalAlpha=clamp(.88*env*hBoost);
            place(c,veil,0,0,g.rx*(2.82+.28*(u-.5)),g.ry*2.38);
            c.restore();
          }
        }
      }
      // 2) Calm light beads flowing slowly along miniature page edges.
      if(meta.edges&&meta.edges.length){
        for(let i=0;i<meta.edges.length;i++){
          const [ax,ay,bx,by,ink,dir]=meta.edges[i];
          const q=(t*(.13+(i%3)*.02)+i*.273)%1;
          const u=dir?q:(1-Math.cos(tau*q))/2;
          const px=ax+(bx-ax)*u,py=ay+(by-ay)*u;
          const rgb=hexRgb(ink);
          c.fillStyle=rgba(rgb,.24*hBoost);c.beginPath();c.arc(px,py,hovered?3.3:2.8,0,tau);c.fill();
          c.fillStyle=rgba(rgb,.72*hBoost);c.beginPath();c.arc(px,py,hovered?1.45:1.25,0,tau);c.fill();
        }
      }
      // 3) Slender cloud-vapor wisps drifting downwind across the thumbnail.
      c.lineCap='round';
      const baseRgb=meta.groups.length?hexRgb(meta.groups[0].ink):(night?[176,220,214]:[92,134,122]);
      for(let i=0;i<3;i++){
        const s=meta.seed^(i*9973);
        const per=7.2+rand(s,1)*3.6;
        const u=((t*strength+rand(s,2)*per)%per)/per;
        const env=Math.sin(u*Math.PI);
        if(env<.05)continue;
        const cx=w*(.10+.80*u),cy=h*(.22+.28*i);
        this.drawVaporWisp(c,cx,cy,86+rand(s,3)*38,5,-.08,t*.68+i*2.2,baseRgb,(night?.25:.22)*Math.pow(env,1.3)*hBoost,1.15);
      }
    }else if(this.theme==='ink'){
      // Slow, peaceful wet-ink wash breathing + calm ink beads inside each miniature card.
      if(rich){
        for(let i=0;i<Math.min(meta.groups.length,6);i++){
          const g=meta.groups[i];
          const hue=washColor(g.ink,this.night,.64);
          const odd=g.seed&1;
          const tile=this.tint(odd?'wash':'tide',hue);
          if(!tile)continue;
          const phase=(g.seed&65535)*Math.PI/32768;
          const breath=1+strength*(hovered?.12:.09)*Math.sin(t*.38+phase);
          const drift=Math.min(10,g.rx*.14)*strength*Math.sin(t*.28+phase);
          c.save();
          c.translate(g.x+drift,g.y+drift*.4);
          c.rotate(.22*Math.sin(t*.22+phase));
          c.globalAlpha=.20*hBoost;
          place(c,tile,0,0,g.rx*2.5*breath,g.ry*2.3*breath);
          c.restore();
        }
      }
      if(meta.edges&&meta.edges.length){
        for(let i=0;i<meta.edges.length;i++){
          const [ax,ay,bx,by,ink,dir]=meta.edges[i];
          const q=(t*(.12+(i%3)*.02)+i*.273)%1;
          const u=dir?q:(1-Math.cos(tau*q))/2;
          const px=ax+(bx-ax)*u,py=ay+(by-ay)*u;
          const rgb=hexRgb(ink);
          c.fillStyle=rgba(rgb,.22*hBoost);c.beginPath();c.arc(px,py,hovered?3.3:2.8,0,tau);c.fill();
          c.fillStyle=rgba(rgb,.66*hBoost);c.beginPath();c.arc(px,py,hovered?1.4:1.2,0,tau);c.fill();
        }
      }
    }
    c.restore();
  }
  // Subtle ambient motion around far-zoomed .mini.lite markers in Tab overview.
  atlasLite(c,x,y,seed,current,t,strength,hovered=false){
    if(strength<=0)return;
    const pulse=.5+.5*Math.sin(t*.8+(seed&1023)*.01),hBoost=hovered?1.38:1;
    c.save();
    if(this.theme==='space'&&this.night){
      c.globalCompositeOperation='screen';
      c.fillStyle=rgba(current?[246,204,132]:[176,216,255],(.16+.20*pulse)*hBoost);
      c.beginPath();c.arc(x,y+2,(4.5+pulse*3.2)*(hovered?1.2:1),0,tau);c.fill();
    }else if(this.theme==='white'){
      const col=current?[186,142,84]:[104,158,139];
      c.strokeStyle=rgba(col,.26*pulse*hBoost);
      c.lineWidth=hovered?1.35:1.05;
      c.beginPath();c.arc(x,y+1,8.5+pulse*5,-.5,.85);c.stroke();
    }else if(this.theme==='ink'){
      const col=current?[175,92,66]:[78,108,100];
      c.strokeStyle=rgba(col,.20*pulse*hBoost);
      c.lineWidth=hovered?1.35:1.05;
      c.beginPath();c.arc(x,y+1,8+pulse*4.5,0,tau);c.stroke();
    }
    c.restore();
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
      if(selected){
        c.save();
        c.strokeStyle='rgba(196,226,255,.22)';c.lineWidth=.8;
        c.beginPath();
        const a=radius*2.9,e=.126,b=a*Math.sqrt(1-e*e)*.51;
        if(c.ellipse)c.ellipse(-a*e,0,a,b,0,0,tau);
        c.stroke();
        c.restore();
        this.planet(c,t,seed,radius);
      }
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
