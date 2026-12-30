'use strict';
const Recovery=require('./recovery.cjs'),M=require('./model.cjs'),A=require('./appearance.cjs'),R=require('./render.cjs');
const Sound=require('./sound.cjs');
const S = require('./space.cjs'),
  F = require('./flow.cjs');
const { clamp, own, bounds, clone, clip, single, distinct } = S;
module.exports = async function mount(io) {
  const $ = id => document.getElementById(id),
    frame = $('frame') || (() => {
      const f = document.createElement('div');
      f.id = 'frame';
      document.body.prepend(f);
      return f;
    })(),
    stage = $('planes'),
    pageLayer = $('pageLayer'),
    atlas = $('atlas'),
    nodes = $('nodes'),
    wires = $('wires'),
    bar = $('bar'),
    hint = $('hint'),
    pop = $('float'),
    veil = $('shade'),
    writer = $('write'),
    rect = $('rectangle');
  const washes = $('water').getContext('2d'),
    lines = $('lines').getContext('2d');
  const icons = {
    sound:'M4 10v4m4-8v12m4-15v18m4-14v10m4-7v4',
    down: 'M5 9l7 7 7-7',
    pause:'M8 5v14M16 5v14',
    play:'M6 4l13 8-13 8z',
    help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 1-1 2M12 17h.01',
    plus: 'M5 12h14M12 5v14',
    minus: 'M5 12h14',
    search: 'M17 17l4 4M18 10.5a7.5 7.5 0 1 1 -15 0a7.5 7.5 0 1 1 15 0',
    undo: 'M8 4L3 9l5 5M3 9h11a6 6 0 0 1 0 12h-3',
    redo: 'M16 4l5 5-5 5M21 9H10a6 6 0 0 0 0 12h3',
    exp: 'M12 15V2m-5 5 5-5 5 5M4 12v6a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-6',
    more: 'M5 12h.1M12 12h.1M19 12h.1',
    hand: 'M7 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7q0 6-6 6-4 0-6-3l-4-6q0-3 4 1Z',
    select: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
    link: 'M8 13l3-3a4 4 0 1 1 6 6l-4 4a4 4 0 0 1-6-1 M16 11l-3 3a4 4 0 1 1-6-6l4-4a4 4 0 0 1 6 1',
    fit: 'M9 3H3v6M3 15v6h6m6 0h6v-6m0-6V3h-6M9 12a3 3 0 1 1 6 0a3 3 0 1 1-6 0',
    all: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    pen: 'M3 21l5-1 13-13-4-4L4 16zM14 6l4 4',
    back: 'M20 12H4m7-7-7 7 7 7',
    x: 'M6 6l12 12M18 6 6 18',
    group: 'M3 12Q0 5 9 4q7-5 10 2 7 4 1 10-1 7-9 4-9 2-8-8ZM8 12h.2m4-4h.2m3 6h.2',
    bookmark:'M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4z',
    settings:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0m6 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    clock:'M21 12a9 9 0 1 1-9-9a9 9 0 0 1 9 9M12 7v5l3 2',
    paint: 'M19 11Q23 14 18 15h-3q-3 0-1 4 0 4-6 1a9 9 0 1 1 11-9ZM7 10h.4m3-4h.4M15 8h.4',
    move: 'M3 13v6q0 2 2 2h14q2 0 2-2v-6M7 9l5-6 5 6m-5-6v13',
    check: 'M4 12l6 6L21 6',
    next: 'M9 5l7 7-7 7',
  };
  let host = io.demo ? 'web' : '',
    isMac = false,
    canFrame = false,
    maximized = false,
    maxBtn = null,
    composing = false,
    spacePan = false,
    readGesture = null,
    pendingRead = null, reading = null, readerState = null;

  window.addEventListener(
    'compositionstart',
    () => {
      composing = true;
    },
    true
  );
  window.addEventListener(
    'compositionend',
    () => {
      composing = false;
    },
    true
  );
  const inComposition = ev => composing || ev.isComposing || ev.keyCode === 229;

  const put = (parent, tag, cls = '', t = '') => {
    const v = document.createElement(tag);
    if (cls) v.className = cls;
    if (t) v.textContent = t;
    parent.appendChild(v);
    return v;
  };
  const div = (p, c, t) => put(p, 'div', c, t);
  function btn(p, txt, ic, fn, title, cls = '') {
    const b = put(p, 'button', cls);
    b.type = 'button';
    b.title = title || txt;
    b.setAttribute('aria-label', b.title);
    if (ic)
      b.innerHTML = `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${ic === 'more' ? 3.6 : 1.7}" stroke-linejoin="round" stroke-linecap="round"><path d="${icons[ic]}"/></svg>`;
    if (txt) put(b, 'span', '', txt);
    b.onclick = ev => {
      ev.stopPropagation();
      fn?.(b, ev);
    };
    return b;
  }
  const modLabel = key => (isMac ? '⌘ ' + key : 'Ctrl ' + key),
    modPlusLabel = key => (isMac ? '⌘ ' + key : 'Ctrl + ' + key),
    continueShortcut = () => (isMac ? '⌘ ⇧ Enter' : 'Ctrl + Shift + Enter');
  function continueBtn(p, fn, ic = '') {
    const b = btn(p, '接着写', ic, fn, '接着写 · ' + continueShortcut(), 'continue-btn');
    b.setAttribute('aria-label', '接着写');
    return b;
  }
  function syncMaxButton(state) {
    maximized = !!state;
    if (!maxBtn) return;
    const label = maximized ? '还原' : '最大化';
    maxBtn.title = label;
    maxBtn.setAttribute('aria-label', label);
    maxBtn.innerHTML = maximized
      ? '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.1"><path d="M3.5 3.5V2H10v6.5H8.5M2 3.5h6.5V10H2z"/></svg>'
      : '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.1"><rect x="2" y="2" width="8" height="8"/></svg>';
  }
  function syncFullscreen(state) {
    if (host !== 'macos') {
      delete document.body.dataset.fullscreen;
      return;
    }
    if (state) document.body.dataset.fullscreen = '1';
    else delete document.body.dataset.fullscreen;
  }
  function setupHost(platform) {
    host = io.demo ? 'web' : typeof platform === 'string' ? platform : '';
    canFrame = !io.demo && (host === 'windows' || host === 'macos') && typeof io.frameAction === 'function';
    const uaMac = /Mac|iPhone|iPad|iPod/i.test(
      (typeof navigator !== 'undefined' && (navigator.platform || navigator.userAgent)) || ''
    );
    isMac = host === 'macos' ? true : host === 'windows' ? false : uaMac;
    if (host) document.body.dataset.host = host;
    else delete document.body.dataset.host;
    if (isMac && host === 'web') document.body.dataset.mac = '1';
    else delete document.body.dataset.mac;
    delete document.body.dataset.fullscreen;

    frame.textContent = '';
    maxBtn = null;
    if (!canFrame) return;

    const dragBar = div(frame, 'frame-drag');
    let dragArm = null;
    dragBar.addEventListener('pointerdown', ev => {
      if (ev.button !== 0 || ev.target !== dragBar) return;
      dragArm = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, moved: false };
    });
    dragBar.addEventListener('pointermove', ev => {
      if (!dragArm || dragArm.id !== ev.pointerId || dragArm.moved) return;
      if (Math.hypot(ev.clientX - dragArm.x, ev.clientY - dragArm.y) >= 3) {
        dragArm.moved = true;
        dragArm = null;
        io.frameAction('drag').catch(() => {});
      }
    });
    const clearDrag = () => {
      dragArm = null;
    };
    dragBar.addEventListener('pointerup', clearDrag);
    dragBar.addEventListener('pointercancel', clearDrag);
    dragBar.addEventListener('dblclick', ev => {
      if (ev.target !== dragBar) return;
      dragArm = null;
      io.frameAction('toggle_maximize')
        .then(v => {
          if (host === 'windows') syncMaxButton(v);
        })
        .catch(() => {});
    });
    if (host === 'macos') {
      io.frameAction('is_fullscreen')
        .then(syncFullscreen)
        .catch(() => {});
    }
    if (host === 'windows') {
      const ctrls = div(frame, 'win-controls');
      const mkWin = (act, label, svg) => {
        const b = put(ctrls, 'button');
        b.type = 'button';
        b.dataset.window = act;
        b.title = label;
        b.setAttribute('aria-label', label);
        b.innerHTML = svg;
        b.onclick = ev => {
          ev.stopPropagation();
          io.frameAction(act)
            .then(v => {
              if (act === 'toggle_maximize') syncMaxButton(v);
            })
            .catch(() => {});
        };
        return b;
      };
      mkWin(
        'minimize',
        '最小化',
        '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.1"><path d="M1.5 6h9"/></svg>'
      );
      maxBtn = mkWin('toggle_maximize', '最大化', '');
      syncMaxButton(false);
      mkWin(
        'close',
        '关闭',
        '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.1"><path d="M2 2l8 8M10 2l-8 8"/></svg>'
      );
      io.frameAction('is_maximized')
        .then(syncMaxButton)
        .catch(() => {});
    }
  }

  const sep = p => div(p, 'sep'),
    row = p => div(p, 'row'),
    item = (p, t, fn, ic = '', note = '', cls = '') => {
      const b = btn(p, t, ic, fn, t, 'item ' + cls);
      if (note) put(b, 'small', '', note);
      return b;
    };
  let toastId;
  function say(t, ms = 2600) {
    $('toast').textContent = t;
    clearTimeout(toastId);
    toastId = setTimeout(() => ($('toast').textContent = ''), ms);
  }
  function field(p, ph, v = '', multi = false) {
    const i = put(p, multi ? 'textarea' : 'input');
    i.placeholder = ph;
    i.value = v;
    i.setAttribute('aria-label', ph);
    return i;
  }
  function onEnter(i, f) {
    i.onkeydown = e => {
      if (inComposition(e)) {
        e.stopPropagation();
        return;
      }
      if (!e.repeat && e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        f();
      }
    };
  }
  let cancelAppearance=null,stopAudition=null;
  function close() {
    if(reading)endReading();
    if(stopAudition){stopAudition();stopAudition=null}
    if(cancelAppearance){const cancel=cancelAppearance;cancelAppearance=null;cancel()}
    readerState = null;
    pop.textContent = '';
    veil.textContent = '';
    if (typeof wake === 'function' && typeof init !== 'undefined' && init) {
      if (world) wakeAtlas();
      else wake();
    }
  }
  let W = innerWidth,
    H = innerHeight;
  function placePop(b, w = 259) {
    pop.style.width = w + 'px';
    let {
      left: x,
      top: y,
      width: l,
      height: h,
    } = b.getBoundingClientRect ? b.getBoundingClientRect() : { left: b.x, top: b.y, width: 0, height: 0 };
    const pw = pop.offsetWidth,
      ph = pop.offsetHeight,
      minY = Math.ceil(($('top')?.getBoundingClientRect().bottom||49)+8);
    pop.style.left = clamp(x + l / 2 - pw / 2, 12, Math.max(12, W - pw - 12)) + 'px';
    pop.style.top = clamp(y + h + ph + 25 < H ? y + h + 9 : y - ph - 9, minY, Math.max(minY, H - ph - 12)) + 'px';
  }
  function modal(title, desc = '', wide = false) {
    close();
    const box = div(veil, 'glass' + (wide ? ' wide' : ''));
    put(box, 'h3', '', title);
    if (desc) put(box, 'p', '', desc);
    return box;
  }
  function actions(box, label, fn, danger = false) {
    const r = div(box, 'row end');
    btn(r, '取消', '', close);
    btn(r, label, '', fn, label, danger ? 'red' : 'primary');
  }
  function ask(title, desc, label, fn, danger = false) {
    const box = modal(title, desc);
    actions(
      box,
      label,
      () => {
        close();
        fn();
      },
      danger
    );
  }
  function nameOf(title, v, f, desc = '') {
    const box = modal(title, desc),
      i = field(box, '输入名称', v);
    const submit = () => {
      if (!i.value.trim() || Array.from(i.value.trim()).length > 80) return say('名称请写 1 至 80 个字');
      const value = i.value.trim();
      close();
      f(value);
    };
    actions(box, '确定', submit);
    onEnter(i, submit);
    i.select();
    i.focus();
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let init;
  try {
    init = await io.open();
    setupHost(init.platform || io.platform?.());
  } catch (e) {
    setupHost(io.platform?.());
    const box = modal('无法打开工作区', e.message);
    const r = div(box, 'row end');
    btn(r, '重试', '', () => location.reload());
    if(io.listBackups)btn(r,'查看自动备份','',()=>backupList(true),'只读查看，可另存 JSON');
    if(e.canRescue&&io.recoverText)btn(r,'另存全部原始文字','',()=>io.recoverText().catch(err=>say(err.message)),'将可读取的 Markdown 备份到工作区外');
    if (io.switchFolder) btn(r, '选择其他工作区', '', io.switchFolder, '选择其他工作区', 'primary');
    return;
  }
  let db = S.inspect(init.db),
    pid = S.page(db, init.page)?.id || db.pages[0].id;
  let lens=null,look=A.normalize(init.appearance),texKey='',washKey='';
  const effects=new Sound.Effects(require('./sound-data.cjs'),init.sound);
  effects.theme=look.theme;
  function cue(action){void effects.play(look.theme,action)}
  function activateSound(){
    if(!effects.unlocked||(effects.bedLevel&&effects.audible&&(!effects.bed||!effects.detail)))effects.activate();
  }
  window.addEventListener('pointerdown',activateSound,true);
  window.addEventListener('keydown',activateSound,true);
  window.addEventListener('pointerup',activateSound,true);
  const currents=new R.Currents($('currents'));
  const scene=new R.Scene($('atmosphere'),()=>{
    texKey=washKey='';background();invalidatePreviews();
    if(world)requestMap();else wake();
  });
  let stable=init.baseline||M.initial(db), ix=M.index(db), searchIndex=null;
  const validCam=v=>v&&Number.isFinite(v.x)&&Number.isFinite(v.y)&&v.z>=.01&&v.z<=4;
  const views=new Map(Object.entries(init.views?.pages||{}).filter(([id,v])=>ix.pages.has(id)&&validCam(v)));
  let worldCam=validCam(init.views?.atlas)?init.views.atlas:null, overviewSnap=null, viewTimer=0;
  const scrollModes = {
    pan: '触控板优先（双指平移，捏合或 ⌘ 滚轮缩放）',
    zoom: '滚轮优先（滚轮直接缩放，拖空白或按住空格平移）',
  };
  let writingMode=Object.hasOwn(F.modes,init.prefs?.mode)?init.prefs.mode:'auto';
  let scrollMode=init.prefs?.scroll==='zoom'||init.prefs?.scroll==='pan'?init.prefs.scroll:'pan';
  const savePrefs=()=>io.prefs?.({mode:writingMode,scroll:scrollMode});
  const seenAt=new Map(Object.entries(init.views?.read||{}).filter(([k,t])=>own(db.thoughts,k)&&Number.isSafeInteger(t)));
  function markRead(k){
    if(!k||!db.thoughts[k])return;
    seenAt.set(k,Date.now());
    const a=onPage.get(k);if(a?.star)a.star.gain=1;
    clearTimeout(viewTimer);viewTimer=setTimeout(saveViews,300);
  }
  const stashView=()=>{
    if(lens)return;
    if(!world&&pid&&validCam(cam)&&!edit) views.set(pid,{...cam});
    clearTimeout(viewTimer);
    viewTimer=setTimeout(saveViews,300);
  };
  function saveViews(){
    clearTimeout(viewTimer);viewTimer=0;
    io.views?.({read:Object.fromEntries([...seenAt].filter(([k])=>own(db.thoughts,k))),pages:Object.fromEntries([...views].filter(([id])=>ix.pages.has(id))),atlas:worldCam});
  }
  let cam = { x: 0, y: 0, z: 1 },
    goal = { ...cam },
    ratio = 1,
    normal = 1,
    zoomAnchor = null,
    pendingOverview = null;
  const pg = () => lens?.page||S.page(db, pid),
    gs = () => lens?[]:S.groups(db, pid),
    gr = id => S.group(db, id),
    ks = () => Object.keys(pg().xy);
  let route = [],
    chosen = [],
    clusters = [],
    tool = 'hand',
    source = '',
    world = false,
    marked = [],
    back = [],
    past = [],
    future = [],
    busy = null,
    edit = null,
    chain = null,
    lastTap = null,
    paused = false,
    lastPointer = null,
    over = '',
    overLine = '',
    hold = 0,
    report = init.note || '',
    status = init.status || '',
    bad = !!init.error,
    pathActive = false,
    pathNodes = new Set(),
    pathEdges = new Set();
  const allSelected = () => distinct([...chosen, ...clusters.flatMap(k => gr(k)?.ids || [])]);
  function clearPendingZoom() {
    pendingRead = null;
    pendingOverview = null;
    zoomAnchor = null;
  }
  function stats() {
    const v = $('bottom');
    v.textContent = '';
    put(v, 'i').style.background = bad ? '#ba674e' : '';
    const a = put(
      v,
      bad ? 'strong' : 'span',
      '',
      bad ? '保存异常' : status || (io.demo ? '离线原型' : '本地工作区')
    );
    a.title = report || '';
    if (bad) btn(v, '查看', '', () => issue());
    v.title=[report||a.textContent,world?db.pages.length+' 个页面':gs().length+' 篇笔记 · '+ks().length+' 个想法'].join('  ·  ');
    v.classList.toggle('error',!!bad);
    v.setAttribute('aria-label',v.title);
  }
  function issue() {
    const box = modal('保存状态', report || '请先下载数据副本。');
    const r = div(box, 'row');
    btn(r, '关闭', '', close);
    btn(r, '备份 JSON', '', backup);
    if (io.recover) btn(r, '处理冲突', '', () => io.recover());
  }
  function notify(s, m = '', b = false) {
    status = s;
    report = m;
    bad = b;
    stats();
  }
  function persist(immediate=false) {
    io.save(stable,pid,immediate);
  }
  function remember() {
    return { db: stable,pid,world,cam:{...cam},selection:chosen.slice(),route:route.slice() };
  }
  function resetPick() {
    route = [];
    chosen = [];
    clusters = [];
    tool = 'hand';
    source = '';
    marked = [];
    over = '';
    overLine = '';
    lastTap = null;
  }
  function restore(entry){
    const old=stable;stable=entry.db;db=M.initial(stable);pid=entry.pid;world=entry.world;
    ix=M.index(db);searchIndex=null;invalidatePreviews(M.affected(old,stable));
    resetPick();chosen=entry.selection||[];route=entry.route||[];
    cam={...entry.cam};goal={...cam};clearPendingZoom();refresh(false);
  }
  function commit(before,why,fitAfter=false,keepError=false){
    let next;
    try{S.inspect(db);next=M.snapshot(db,stable)}
    catch(e){
      db=M.initial(before.db);ix=M.index(db);pid=before.pid;world=before.world;
      if(!keepError){resetPick();refresh()}
      say('未更改 · '+e.message);return false;
    }
    if(next===stable){ix=M.index(db);refresh();return true}
    invalidatePreviews(M.affected(stable,next));
    stable=next;ix=M.index(db);searchIndex=null;
    past.push(before);if(past.length>80)past.shift();future=[];
    persist();refresh(fitAfter);
    if(why)say(why);return true;
  }
  function change(fn,why='',fitAfter=false,keepError=false){
    close();const b=remember();
    try{fn()}catch(e){
      db=M.initial(b.db);ix=M.index(db);pid=b.pid;world=b.world;
      if(!keepError){resetPick();refresh()}
      say(e.message);return false
    }
    return commit(b,why,fitAfter,keepError)
  }
  function history(redo=false){
    const a=redo?future:past,b=redo?past:future;
    if(!a.length)return;close();b.push(remember());restore(a.pop());persist();
    say(redo?'已重做':'已撤销');
  }
  function selected(k, add, group = false) {
    const was = group ? clusters : chosen;
    const next = add ? (was.includes(k) ? was.filter(v => v !== k) : [...was, k]) : [k];
    resetPick();
    if (group) clusters = next;
    else chosen = next;
    refresh();
  }
  function focusAt(k, z = 1.84) {
    clearPendingZoom();
    const [x, y] = pg().xy[k];
    goal = { x, y: y + 33, z: Math.max(z, goal.z) };
    wake();
  }
  function pushBack(entry) {
    back.push(entry);
    if (back.length > 60) back.shift();
  }
  function go(id,k,rememberPath=true){
    if(lens)exitLens();
    if(!ix.pages.has(id))return;
    close();clearPendingZoom();
    if(world&&!k&&id===pid){overview();return}
    if(!world)stashView();
    if(rememberPath&&(pid!==id||k)){
      const old=world&&overviewSnap?overviewSnap:{pid,k:chosen[0],route:route.slice(),cam:{...cam}};
      pushBack({...old,cam:{...old.cam}})
    }
    const changePage=id!==pid,fromAtlas=world;
    world=false;pid=id;overviewSnap=null;resetPick();
    if(k&&own(pg().xy,k))chosen=[k];
    const saved=views.get(id);
    if(changePage&&saved)cam=goal={...saved};
    refresh(changePage&&!saved);
    if(chosen.length)focusAt(k);
    io.page?.(id);
    if(changePage||fromAtlas)cue('travel');
  }
  function previous() {
    clearPendingZoom();
    while (back.length) {
      const b = back.pop();
      if (S.page(db, b.pid)) {
        const moved=world||pid!==b.pid;
        const nextRoute = Array.isArray(b.route) ? b.route.slice() : [];
        world = false;
        pid = b.pid;
        resetPick();
        if (b.k && own(pg().xy, b.k)) chosen = [b.k];
        cam = { ...b.cam };
        goal = { ...b.cam };
        route = isValidRoute(nextRoute) ? nextRoute : [];
        refresh(false);
        io.page?.(b.pid);
        if(moved)cue('travel');
        break;
      }
    }
  }
  function overview(){
    if(lens){exitLens();return}
    close();clearPendingZoom();over=overLine='';marked=[];
    if(!world){
      stashView();
      overviewSnap={pid,cam:{...cam},k:chosen[0],chosen:chosen.slice(),clusters:clusters.slice(),route:route.slice()};
      world=true;refresh(true);
    }else{
      world=false;const snap=overviewSnap;overviewSnap=null;
      if(snap&&snap.pid===pid){
        cam={...snap.cam};goal={...cam};chosen=snap.chosen.slice();clusters=snap.clusters.slice();route=snap.route.slice();
        refresh(false);
      }else{resetPick();if(views.has(pid))cam=goal={...views.get(pid)};refresh(!views.has(pid))}
    }
    cue('travel');
  }
  function enterOverviewFromWheel(){
    if(world)return;
    const origin=pendingOverview?.origin||lastReadable||{...cam};
    overview();overviewSnap.cam={...origin};views.set(pid,{...origin});wheelEntry=performance.now();
  }
  function newPage() {
    nameOf('新建页面', '', title =>
      change(
        () => {
          const p = S.empty(title);
          db.pages.push(p);
          pid = p.id;
          world = false;
          resetPick();
        },
        '已创建页面',
        true
      ) && cue('travel')
    );
  }
  function renamePage(p) {
    nameOf('页面名称', p.title, v => change(() => (p.title = v)));
  }
  function pickPage(b) {
    close();
    if(world)div(pop,'cap','前往页面');
    item(pop, '新建页面', newPage, 'plus', modLabel('N'));
    put(pop, 'hr');
    for (const p of db.pages)
      item(pop, p.title, () => go(p.id), p.id === pid ? 'check' : '', Object.keys(p.xy).length + ' 想法');
    put(pop, 'hr');
    item(pop, '重命名当前页', () => renamePage(pg()), 'pen');
    if (db.pages.length > 1) item(pop, '合并页面…', () => mergeMenu(b), 'group');
    if (!ks().length && db.pages.length > 1)
      item(
        pop,
        '移除空白页',
        () =>
          ask(
            '移除空白页',
            pg().title+' · 此页的空间书签也会移除。',
            '移除',
            () =>
              change(
                () => {
                  db.pages = db.pages.filter(p => p.id !== pid);
                  if(db.bookmarks)db.bookmarks=db.bookmarks.filter(m=>m.page!==pid);
                  pid = db.pages[0].id;
                  resetPick();
                },
                '',
                true
              ),
            true
          ),
        'x'
      );
    placePop(b, 278);
  }
  function markToggle(a, k) {
    if (a.includes(k)) a.splice(a.indexOf(k), 1);
    else a.push(k);
  }
  function mergeMenu(b, arr = marked.slice()) {
    close();
    if (arr.length < 1) arr.push(pid);
    div(pop, 'cap', '按选择顺序并入第一页');
    for (const p of db.pages)
      item(
        pop,
        p.title,
        () => {
          markToggle(arr, p.id);
          mergeMenu(b, arr);
        },
        arr.includes(p.id) ? 'check' : '',
        arr[0] === p.id ? '保留此页' : '',
        arr.includes(p.id) ? 'on' : ''
      );
    const r = div(pop, 'end');
    btn(r, '预览合并', '', () => mergePreview(arr), '预览合并', 'primary').disabled = arr.length < 2;
    placePop(b, 312);
  }
  function preview(db2, pages, title, label, fn) {
    const msg = pages
      .map(
        p => p.title + '　' + S.groups(db2, p.id).length + ' 篇笔记 · ' + Object.keys(p.xy).length + ' 个想法'
      )
      .join('\n');
    const box = modal(title, msg + '\n\n共享文字只存一份，所有联系保留。可一次撤销。', true);
    const ca = put(box, 'canvas');
    ca.width = 1080;
    ca.height = 265;
    ca.style.width = '100%';
    const c = ca.getContext('2d'),
      n = Math.min(4, pages.length);
    pages.slice(0, n).forEach((p, i) => mini(c, p, ((i + 0.5) * 1080) / n, 129, 1000 / n, 230, db2));
    if (pages.length > 4) put(box, 'p', '', '预览图仅展示前四页。');
    actions(box, label, () => {
      close();
      fn();
    });
  }
  function applyPreview(test, dest, msg) {
    change(
      () => {
        db = test;
        pid = dest;
        world = false;
        resetPick();
      },
      msg,
      true
    );
  }
  function mergePreview(ids) {
    const test = clone(db),
      [dest, ...rest] = ids;
    S.combine(test, dest, rest);
    preview(test, [S.page(test, dest)], '合并 ' + ids.length + ' 个页面', '合并并移除来源页', () =>
      applyPreview(test, dest, '合并完成 · ' + modLabel('Z') + ' 撤销')
    );
  }
  function splitMenu(b, ids = clusters.slice()) {
    close();
    if (!ids.length) {
      say('请先选择笔记');
      return;
    }
    div(pop, 'cap', '移动 ' + ids.length + ' 篇笔记到…');
    item(
      pop,
      '一张新页面',
      () =>
        nameOf('新页面名称', ids.length === 1 ? gr(ids[0]).title : '', name => splitPreview(ids, '', name)),
      'plus'
    );
    if (ids.length > 1) item(pop, '每篇各建一页', () => splitPreview(ids, '', '', true), 'all');
    for (const p of db.pages) if (p.id !== pid) item(pop, p.title, () => splitPreview(ids, p.id), 'move');
    placePop(b, 280);
  }
  function splitPreview(ids, dest, name = '', each = false) {
    const test = clone(db),
      newPages = [];
    for (const part of each ? ids.map(id => [id]) : [ids]) {
      const next = dest ? S.page(test, dest) : S.empty(each ? gr(part[0]).title : name);
      if (!dest) test.pages.push(next);
      S.transfer(test, pid, next.id, part);
      newPages.push(next);
    }
    preview(test, [S.page(test, pid), ...newPages], '移动后 · 原页与目标页', '确认移动', () =>
      applyPreview(test, newPages[0].id, '移动完成 · ' + modLabel('Z') + ' 撤销')
    );
  }
  function groupSettings(b, g) {
    close();
    div(pop, 'cap', g.title + (look.theme==='space'?' · 群落与星云同色':' · 群落色'));
    const r = row(pop);
    const used=new Set(gs().filter(q=>q.id!==g.id).map(q=>q.ink.toLowerCase()));
    for (const [title, h] of S.palette) {
      const v = btn(
        r,
        '',
        '',
        () => change(() => (g.ink = h)),
        used.has(h)?title+' · 本页已用':title,
        'swatch' + (g.ink.toLowerCase() === h ? ' picked' : '') + (used.has(h)?' in-use':'')
      );
      v.style.background = h;
    }
    const custom = row(pop),
      color = put(custom, 'input');
    color.type = 'color';
    color.setAttribute('aria-label','自选群落颜色');
    color.value = g.ink.toLowerCase();
    color.onchange = () => change(() => (g.ink = color.value));
    put(custom, 'span', '', '自选颜色');
    if(used.has(g.ink.toLowerCase()))btn(custom,'选个未用色','',()=>change(()=>{
      g.ink=S.inksFor(db,pid,g.ids);
    }),'为本组换一个本页未用过的颜色','unused-ink');
    put(pop, 'hr');
    item(pop, look.theme==='space' ? (g.wash?'隐藏星云':'显示星云') : (g.wash ? '关闭底色' : '显示底色'), () => change(() => (g.wash = !g.wash)), 'paint');
    item(pop, '重命名笔记', () => nameOf('笔记名称', g.title, t => change(() => (g.title = t))), 'pen');
    item(
      pop,
      '只解散群落，保留文字',
      () =>
        ask('解散群落', g.title + ' 内的想法和联系会保留。', '解散', () =>
          change(() => {
            S.detach(db, g, g.ids.slice());
            resetPick();
          }, '已解散')
        ),
      'x'
    );
    placePop(b, 242);
  }
  function makeGroup() {
    const ids = allSelected();
    if (!ids.length) return;
    nameOf(
      '把 ' + ids.length + ' 个想法组成笔记',
      '',
      title =>
        change(() => {
          const g = S.makeGroup(db, pid, ids, title);
          resetPick();
          clusters = [g.id];
        }, '已组成笔记') && cue('link'),
      '可以同时属于多篇笔记，文字只写一次。'
    );
  }
  function memberships(b) {
    const ids = chosen.slice();
    close();
    item(pop, '新建笔记', makeGroup, 'plus');
    if (gs().length) div(pop, 'cap', '点击加入，已全部加入时点击移出');
    for (const g of gs()) {
      const n = ids.filter(k => g.ids.includes(k)).length,
        all = n === ids.length;
      item(
        pop,
        g.title,
        () =>
          change(
            () => {
              if (all) S.detach(db, g, ids);
              else S.attach(db, g, ids);
              chosen = ids.filter(k => own(pg().xy, k));
            },
            all ? '已移出' : '已加入'
          ),
        all ? 'check' : '',
        n + '/' + ids.length
      );
    }
    if (ids.every(k => !db.thoughts[k].home)) {
      put(pop, 'hr');
      item(
        pop,
        '移至新页',
        () =>
          nameOf('新页面名称', '', name => {
            const t = clone(db),
              p = S.empty(name);
            t.pages.push(p);
            S.transfer(t, pid, p.id, [], ids);
            preview(t, [S.page(t, pid), p], '移动散记', '移至新页', () => applyPreview(t, p.id, '已移动'));
          }),
        'move'
      );
      for (const p of db.pages)
        if (p.id !== pid)
          item(
            pop,
            '移至「' + p.title + '」',
            () => {
              const t = clone(db);
              S.transfer(t, pid, p.id, [], ids);
              preview(t, [S.page(t, pid), S.page(t, p.id)], '移动散记', '确认移动', () =>
                applyPreview(t, p.id, '已移动')
              );
            },
            'move'
          );
    }
    placePop(b, 294);
  }
  function remove() {
    const ids = chosen.slice(),
      n = db.edges.filter(e => ids.includes(e.a) || ids.includes(e.b)).length;
    ask(
      '从所有页面删除',
      '将 ' + ids.length + ' 个想法、全部引用和旧版本移到回收站，涉及 ' + n + ' 条联系。保留最近 50 次删除。',
      '删除',
      () =>
        change(() => {
          Recovery.take(db,ids);
          resetPick();
        }, '已删除 · ' + modLabel('Z') + ' 撤销'),
      true
    );
  }
  function first(k, n = 20) {
    return clip(db.thoughts[k].alias||single(db.thoughts[k].body), n);
  }
  function connections(k) {
    return (ix.adjacent.get(k)||[])
      .map(e => ({
        e,
        t: e.a === k ? e.b : e.a,
        op: e.dir === 2 ? '↔' : !e.dir ? '—' : k === e.a ? '→' : '←',
      }));
  }
  function there(k) {
    return own(pg().xy, k) ? pg() : db.pages.find(p => own(p.xy, k));
  }
  function isValidRoute(r) {
    if (!Array.isArray(r) || r.length < 2) return false;
    for (let i = 0; i < r.length; i++) {
      const id = r[i];
      if (!db.thoughts[id] || !there(id)) return false;
      if (i > 0 && !F.describeStep(db, r[i - 1], id)) return false;
    }
    return true;
  }
  function rebuildPathIndex() {
    pathNodes = new Set();
    pathEdges = new Set();
    pathActive = !world && !edit && isValidRoute(route);
    if (!pathActive) return;
    const curXY = pg().xy;
    for (let i = 0; i < route.length; i++) {
      if (own(curXY, route[i])) pathNodes.add(route[i]);
    }
    const pairMap = new Map();
    for (let i = 0; i < db.edges.length; i++) {
      const e = db.edges[i];
      if (own(curXY, e.a) && own(curXY, e.b)) {
        pairMap.set(e.a + '\0' + e.b, e.id);
        pairMap.set(e.b + '\0' + e.a, e.id);
      }
    }
    for (let i = 1; i < route.length; i++) {
      const eid = pairMap.get(route[i - 1] + '\0' + route[i]);
      if (eid) pathEdges.add(eid);
    }
  }
  function follow(k) {
    const p = there(k);
    if (!p) return;
    const origin = chosen[0] || (route.length ? route[route.length - 1] : '');
    const base = isValidRoute(route) ? route : [];
    const nextRoute = origin ? F.advance(base, origin, k) : [k];
    go(p.id, k);
    route = nextRoute.length >= 2 ? nextRoute : [];
    rebuildPathIndex();
    toolbar();
    redrawNow();
  }
  function jumpToRouteIndex(idx) {
    if (!isValidRoute(route) || idx < 0 || idx >= route.length) return;
    const target = route[idx],
      p = there(target);
    if (!p) return;
    const truncated = route.slice(0, idx + 1);
    pushBack({ pid, k: chosen[0], route: route.slice(), cam: { ...cam } });
    clearPendingZoom();
    const diffPage = p.id !== pid || world;
    world = false;
    pid = p.id;
    resetPick();
    chosen = [target];
    route = truncated.length >= 2 ? truncated : [];
    refresh(diffPage);
    focusAt(target, Math.max(1.02, cam.z));
    if (diffPage) io.page?.(p.id);
  }
  function closePathReader() {
    if (!readerState) {
      close();
      return;
    }
    const snap = readerState;
    readerState = null;
    veil.textContent = '';
    if (S.page(db, snap.pid)) pid = snap.pid;
    chosen = snap.chosen.filter(k => own(pg().xy, k));
    route = isValidRoute(snap.route) ? snap.route : [];
    cam = { ...snap.cam };
    goal = { ...snap.goal };
    rebuildPathIndex();
    toolbar();
    redrawNow();
    const readBtn = $('trail')?.querySelector('[data-read-path]');
    if (readBtn) readBtn.focus();
    else if (snap.focus && document.contains(snap.focus)) snap.focus.focus();
  }
  function openPathReader() {
    if (!isValidRoute(route) || edit || world) return;
    const steps = route.slice();
    const saved = {
      pid,
      chosen: chosen.slice(),
      route: steps.slice(),
      cam: { ...cam },
      goal: { ...goal },
      focus: document.activeElement,
      index: 0,
      steps,
      articles: [],
      prevBtn: null,
      nextBtn: null,
      counter: null,
      stream: null,
      setStep: null,
    };
    close();
    readerState = saved;

    const sheet = div(veil, 'glass');
    sheet.id = 'pathReader';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', '这条思路');

    const head = div(sheet, 'reader-head');
    put(head, 'h3', '', '这条思路');
    const meta = div(head, 'reader-meta');
    put(meta, 'span', 'reader-count', steps.length + ' 个想法');
    const closeBtn = btn(meta, '关闭', '', closePathReader, '关闭');

    const stream = div(sheet, 'reader-stream');
    stream.tabIndex = 0;
    stream.setAttribute('aria-label', '思路正文');
    saved.stream = stream;

    for (let i = 0; i < steps.length; i++) {
      const k = steps[i],
        p = there(k);
      const art = put(stream, 'article');
      art.dataset.step = k;
      if (p) put(art, 'div', 'reader-page', p.title);
      put(art, 'div', 'reader-body', db.thoughts[k].body);
      saved.articles.push(art);

      if (i < steps.length - 1) {
        const step = F.describeStep(db, k, steps[i + 1]);
        if (step) {
          const edgeBlock = div(stream, 'reader-edge');
          put(edgeBlock, 'div', 'reader-arrow', step.word ? step.arrow + ' ' + step.word : step.arrow);
          if (step.why && step.why.trim()) {
            put(edgeBlock, 'div', 'reader-why', step.why);
          }
        }
      }
    }

    const foot = div(sheet, 'reader-foot');
    const counter = put(foot, 'span', 'reader-step', '');
    const nav = div(foot, 'reader-nav');
    const prevBtn = btn(nav, '上一念', '', () => saved.setStep(saved.index - 1, true), '上一念');
    const nextBtn = btn(nav, '下一念', '', () => saved.setStep(saved.index + 1, true), '下一念');
    saved.prevBtn = prevBtn;
    saved.nextBtn = nextBtn;
    saved.counter = counter;

    let ignoreScrollSync = false;
    saved.setStep = (idx, scroll) => {
      const clamped = clamp(idx, 0, steps.length - 1);
      saved.index = clamped;
      for (let i = 0; i < saved.articles.length; i++) {
        saved.articles[i].classList.toggle('current', i === clamped);
      }
      counter.textContent = clamped + 1 + ' / ' + steps.length;
      prevBtn.disabled = clamped === 0;
      nextBtn.disabled = clamped === steps.length - 1;
      if (scroll && saved.articles[clamped]) {
        ignoreScrollSync = true;
        const targetEl = saved.articles[clamped];
        stream.scrollTop = Math.max(0, targetEl.offsetTop - stream.offsetTop - 4);
        requestAnimationFrame(() => {
          ignoreScrollSync = false;
        });
      }
    };

    stream.addEventListener('scroll', () => {
      if (ignoreScrollSync || !readerState) return;
      const top = stream.scrollTop + stream.offsetTop + 28;
      let cur = 0;
      for (let i = 0; i < saved.articles.length; i++) {
        if (saved.articles[i].offsetTop <= top) cur = i;
        else break;
      }
      if (cur !== saved.index) saved.setStep(cur, false);
    });

    saved.setStep(0, false);
    stream.scrollTop = 0;
    stream.focus();
    closeBtn.dataset.readerClose = '';
  }
  function fitTrailLayout() {
    const box = $('trail');
    if (!box || !box.children.length) return;
    box.classList.remove('below');
    box.style.top = '';
    const tRect = $('top')?.getBoundingClientRect(),
      rRect = $('right')?.getBoundingClientRect(),
      trRect = box.getBoundingClientRect();
    if (!tRect || !rRect || !trRect.width) return;
    const sameRow = trRect.top < Math.max(tRect.bottom, rRect.bottom) + 4;
    if (sameRow && (trRect.left < tRect.right + 10 || trRect.right > rRect.left - 10)) {
      box.classList.add('below');
      box.style.top = Math.ceil(Math.max(tRect.bottom, rRect.bottom) + 8) + 'px';
    }
  }
  function trail() {
    const box = $('trail');
    box.textContent = '';
    box.classList.remove('below');
    box.style.top = '';
    if (edit || world || !isValidRoute(route)) return;
    const recent = route.slice(-3),
      offset = route.length - recent.length;
    if (offset > 0) put(box, 'small', 'ellipsis', '…');
    for (let j = 0; j < recent.length; j++) {
      const k = recent[j],
        fullIdx = offset + j;
      if (j) {
        const step = F.describeStep(db, recent[j - 1], k);
        if (!step) {
          box.textContent = '';
          return;
        }
        put(box, 'small', '', (step.word ? clip(step.word, 6) + ' ' : '') + step.arrow);
      }
      const b = btn(box, first(k, 8), '', () => jumpToRouteIndex(fullIdx), first(k, 36));
      if (j === recent.length - 1) b.disabled = true;
    }
    const readBtn = btn(box, '读这条思路', '', openPathReader, '读这条思路');
    readBtn.dataset.readPath = '';
    fitTrailLayout();
  }
  function routes(b, k) {
    close();
    div(pop, 'cap', '已有联系 · ' + first(k, 15));
    for (const { e, t, op } of connections(k)) {
      const r = row(pop),
        p = there(t);
      const j = btn(
        r,
        op + ' ' + (e.word || '联系') + '　' + first(t, 13),
        '',
        () => follow(t),
        db.thoughts[t].body,
        'item'
      );
      j.style.width = 'calc(100% - 48px)';
      btn(r, '', 'pen', () => edgeEdit(e, b), '编辑联系');
      if (p.id !== pid) div(pop, 'cap', '↗ ' + p.title);
    }
    if (!connections(k).length) div(pop, 'cap', '还没有联系，想法可以独立保留。');
    put(pop, 'hr');
    item(pop, '连接到其他页面…', () => search(k), 'link');
    placePop(b, 376);
  }
  function startLink(k) {
    close();
    resetPick();
    source = k;
    chosen = [k];
    tool = 'link';
    refresh();
  }
  function connect(a, b, anchor) {
    if (a === b) {
      say('请选另一个想法');
      return;
    }
    const existing = db.edges.find(e => (e.a === a && e.b === b) || (e.a === b && e.b === a));
    if (existing) {
      selected(a);
      edgeEdit(existing, anchor);
      return;
    }
    const e=S.link(a,b);
    resetPick();chosen=[a];refresh();edgeEdit(e,anchor,true);
  }
  function edgeEdit(e, anchor,isNew=false) {
    close();
    const d = clone(e),
      head = div(pop, 'cap'),
      v = field(pop, '关系词，可留空', e.word);
    const dirs = row(pop),
      styles = row(pop),
      inks = row(pop),
      w = field(pop, '为什么关联？可留空', e.why, true);
    w.rows = 2;
    const apply = () => {
      d.word = v.value.trim();
      d.why = w.value;
      if ([...d.word].length > 80) return say('关系词最多 80 字');
      const ok=change(()=>{if(isNew)db.edges.push(d);else Object.assign(e,d)},isNew?'已连接':'已保存联系');
      if(ok&&isNew)cue('link');
    };
    function draw() {
      head.textContent = first(d.a, 10) + ' ' + ['—', '→', '↔'][d.dir] + ' ' + first(d.b, 10);
      dirs.textContent = styles.textContent = inks.textContent = '';
      ['无向', '单向', '双向'].forEach((t, i) =>
        btn(
          dirs,
          t,
          '',
          () => {
            d.dir = i;
            draw();
          },
          t,
          d.dir === i ? 'on' : ''
        )
      );
      btn(dirs, '反向', '', () => {
        [d.a, d.b] = [d.b, d.a];
        d.dir = 1;
        draw();
      });
      btn(styles, d.dash ? '虚线' : '实线', '', () => {
        d.dash = !d.dash;
        draw();
      });
      ['细', '中', '粗'].forEach((t, i) =>
        btn(
          styles,
          t,
          '',
          () => {
            d.width = i + 1;
            draw();
          },
          t,
          d.width === i + 1 ? 'on' : ''
        )
      );
      const i = put(inks, 'input');
      i.type = 'color';
      i.value = d.tint || '#669888';
      i.onchange = () => (d.tint = i.value);
      btn(
        inks,
        '随群落',
        '',
        () => {
          d.tint = '';
          draw();
        },
        '随群落',
        !d.tint ? 'on' : ''
      );
    }
    draw();
    const r = row(pop);
    if(!isNew)btn(
      r,
      '断开',
      '',
      () => change(() => (db.edges = db.edges.filter(x => x !== e)), '已断开 · 可撤销'),
      '断开',
      'red'
    );
    btn(r, '取消', '', close);
    btn(r, '完成', '', apply, '完成', 'primary');
    placePop(anchor || { x: W / 2, y: H / 2 }, 322);
    onEnter(v, apply);
    v.select();
    v.focus();
  }
  function search(from = '') {
    close();
    const box = modal(from ? '连接到…' : '搜索思想、笔记与页面', '', true),
      i = field(box, from?'搜索想法':'搜索别名、正文、关系词或关联理由'),
      r = div(box, '');
    r.style.cssText = 'max-height:48vh;overflow:auto;margin-top:12px';
    const index=searchIndex||(searchIndex=M.queryIndex(db));
    const run=()=>{
      r.textContent='';
      const q=i.value.trim().toLowerCase();let limit=0,more=false;
      for(const x of index.rows){
        if(from&&(x.kind!=='note'||from===x.key))continue;
        if(q&&!x.hay.includes(q))continue;
        if(limit++>=60){more=true;break}
        const p=index.p.get(x.page);
        if(x.kind==='page')item(r,x.title,()=>go(x.page),'all','页面');
        else if(x.kind==='group')item(r,x.title,()=>{go(x.page);selected(x.key,false,true);centerGroup(gr(x.key))},'group',p);
        else if(x.kind==='note'){
          const start=Math.max(0,x.hay.indexOf(q)-10);
          item(r,(start?'…':'')+clip(single(x.title.slice(start)),35),()=>from?connect(from,x.key,{x:W/2,y:H/2}):go(x.page,x.key),from?'link':'next',p);
        }else if(q){
          const e=db.edges.find(e=>e.id===x.key);
          item(r,clip(x.title+' · '+single(x.body),26),()=>{go(there(e.a).id,e.a);follow(e.b)},'link',first(e.a,7)+' → '+first(e.b,7))
        }else limit--;
      }
      if(!r.children.length)div(r,'cap','没有找到相关内容');
      else if(more)div(r,'cap','仅显示前 60 项，请补充关键词。');
    };
    i.oninput = run;
    run();
    onEnter(i, () => r.querySelector('button')?.click());
    i.focus();
  }
  async function backup() {
    if(!io.backup){say('离线预览不导出，请在桌面版备份。');return}
    try{if(await io.backup(stable))say('备份已写入并校验')}catch(e){say(e.message,5400)}
  }
  function trashList(){
    const box=modal('回收站','本地保留最近 50 次删除。恢复时会一并找回原位置、引用、旧版本和仍可连接的关系。',true);
    const rows=db.trash||[];
    if(!rows.length)div(box,'cap','没有已删除的想法');
    const list=div(box,'restoreList');
    for(const [i,r]of rows.entries()){
      const arr=Object.values(r.fragment.thoughts),n=arr[0];
      item(list,clip(n.alias||single(n.body),25),()=>{
        const detail=modal('恢复 '+arr.length+' 个想法',timeLabel(r.at)+'　·　'+r.fragment.pages.map(p=>p.title).join('、'),true);
        const body=div(detail,'passage focusBody');
        for(const note of arr)div(body,'deletedNote',note.body);
        const controls=div(detail,'row end');
        btn(controls,'返回','',trashList);
        btn(controls,'恢复到原页','',()=>change(()=>{
          const dest=Recovery.restore(db,i);
          world=false;pid=dest;resetPick();chosen=[Object.keys(r.fragment.pages[0].xy)[0]];
        },'已恢复 · '+modLabel('Z')+' 撤销',true),'恢复到原页','primary');
      },'undo',arr.length+' 条 · '+timeLabel(r.at));
    }
    btn(div(box,'row end'),'关闭','',close);
  }
  async function backupList(rescue=false){
    const backToList=()=>backupList(rescue);
    const box=modal('自动备份',rescue?'当前工作区未打开。可校验旧版本并将可读的内容另存为 JSON。':'保留最近 10 次成功保存前的工作区。可查看并追加副本，现有笔记不会被替换。',true);
    const status=div(box,'cap','正在读取记录…'),list=div(box,'restoreList');
    btn(div(box,'row end'),rescue?'返回启动页':'关闭','',rescue?()=>location.reload():close);
    try{
      const rows=await io.listBackups();
      if(!rows||!veil.contains(box))return;
      status.textContent=rows.length?'选择要查看的保存时间':'暂无自动备份';
      for(const r of rows)item(list,timeLabel(r.at),async()=>{
        const info=modal('校验备份',timeLabel(r.at)+' · 正在读取这份副本…',true);
        try{
          const d=await io.readBackup(r.id);
          if(!veil.contains(info))return;
          const detail=modal('备份预览',timeLabel(r.at)+' · '+d.pages.length+' 页，'+Object.keys(d.thoughts).length+' 条思想',true);
          const preview=div(detail,'restoreList');
          for(const p of d.pages)div(preview,'edition',p.title+'　·　'+Object.keys(p.xy).length+' 条');
          const actions=div(detail,'row end');
          btn(actions,'返回','',backToList);
          btn(actions,'另存 JSON','',async()=>{try{if(await io.backup(d))say('副本已写入并校验')}catch(e){say(e.message)}});
          if(!rescue)btn(actions,'追加副本','',()=>{try{io.appendCopy(d)}catch(e){say(e.message)}},'追加副本','primary');
        }catch(e){if(veil.contains(info)){info.textContent='';div(info,'passage',e.message);btn(div(info,'row end'),'返回','',backToList)}}
      },'clock','查看');
    }catch(e){status.textContent=e.message}
  }
  function showMD(opt) {
    let md;
    try {
      md = S.markdown(db, opt);
    } catch (e) {
      say(e.message);
      return;
    }
    const name =
      (opt.all ? '全部页面' : opt.ids ? '所选想法' : opt.group ? gr(opt.group).title : pg().title).replace(
        /[\\/:*?"<>|]/g,
        '_'
      ) + '.md';
    const box = modal('导出 Markdown', '只包含范围内的文字和两端都在其中的联系。', true),
      v = field(box, '导出预览', md, true);
    v.readOnly = true;
    const r = div(box, 'row end');
    btn(r, '关闭', '', close);
    btn(r, '复制全文', '', async () => {
      try {
        await navigator.clipboard.writeText(md);
        say('已复制，可直接粘给 AI');
      } catch (_) {
        v.focus();
        v.select();
        say(document.execCommand('copy') ? '已复制' : '已全选 · ' + modLabel('C') + ' 复制');
      }
    });
    btn(
      r,
      '保存 .md',
      'exp',
      () =>
        io
          .download(name, md, 'text/markdown')
          .then(ok => {
            if (ok !== false) say('已交给系统保存');
          })
          .catch(e => say(e.message)),
      '保存 Markdown',
      'primary'
    );
  }
  function exportMenu(b) {
    close();
    div(pop, 'cap', '导出为 Markdown');
    const ids = allSelected();
    if (ids.length)
      item(
        pop,
        clusters.length === 1 ? '所选笔记' : '所选想法',
        () => showMD(clusters.length === 1 ? { page: pid, group: clusters[0] } : { page: pid, ids }),
        'check',
        ids.length + ' 段'
      );
    item(pop, '当前页面', () => showMD({ page: pid }), 'exp', pg().title.slice(0, 8));
    item(pop, '全部页面', () => showMD({ all: true }), 'all');
    put(pop, 'hr');
    item(
      pop,
      '备份空间 JSON',
      () => {
        close();
        backup();
      },
      'exp'
    );
    item(pop,'回收站',trashList,'undo',db.trash?.length?db.trash.length+' 次删除':'');
    if(io.listBackups)item(pop,'自动备份',()=>backupList(false),'clock');
    placePop(b, 274);
  }
  function guide() {
    const box = modal('在漫游里写笔记', '', true);
    for (const [a, b] of [
      [
        '写',
        '双击空白写想法。双击文字原地编辑，回车换行，' +
          modPlusLabel('Enter') +
          ' 收笔，' +
          continueShortcut() +
          ' 接着写。',
      ],
      ['聚焦','选中想法按 F 或点击底部「聚焦」。可切换一至三层跨页联系。按 Esc 返回。'],
      ['书签',modPlusLabel('D')+' 打开空间书签。页面和全局视角都可以保存。'],
      ['引用','选中想法，点底部「更多操作」设置别名、管理多视图引用、查看时间回溯。移除引用只影响一页，删除会影响所有页面。'],
      ['外观','右上角「更多 → 设置 → 外观」可调整字体、颜色、透明度和动态强度。'],
      ['音效','在「更多 → 设置 → 音效」试听各主题、调节音量或关闭声音。音效跟随当前外观。'],
      [
        '看',
        isMac
          ? '触控板双指滑动漫游，双指捏合（或 ⌘ 滚轮）缩放；按住空格可随时拖动。按 0 看全页，悬停圆点预览。对准想法放大到 360% 阅读全文，按 Esc、右键或双指捏合返回。'
          : '滚轮调整远近，拖动空白或按住空格漫游，按 0 看全页。悬停圆点预览文字。对准想法放大到 360% 阅读全文，按 Esc 或鼠标右键返回。',
      ],
      ['全局','Tab 进出全局。拖动页面自由摆放，'+(isMac?'双指滑动漫游、捏合缩放':'滚轮缩放')+'，单击页面进入。点击线上的数字查看跨页联系。按 0 看全局。'],
      ['续写','在「更多 → 设置 → 接着写的方向」选择智能、折行、向右、向下或环绕。'],
      [
        '连',
        '选中想法，拖出旁边的 + 到文字或空处。点击线写关系。点「沿线」逐步读，' +
          (isMac ? '⌘ [ / ⌥ ←' : 'Alt + ←') +
          ' 或鼠标右键均可一层层返回。',
      ],
      ['组', 'Shift 点选或框选 → 组成笔记。点群落名可改色、改名，拖动名称可搬动整篇。'],
      ['分合', 'Shift 点选多个群落名 → 移到页面。缩到「所有页面」，Shift 选页预览合并。'],
      [
        '保存',
        io.demo
          ? '此预览不保存或导出修改。刷新页面即可清空重置。'
          : '本地工作区自动保存。从「更多 → 导出与备份」导出 Markdown 或备份 JSON。',
      ],
    ]) {
      const p = put(box, 'p');
      put(p, 'b', '', a + '　');
      put(p, 'span', '', b);
    }
    const r = div(box, 'row');
    btn(r, '知道了', '', close, '知道了', 'primary');
  }
  function more(b) {
    close();
    item(pop,'设置',settings,'settings',isMac?'⌘ ,':'外观、音效与写作');
    item(pop,paused?'继续动态':'暂停动态',()=>{
      close();toggleMotion(false);
    },paused?'play':'pause','M');
    item(pop,'使用方法',guide,'help','?');
    put(pop,'hr');
    item(pop,'导出与备份',()=>exportMenu(b),'exp',modLabel('E'));
    if(!io.demo)item(pop,'本地工作区',()=>workspaceMenu(b),'all','打开与切换');
    placePop(b,258);
  }
  function workspaceMenu(b){
    close();
    item(pop,'返回更多',()=>more(b),'back');
    put(pop,'hr');
    if (!io.demo) {
      item(
        pop,
        '打开所在文件夹',
        () => {
          close();
          io.reveal();
        },
        'move'
      );
      item(
        pop,
        '重新读取本地笔记',
        () => {
          close();
          io.reload();
        },
        'redo',
        modLabel('R')
      );
      item(
        pop,
        '切换本地工作区',
        () => {
          close();
          io.switchFolder();
        },
        'all'
      );
      item(
        pop,
        '从 JSON 追加副本',
        () => {
          close();
          io.migrate();
        },
        'move'
      );
    }
    placePop(b, 252);
  }
  // Shared text, independent presentation at each location.
  function aliasDialog(k){
    const n=db.thoughts[k],box=modal('思想别名','所有页面共用这个短标题。清空后恢复正文首行。');
    const input=field(box,'最多 64 个字',n.alias||'');
    div(box,'passage alias-sample',clip(n.body,180));
    const submit=()=>{
      const value=input.value.trim();
      if([...value].length>64)return say('别名最多 64 个字');
      change(()=>S.revise(n,n.body,value),value?'已保存别名':'已使用正文首行');
    };
    actions(box,'保存',submit);onEnter(input,submit);input.select();input.focus();
  }
  function viewChoice(parent,p,k){
    const select=put(parent,'select','displayChoice');
    select.setAttribute('aria-label',p.title+' · 显示方式');
    for(const [key,name] of Object.entries(S.displays))put(select,'option','',name).value=key;
    select.value=p.views?.[k]||'auto';
    return select;
  }
  function openRefs(k){
    const n=db.thoughts[k],loc=ix.locations.get(k),box=modal('多视图引用','同一份正文，分别摆放。修改正文和别名会同步到全部页面。',true);
    div(box,'passage alias-sample',clip(n.body,150));
    const list=div(box,'refList');
    const removeHere=p=>ask('仅移除本页引用','从「'+p.title+'」移除这个想法及其在本页的归组。其他页面的正文、历史和联系都会保留。','移除引用',()=>{
      change(()=>{S.unlink(db,p.id,k);if(p.id===pid)resetPick()},'已移除引用');
    },true);
    for(const id of [pid,...loc.filter(id=>id!==pid)]){
      const p=ix.pages.get(id),r=div(list,'refLine');
      const name=btn(r,p.title,'',()=>go(p.id,k),'在「'+p.title+'」定位','refTitle');
      if(p.id===pid)name.classList.add('here');
      const select=viewChoice(r,p,k);
      select.onchange=()=>{if(change(()=>S.display(p,k,select.value),'已更新本页显示'))openRefs(k)};
      btn(r,'移除','',()=>removeHere(p),'仅移除「'+p.title+'」中的引用','red').disabled=loc.length<2;
    }
    const available=db.pages.filter(p=>!own(p.xy,k));
    put(box,'hr');
    const r=div(box,'refLine');
    const dest=put(r,'select');dest.setAttribute('aria-label','引用至页面');
    for(const p of available)put(dest,'option','',p.title).value=p.id;
    put(dest,'option','','＋ 新建页面').value='';
    dest.value=available[0]?.id||'';
    const select=viewChoice(r,{title:'新引用'},k);
    const add=(p,isNew=false)=>{
      const mode=select.value;
      change(()=>{
        if(isNew)db.pages.push(p);
        const occupied=Object.values(p.xy),center=views.get(p.id)||bounds(occupied);
        let xy=[center.x,center.y];
        if(occupied.some(([x,y])=>Math.abs(x-xy[0])<265&&Math.abs(y-xy[1])<158))
          xy=F.nextPosition(occupied,xy,{mode:'radial'});
        S.reference(db,k,pid,p.id,xy,mode);
      },'已引用至「'+p.title+'」')&&go(p.id,k);
    };
    btn(r,'引用并前往','',()=>dest.value?add(ix.pages.get(dest.value)):nameOf('新页面名称','',title=>add(S.empty(title),true)),'引用到另一页','primary');
    const foot=div(box,'row end');btn(foot,'完成','',close);
  }
  function timeLabel(t){
    if(!t)return '首次记录前';
    const dt=new Date(t),pad=n=>String(n).padStart(2,'0');
    return dt.getFullYear()+'.'+pad(dt.getMonth()+1)+'.'+pad(dt.getDate())+'  '+pad(dt.getHours())+':'+pad(dt.getMinutes())+':'+pad(dt.getSeconds());
  }
  function timeline(k){
    const n=db.thoughts[k],all=[{at:n.updated||0,body:n.body,alias:n.alias||''},...(n.revisions||[])];
    const box=modal('时间回溯',all.length===1?'还没有旧版本。每次收笔或修改别名后，旧内容会留在这里。':'最近 '+(all.length-1)+' 个旧版本 · 最多保留 80 个。恢复时保留现在的内容。',true);
    box.classList.add('versions');
    const cols=div(box,'revisionCols'),list=div(cols,'versionList'),content=div(cols,'versionBody');
    let picked=0,comparison=false;
    const foot=div(box,'row end');
    const compare=btn(foot,'对比当前','',()=>{comparison=!comparison;render()});
    btn(foot,'关闭','',close);
    const restore=btn(foot,'恢复此版','',()=>{
      const r=all[picked];if(!picked)return;
      ask('恢复这次记录','将同步更新所有引用中的正文和别名，并把当前内容留在历史中。','确认恢复',()=>{
        change(()=>S.revise(n,r.body,r.alias),'已恢复版本');
      });
    },'恢复正文及别名','primary');
    const buttons=all.map((v,i)=>{
      const b=btn(list,'','',()=>{picked=i;render()},timeLabel(v.at),'timePick');
      put(b,'strong','',i===0?'当前版本':timeLabel(v.at));
      put(b,'small','',clip(v.alias||single(v.body),15));return b;
    });
    function render(){
      const r=all[picked];content.textContent='';
      buttons.forEach((b,i)=>{b.classList.toggle('on',i===picked);b.setAttribute('aria-pressed',String(i===picked))});
      compare.disabled=!picked;compare.textContent=comparison&&picked?'只看旧版':'对比当前';
      restore.disabled=!picked||(r.alias===all[0].alias&&r.body===n.body);
      function show(v,title){
        div(content,'edition',title+(v.alias?'  ·  '+v.alias:''));
        div(content,'passage',v.body);
      }
      show(r,!picked?(r.at?timeLabel(r.at):'当前版本'):timeLabel(r.at));
      if(picked&&comparison){put(content,'hr');show(all[0],'当前版本')}
      content.scrollTop=0;
    }
    render();
  }

  function savePlace(name){
    const c=world?worldCam:cam;
    if(!validCam(c))return;
    change(()=>{(db.bookmarks??=[]).push({id:S.uid('b'),page:world?null:pid,name,x:c.x,y:c.y,z:c.z})},'已保存空间书签');
  }
  function visitPlace(m){
    if(m.page&&!ix.pages.has(m.page))return say('没有找到书签对应的页面');
    close();clearPendingZoom();stopFlight();springs.clear();
    const pos={x:m.x,y:m.y,z:m.z};
    if(m.page===null){
      if(!world){stashView();overviewSnap={pid,cam:{...cam},chosen:chosen.slice(),clusters:clusters.slice(),route:route.slice()}}
      world=true;worldCam=pos;marked=[];mapHover='';refresh(false);
    }else{
      if(!world){stashView();pushBack({pid,cam:{...cam},k:chosen[0],route:route.slice()})}
      world=false;overviewSnap=null;resetPick();pid=m.page;cam=pos;goal={...cam};refresh(false);io.page?.(pid);
    }
    stashView();
  }
  function bookmarks(){
    const box=modal('空间书签','记录页面或全局空间的中心与缩放，随工作区保存。',true);
    const t=world?'所有页面':pg().title,c=world?worldCam:cam;
    const r=div(box,'placeEdit'),input=field(r,'为当前视角命名',clip(t,45)+' · '+Math.round(c.z*100)+'%');
    const save=()=>{
      const name=input.value.trim();if(!name||[...name].length>80)return say('书签名请写 1 至 80 个字');
      savePlace(name);
    };
    btn(r,'保存当前视角','',save,'保存当前视角','primary');onEnter(input,save);
    const list=div(box,'refList');
    for(const m of (db.bookmarks||[]).slice().reverse()){
      const line=div(list,'placeLine');
      const b=btn(line,'','',()=>visitPlace(m),'回到「'+m.name+'」','placeTitle');
      put(b,'strong','',m.name);put(b,'small','',(m.page===null?'全局空间':ix.pages.get(m.page).title)+' · '+Math.round(m.z*100)+'%');
      btn(line,'','pen',()=>nameOf('书签名称',m.name,v=>change(()=>{m.name=v})),'重命名书签');
      btn(line,'','x',()=>ask('删除书签','仅删除「'+m.name+'」的视角记录，页面内容会保留。','删除',()=>{
        change(()=>{db.bookmarks=db.bookmarks.filter(x=>x!==m)},'已删除书签');
      },true),'删除书签');
    }
    btn(div(box,'row end'),'关闭','',close);input.select();input.focus();
  }
  function focusOn(k,depth=1){
    if(!db.thoughts[k]||world||edit||busy)return;
    close();clearPendingZoom();hideTip();springs.clear();
    const before=lens?.before||{cam:{...cam},chosen:chosen.slice(),clusters:clusters.slice(),route:route.slice(),tool};
    lens={...M.neighborhood(ix,k,depth),before};
    resetPick();chosen=[k];refresh(true);
  }
  function exitLens(){
    if(!lens)return;
    const snap=lens.before;
    close();hideTip();clearPendingZoom();busy=null;lens=null;resetPick();
    cam={...snap.cam};goal={...cam};chosen=snap.chosen;clusters=snap.clusters;route=snap.route;tool=snap.tool;
    refresh(false);
  }
  function readFocused(k){
    if(!lens||!lens.distances.has(k))return;
    markRead(k);
    const n=db.thoughts[k],depth=lens.depth;
    const pages=ix.locations.get(k),d=lens.distances.get(k);
    const box=modal(n.alias||first(k,25),(d?'第 '+d+' 层关联':'聚焦中心')+' · '+pages.map(id=>ix.pages.get(id).title).join('、'),true);
    div(box,'passage focusBody',n.body);
    const r=div(box,'row end');
    btn(r,'返回','',close);
    if(k!==lens.root)btn(r,'以此为中心','',()=>focusOn(k,depth));
    btn(r,'前往所在页','',()=>{exitLens();go(pages.includes(pid)?pid:pages[0],k)},'在页面中编辑或阅读','primary');
  }
  function focusToolbar(top,side,zoom){
    const {root,depth,distances}=lens;
    $('trail').textContent='';stage.className='';
    btn(top,'聚焦 · '+first(root,12),'',()=>readFocused(root),'阅读聚焦中心').id='title';
    const a=div(side,'row');
    btn(a,'退出聚焦','x',exitLens,'退出聚焦 · Esc');
    for(const d of [1,2,3])btn(bar,d+' 层','',()=>focusOn(root,d),'显示 '+d+' 层关联',depth===d?'on':'');

    btn(zoom,'','minus',()=>zoomTo(goal.z/1.25),'缩小');
    btn(zoom,'','',()=>zoomTo(1),'回到 100%','ratio').id='ratio';
    btn(zoom,'','plus',()=>zoomTo(goal.z*1.25),'放大');
    btn(zoom,'','fit',()=>fit(false),'看全图 · 0');
    hint.textContent=distances.size===1?'还没有关联 · Esc 返回':distances.size+' 个想法 · 点按阅读或更换中心 · Esc 返回';
    stats();wake();
  }
  function paintLook(next,full=true){
    const previous=look;look=A.normalize(next);
    if(previous.theme!==look.theme||previous.bg!==look.bg){
      if(previous.theme!==look.theme)effects.switchTheme(look.theme);
      texKey='';invalidatePreviews();
    }
    A.apply(document.body,look);background();
    if(full)refresh(false);
  }
  function background(){
    const k=[look.theme,look.bg,W,H,ratio].join('|');
    if(k!==texKey){
      texKey=k;washKey='';scene.backdrop(look,W,H,ratio);
      const art=scene.images;
      document.body.dataset.art=(look.theme==='ink'?art.drop:look.theme==='space'?art.stellar&&art.suns:false)?'ready':'loading';
    }
  }
  function settings(){
    const box=modal('设置');
    item(box,'外观',appearance,'paint',A.themes[look.theme].name);
    item(box,'音效',soundSettings,'sound',effects.audible?'跟随主题 · '+effects.prefs.volume+'%':'已静音');
    item(box,'接着写的方向',()=>{
      const pane=modal('接着写的方向','只影响新写的想法。');
      for(const [mode,title] of Object.entries(F.modes))item(pane,title,()=>{
        writingMode=mode;savePrefs();settings();
      },mode===writingMode?'check':'');
      btn(div(pane,'row end'),'返回','',settings);
    },'next',F.modes[writingMode]);
    if(isMac){
      item(box,'触控板与滚轮',()=>{
        const pane=modal('触控板与滚轮','双指捏合与 ⌘ 滚轮随时可缩放；按住空格拖动随时可平移。');
        for(const [mode,title] of Object.entries(scrollModes))item(pane,title,()=>{
          scrollMode=mode;savePrefs();settings();
        },mode===scrollMode?'check':'');
        btn(div(pane,'row end'),'返回','',settings);
      },'hand',scrollMode==='pan'?'双指平移':'滚轮缩放');
    }
    btn(div(box,'row end'),'完成','',close);
  }
  function soundSettings(){
    const box=modal('音效');
    stopAudition=()=>effects.stopPreview(look.theme);
    box.classList.add('soundPanel');
    box.setAttribute('aria-label','音效');box.setAttribute('role','dialog');
    let audition=look.theme;
    const toggle=btn(box,'','',()=>{
      effects.set({...effects.prefs,enabled:!effects.prefs.enabled});
      reflect();saveSound();
    },'声音','soundSwitch');
    toggle.setAttribute('role','switch');
    put(toggle,'span','','声音');
    const state=put(toggle,'small');put(toggle,'i');
    const field=div(box,'lookField'),label=put(field,'label','','总音量');
    const range=put(field,'input'),amount=put(field,'output');
    range.type='range';range.id=label.htmlFor='sound-volume';range.min='0';range.max='100';range.step='1';
    range.value=String(effects.prefs.volume);
    range.oninput=()=>{
      effects.set({...effects.prefs,volume:Number(range.value)});
      reflect();
    };
    range.onchange=saveSound;
    const bg=div(box,'lookField'),bgLabel=put(bg,'label','','环境声');
    const atmosphere=put(bg,'input'),bgAmount=put(bg,'output');
    atmosphere.type='range';atmosphere.id=bgLabel.htmlFor='sound-ambient';
    atmosphere.min='0';atmosphere.max='100';atmosphere.step='1';
    atmosphere.value=String(effects.prefs.ambient);
    atmosphere.oninput=()=>{
      effects.activate();
      effects.set({...effects.prefs,ambient:Number(atmosphere.value)});
      reflect();
    };
    atmosphere.onchange=saveSound;
    const caption=div(box,'soundCaption');
    put(caption,'strong','','试听');
    const listen=btn(caption,'','',async()=>{
      const which=audition;
      if(!effects.audible||effects.prefs.ambient)return;
      const pending=effects.listen(!effects.listening);
      reflect();
      if(await pending===false&&which===audition&&effects.listening&&veil.contains(box)){
        effects.listen(false);reflect();
        say('当前无法播放，请检查系统声音和浏览器权限。');
      }
    },'试听环境声','soundListen');
    put(caption,'small','','画布 · '+A.themes[look.theme].name);
    const tabs=div(box,'looks'),controls=div(box,'soundSamples'),choices=[],samples=[];
    for(const [id,t] of Object.entries(A.themes)){
      const tab=btn(tabs,'','',()=>{
        if(audition!==id){audition=id;effects.switchTheme(id);reflect()}
      },'试听'+t.name,'lookTab');
      tab.dataset.look=id;put(tab,'i');put(tab,'strong','',t.name);
      put(tab,'small','',Sound.labels[id].ambient);
      tab.setAttribute('aria-label',t.name+' · '+Sound.labels[id].ambient);
      choices.push(tab);
    }
    for(const [id,title] of Object.entries({...Sound.cues,...Sound.movement})){
      const button=btn(controls,title,'play',async()=>{
        const which=audition;
        if(!effects.audible)return;
        const ok=Object.hasOwn(Sound.movement,id)?await effects.preview(which,id):await effects.play(which,id,true);
        if(ok===false&&which===audition&&effects.audible&&!document.hidden&&veil.contains(box))
          say('当前无法播放，请检查系统声音和浏览器权限。');
      },title,Object.hasOwn(Sound.movement,id)?'soundSample soundMotion':'soundSample');
      const small=put(button,'small');samples.push({button,small,id,title});
    }
    const hint=div(box,'settingNote');
    hint.setAttribute('role','status');
    function reflect(){
      const {enabled,volume}=effects.prefs;
      toggle.setAttribute('aria-checked',String(enabled));state.textContent=enabled?(volume?'已开启':'已静音'):'已关闭';
      range.disabled=!enabled;amount.textContent=volume+'%';
      atmosphere.disabled=!enabled||!volume;
      bgAmount.textContent=effects.prefs.ambient?effects.prefs.ambient+'%':'关闭';
      atmosphere.setAttribute('aria-valuetext',bgAmount.textContent);
      listen.hidden=!!effects.prefs.ambient;listen.disabled=!effects.audible;
      listen.textContent=effects.listening?'停止试听':'试听环境声';
      listen.title=listen.textContent+' · '+Sound.labels[audition].ambient;
      listen.setAttribute('aria-label',listen.title);
      listen.setAttribute('aria-pressed',String(effects.listening));
      for(const tab of choices)tab.setAttribute('aria-pressed',String(tab.dataset.look===audition));
      for(const {button,small,id,title} of samples){
        button.disabled=!effects.audible;small.textContent=Sound.labels[audition][id];
        button.title='试听'+A.themes[audition].name+' · '+title+' · '+small.textContent;
        button.setAttribute('aria-label',button.title);
      }
      hint.textContent=!enabled?'开启声音后即可试听。':!volume?'调高音量后即可试听。':
        effects.listening?'正在试听'+Sound.labels[audition].ambient+'。调高环境声，回到画布后就能继续听。':
        (effects.prefs.ambient?'切换标签可对比环境声。回到画布后，声音跟随画布主题。':'试听不改变画布主题。调高环境声可持续聆听。');
    }
    function saveSound(){
      if(io.sound?.(effects.prefs)===false)say('已在本次使用中生效，未能记住音效设置。');
    }
    reflect();
    const end=div(box,'row end');
    btn(end,'返回设置','',settings);
    btn(end,'完成','',close,'完成','primary');
  }
  function appearance(){
    const saved=look,box=modal('外观');
    veil.classList.add('customizing');box.classList.add('lookPanel');
    cancelAppearance=()=>{veil.classList.remove('customizing');paintLook(saved)};
    const choices=div(box,'looks'),tabs=[];
    function set(p){paintLook(p);sync()}
    for(const [id,t] of Object.entries(A.themes)){
      const tab=btn(choices,'','',()=>set({...look,theme:id,bg:t.bg}),t.name,'lookTab');
      tab.dataset.look=id;put(tab,'i');put(tab,'strong','',t.name);put(tab,'small','',t.note);
      tabs.push(tab);
    }
    div(box,'lookExample','水面初平云脚低');
    const zhFonts=[
      '微软雅黑','宋体','楷体','仿宋','黑体','等线','思源宋体','思源黑体','霞鹜文楷',
      '苹方-简','PingFang SC','Songti SC','Kaiti SC','华文宋体','华文楷体','华文仿宋','华文细黑','华文中宋',
      '新宋体','隶书','幼圆','方正书宋','Noto Serif SC','Noto Sans SC','Hiragino Sans GB','Microsoft YaHei UI'
    ];
    const enFonts=[
      'Times New Roman','Georgia','Garamond','Palatino Linotype','Palatino','Cambria','Baskerville',
      'Book Antiqua','Didot','Hoefler Text','Constantia',
      'Helvetica Neue','Helvetica','Arial','Calibri','Segoe UI','Inter','Verdana','Trebuchet MS','Tahoma',
      'Gill Sans','Optima','Futura',
      'Consolas','Cascadia Mono','JetBrains Mono','Menlo','Courier New'
    ];
    const presetMap=new Map([...zhFonts,...enFonts].map(f=>[f.toLowerCase(),f]));
    const fontRow=div(box,'lookField');
    put(fontRow,'label','','文字字体').htmlFor='fontSelect';
    const fontSelect=put(fontRow,'select');fontSelect.id='fontSelect';
    const addOpt=(parent,value,text)=>{const o=put(parent,'option','',text);o.value=value;return o};
    addOpt(fontSelect,'','跟随主题');
    const zhGroup=put(fontSelect,'optgroup');zhGroup.label='中文字体';
    for(const f of zhFonts)addOpt(zhGroup,f,f);
    const enGroup=put(fontSelect,'optgroup');enGroup.label='英文字体';
    for(const f of enFonts)addOpt(enGroup,f,f);
    addOpt(fontSelect,'__custom__','自定义本机字体…');
    const customRow=div(box,'lookField lookCustomFont');
    put(customRow,'label','','字体名称').htmlFor='fontChoice';
    const font=field(customRow,'输入已安装的本机字体名',look.font);font.id='fontChoice';
    let customOpen=!!(look.font&&!presetMap.has(look.font.toLowerCase()));
    const fontChange=()=>{
      if(!customOpen)return true;
      const value=A.fontName(font.value);
      if(font.value.trim()&&!value){say('请填写单个字体名称，最多 60 个字');return false}
      if(value!==look.font)paintLook({...look,font:value});
      return true;
    };
    fontSelect.onchange=()=>{
      if(fontSelect.value==='__custom__'){
        customOpen=true;customRow.hidden=false;font.value=look.font;font.focus();font.select?.();
        return;
      }
      customOpen=false;customRow.hidden=true;font.value=fontSelect.value;
      if(fontSelect.value!==look.font)paintLook({...look,font:fontSelect.value});
    };
    font.onchange=fontChange;
    const ranges=[];
    for(const [key,title,lo,hi,unit] of [['size','基准字号',12,26,' px'],['opacity','文字不透明度',45,100,'%'],['glass','面板不透明度',55,100,'%'],['motion','动态强度',0,160,'%']]){
      const wrap=div(box,'lookField'),l=put(wrap,'label','',title),i=put(wrap,'input'),v=put(wrap,'output');
      i.type='range';i.min=String(lo);i.max=String(hi);i.step='1';i.id='style-'+key;l.htmlFor=i.id;
      i.oninput=()=>{paintLook({...look,[key]:Number(i.value)},key==='size'||key==='motion');sync(false)};
      ranges.push({key,i,v,unit});
    }
    const bg=div(box,'lookField bgColor'),label=put(bg,'label','','画布底色'),color=put(bg,'input'),code=put(bg,'output');
    color.type='color';color.id='paperColor';label.htmlFor=color.id;
    color.onchange=()=>set({...look,bg:color.value});
    btn(bg,'主题色','',()=>set({...look,bg:A.themes[look.theme].bg}));
    function sync(updateFont=true){
      for(const tab of tabs)tab.setAttribute('aria-pressed',String(tab.dataset.look===look.theme));
      if(updateFont){
        const matched=look.font?presetMap.get(look.font.toLowerCase()):'';
        if(!customOpen&&(!look.font||matched)){
          fontSelect.value=matched||'';customRow.hidden=true;font.value=matched||'';
        }else{
          customOpen=true;fontSelect.value='__custom__';customRow.hidden=false;font.value=look.font;
        }
      }
      for(const {key,i,v,unit} of ranges){i.value=String(look[key]);v.textContent=look[key]+unit}
      color.value=look.bg;code.textContent=look.bg.toUpperCase();
    }
    sync();div(box,'settingNote','所有工作区共用。字体可直接下拉切换，动态强度调到 0 可静止。');
    const end=div(box,'row end');
    btn(end,'恢复默认','',()=>{customOpen=false;set(A.normalize())});
    btn(end,'取消','',close);
    btn(end,'应用','',()=>{
      if(!fontChange())return;
      cancelAppearance=null;veil.classList.remove('customizing');
      io.appearance?.(look);close();refresh(false);
      if(saved.theme!==look.theme)cue('write');
    },'应用外观','primary');
  }
  function editorBounds() {
    const topBarBottom = Math.max(
      host === 'windows' ? 36 : host === 'macos' ? 40 : 18,
      $('top')?.getBoundingClientRect().bottom || 0,
      $('right')?.getBoundingClientRect().bottom || 0
    );
    const minTop = Math.max(18, Math.min(H - 150, Math.ceil(topBarBottom + 8)));
    const bottomTop = $('dock')?.getBoundingClientRect().top || H;
    const minBottom = Math.max(18, bottomTop < H ? H - Math.floor(bottomTop) + 8 : 18);
    return { minTop, minBottom };
  }
  function panForPoint(pos) {
    const { minTop, minBottom } = editorBounds();
    const padX = Math.min(228, Math.floor(W * 0.34)),
      padTop = Math.min(minTop + 42, Math.floor(H * 0.42)),
      padBottom = Math.min(minBottom + 108, Math.floor(H * 0.44));
    const s = project(pos, cam);
    const tx = clamp(s[0], padX, Math.max(padX, W - padX)),
      ty = clamp(s[1], padTop, Math.max(padTop, H - padBottom));
    if (tx !== s[0] || ty !== s[1]) {
      cam = {
        x: cam.x + (s[0] - tx) / cam.z,
        y: cam.y + (s[1] - ty) / cam.z,
        z: cam.z,
      };
      goal = { ...cam };
    }
  }
  function editAt(k = '', xy = null, gid = '', from = '', draft = null, nextChain = null) {
    if (world) return;
    close();
    clearPendingZoom();
    if (edit) {
      const prev = finish();
      if (prev && prev.ok === false) return;
    }
    const priorRoute = !nextChain && k && isValidRoute(route) && route[route.length - 1] === k ? route.slice() : [];
    const pos = (xy || pg().xy[k] || [cam.x, cam.y]).slice();
    if (nextChain) panForPoint(pos);
    const loc = project(pos);
    markRead(k);
    edit = { pid, k, pos, gid, from, priorRoute };
    chain = nextChain;
    busy = null;
    resetPick();
    if (k) chosen = [k];
    refresh();
    writer.classList.remove('fullPage');
    writer.textContent = '';
    const t = field(writer, '写下一个想法…', draft ?? (k ? db.thoughts[k].body : ''), true);
    t.rows = 1;
    const r = row(writer);
    put(
      r,
      'span',
      'write-hint',
      gid
        ? clip(gr(gid).title, 12)
        : nextChain
          ? '接着写 · ' + modPlusLabel('Enter') + ' 收笔'
          : from
            ? '从已有想法延伸'
            : modPlusLabel('Enter') + ' 收笔'
    );
    const end = div(r, 'write-actions');
    btn(end, '取消', '', () => cancelEdit());
    continueBtn(end, () => continueNext());
    btn(end, '完成', '', () => finish(), '完成', 'primary');

    const { minTop, minBottom } = editorBounds();
    t.style.height = '0';
    t.style.height = t.scrollHeight + 6 + 'px';
    const initW = writer.offsetWidth,
      initH = writer.offsetHeight;
    const fixedLeft = Math.round(clamp(loc[0] - initW / 2, 18, Math.max(18, W - initW - 18))),
      fixedTop = Math.round(clamp(loc[1] - 34, minTop, Math.max(18, H - initH - minBottom)));
    writer.style.left = fixedLeft + 'px';
    writer.style.top = fixedTop + 'px';
    const updateHeight = () => {
      const maxH = Math.max(71, Math.min(Math.round(H * 0.55), H - writer.offsetTop - Math.max(18, minBottom) - 62));
      t.style.maxHeight = maxH + 'px';
      t.style.height = '0';
      t.style.height = Math.min(maxH, t.scrollHeight + 6) + 'px';
    };
    updateHeight();
    let sizing=0;
    t.oninput = () => {
      if(!sizing)sizing=requestAnimationFrame(()=>{
        sizing=0;
        if(edit&&writer.querySelector('textarea')===t&&!writer.classList.contains?.('fullPage'))updateHeight();
      });
      io.draft({ pid: edit.pid, k: edit.k, pos: edit.pos, gid: edit.gid, from: '', body: t.value });
    };
    t.focus();
    t.selectionStart = t.selectionEnd = t.value.length;
  }
  function cancelEdit() {
    if (!edit) return { ok: true, id: '' };
    const snap = chain,
      wasK = edit.k,
      wasRoute = edit.priorRoute || [];
    edit = null;
    chain = null;
    writer.classList.remove('fullPage');
    writer.textContent = '';
    io.draft(null);
    resetPick();
    if (snap && snap.pid === pid && own(pg().xy, snap.from) && db.thoughts[snap.from]) {
      chosen = [snap.from];
      route = isValidRoute(snap.route) ? snap.route.slice() : [];
    } else if (wasK && own(pg().xy, wasK) && db.thoughts[wasK]) {
      chosen = [wasK];
      route = isValidRoute(wasRoute) ? wasRoute.slice() : [];
    }
    refresh();
    return { ok: true, id: '' };
  }
  function finish(cancel = false, requireBody = false) {
    if (!edit) return { ok: true, id: '' };
    if (cancel) return cancelEdit();
    const currentEdit = edit,
      currentChain = chain,
      { pos, k, gid, from, priorRoute } = currentEdit,
      t = writer.querySelector('textarea'),
      body = t.value.replace(/\r\n?/g, '\n');

    if (!body.trim()) {
      if (requireBody) {
        say('先写下这一念');
        t.focus();
        return { ok: false, id: '' };
      }
      if (k) say('已保留原文，删除请用菜单');
      return cancelEdit();
    }

    const id = k || S.uid('t'),changed=!k||db.thoughts[k]?.body!==body;
    const validChain =
      !k &&
      currentChain &&
      currentChain.pid === pid &&
      currentChain.from &&
      db.thoughts[currentChain.from] &&
      own(pg().xy, currentChain.from);
    const effectiveGid = gid && gr(gid)?.page === pid ? gid : '';

    edit = null;
    chain = null;
    const ok = change(
      () => {
        if (k) {
          S.revise(db.thoughts[k],body);
        } else {
          db.thoughts[id] = {...S.leaf(body),updated:Date.now()};
          pg().xy[id] = pos.slice();
          if (effectiveGid) S.attach(db, gr(effectiveGid), [id]);
          if (validChain) {
            const exists = db.edges.some(
              e => (e.a === currentChain.from && e.b === id) || (e.a === id && e.b === currentChain.from)
            );
            if (!exists) db.edges.push(S.link(currentChain.from, id, '', 1));
          } else if (from && db.thoughts[from]) {
            db.edges.push(S.link(from, id));
          }
        }
        resetPick();
        chosen = [id];
        if (validChain) {
          route = F.advance(currentChain.route, currentChain.from, id);
        } else if (k && isValidRoute(priorRoute)) {
          route = priorRoute.slice();
        }
      },
      '',
      false,
      true
    );

    if (!ok) {
      edit = currentEdit;
      chain = currentChain;
      t.focus();
      return { ok: false, id: '' };
    }

    if(changed)cue('write');
    writer.classList.remove('fullPage');
    writer.textContent = '';
    t.blur?.();
    if (validChain) {
      pushBack({
        pid: currentChain.pid,
        k: currentChain.from,
        route: Array.isArray(currentChain.route) ? currentChain.route.slice() : [],
        cam: { ...currentChain.cam },
      });
    }
    io.draft(null);
    rebuildPathIndex();
    toolbar();
    redrawNow();
    if (!k && !requireBody && cam.z < 0.75) focusAt(id, 1.02);
    return { ok: true, id };
  }
  function continueFrom(fromId, baseRoute = null) {
    if (world || !fromId || !db.thoughts[fromId] || !own(pg().xy, fromId)) return false;
    const path=baseRoute||route;
    const start=pg().xy[path?.[0]]||pg().xy[fromId];
    const pos=F.nextPosition(Object.values(pg().xy),pg().xy[fromId],{start,mode:writingMode,cols:4});
    if (!pos) {
      resetPick();
      chosen = [fromId];
      if (isValidRoute(baseRoute)) route = baseRoute.slice();
      refresh();
      say('附近没有可放置的位置');
      return false;
    }
    const activeRoute =
      baseRoute !== null
        ? baseRoute
        : isValidRoute(route) && route[route.length - 1] === fromId
          ? route.slice()
          : [];
    const inheritedGid = F.groupFor(db, pid, fromId);
    const snap = {
      from: fromId,
      pid,
      route: activeRoute,
      cam: { ...cam },
    };
    editAt('', pos, inheritedGid, '', null, snap);
    return true;
  }
  function continueNext() {
    if (!edit) {
      if (!world && tool === 'hand' && !source && !clusters.length && chosen.length === 1) {
        continueFrom(chosen[0]);
      }
      return;
    }
    const res = finish(false, true);
    if (!res.ok || !res.id) return;
    const nextBase = isValidRoute(route) && route[route.length - 1] === res.id ? route.slice() : [];
    continueFrom(res.id, nextBase);
  }
  function plusWriting(g) {
    let p = [cam.x, cam.y];
    if (g) {
      const bb = bounds(g.ids.map(k => pg().xy[k]));
      p = [bb.x, bb.b + 122];
    }
    while (Object.values(pg().xy).some(([x, y]) => Math.abs(p[0] - x) < 150 && Math.abs(p[1] - y) < 74))
      p[1] += 100;
    if (project(p)[1] > H - 114 || project(p)[1] < 90 || project(p)[0] < 80 || project(p)[0] > W - 80) {
      cam = goal = { x: p[0], y: p[1], z: Math.max(cam.z, 0.92) };
    }
    editAt('', p, g?.id);
  }
  function toolbar() {
    const top = $('pageTools'),
      side = $('right'),
      zoom = $('zoom');
    top.textContent = side.textContent = bar.textContent = zoom.textContent = hint.textContent = '';
    if(lens){focusToolbar(top,side,zoom);return}
    if(!world){
      btn(top,'所有页面','all',overview,'所有页面 · Tab','overviewLink');
      put(top,'span','breadcrumb','/');
    }
    const b=btn(top,world?'所有页面':pg().title,world?'all':'',pickPage,world?'选择页面':pg().title+' · 切换或管理页面');
    b.id='title';
    b.innerHTML+='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 9l7 7 7-7"/></svg>';
    const a=div(side,'row');
    btn(a,'搜索','search',()=>search(),'搜索 · '+modLabel('K'),'find');
    btn(a,'','bookmark',bookmarks,'空间书签 · '+modLabel('D'));
    btn(a,'','more',more,'更多');
    sep(side);
    btn(
      side,
      world ? '新建页面' : '写想法',
      'plus',
      () => (world ? newPage() : plusWriting(clusters.length === 1 ? gr(clusters[0]) : null)),
      world ? '新建页面' : '写想法 · N',
      'primary'
    );
    stats();
    trail();
    if (edit) return;
    if (back.length && !world) {
      btn(bar, '', 'back', previous, '返回上个位置 · ' + (isMac ? '⌥ ←' : 'Alt ←'));
      sep(bar);
    }
    if (world) {
      btn(bar, '回到当前页', 'back', overview);
      sep(bar);
      btn(bar, '合并页面' + (marked.length ? ' · ' + marked.length : ''), 'group', b =>
        marked.length > 1 ? mergePreview(marked) : mergeMenu(b)
      );
      sep(bar);
      historyButtons();
      if(marked.length)hint.textContent='按住 Shift 可继续选择页面';
      btn(zoom,'','minus',()=>mapZoom(.8),'缩小');
      btn(zoom,'','',mapCenter,'定位当前页','ratio').id='ratio';
      btn(zoom,'','plus',()=>mapZoom(1.25),'放大');
      btn(zoom,'','fit',mapHome,'看全局 · 0');
      if(worldCam)$('ratio').textContent=Math.round(worldCam.z*100)+'%';
      return;
    }
    if (source) {
      hint.textContent = '点击另一个想法，或点击空白写下关联的想法';
      btn(bar, '跨页连接', 'all', () => search(source));
      btn(bar, '取消', 'x', () => {
        resetPick();
        refresh();
      });
    } else if (clusters.length) {
      if (clusters.length === 1) {
        const g = gr(clusters[0]);
        btn(bar, '写入笔记', 'pen', () => plusWriting(g));
        btn(bar, '颜色与名称', 'paint', b => groupSettings(b, g));
      } else put(bar, 'span', '', ' ' + clusters.length + ' 篇 ');
      btn(bar, '移到页面', 'move', splitMenuButton);
      sep(bar);
      btn(bar, '', 'exp', exportMenu, '导出所选');
      btn(bar, '', 'x', clear, '取消选择');
    } else if (chosen.length) {
      if (chosen.length === 1) {
        const k = chosen[0],
          ways = connections(k);
        btn(bar, '编辑', 'pen', () => editAt(k));
        continueBtn(bar, () => continueFrom(k));
        btn(bar, '连接', 'link', () => startLink(k));
        btn(bar, '沿线 ' + ways.length, 'next', b => routes(b, k));
        btn(bar, '聚焦', 'fit', () => focusOn(k), '临时聚焦 · F');
      } else {
        put(bar, 'span', '', ' ' + chosen.length + ' 项 ');
        btn(bar, '组成笔记', 'group', makeGroup);
        if (chosen.length === 2) btn(bar, '连接', 'link', b => connect(chosen[0], chosen[1], b));
      }
      if(chosen.length>1)btn(bar, '归组', 'group', memberships);
      btn(
        bar,
        '',
        'more',
        b => {
          close();
          if (chosen.length === 1) {
            const k=chosen[0],n = db.thoughts[k];
            item(pop,'归组',()=>memberships(b),'group');
            item(pop,'思想别名',()=>aliasDialog(k),'pen',n.alias?clip(n.alias,8):'');
            item(pop,'多视图引用',()=>openRefs(k),'all',ix.locations.get(k).length+' 页');
            item(pop,'时间回溯',()=>timeline(k),'clock',(n.revisions?.length||0)+' 版');
            put(pop,'hr');
            item(pop, n.pin ? '取消固定' : '固定位置', () => change(() => (n.pin = !n.pin)), 'check');
          }
          item(pop, '导出选中内容', () => showMD({ page: pid, ids: chosen }), 'exp');
          item(pop, '从所有页面删除', remove, 'x', '', 'red');
          placePop(b);
        },
        '更多操作'
      );
      btn(bar, '', 'x', clear, '取消选择');
    } else {
      btn(bar, '漫游', 'hand', clear, '漫游 · V', tool === 'hand' ? 'on' : '');
      btn(
        bar,
        '框选',
        'select',
        () => {
          tool = tool === 'select' ? 'hand' : 'select';
          toolbar();
        },
        '框选 · S',
        tool === 'select' ? 'on' : ''
      );
      sep(bar);
      historyButtons();
      if (tool === 'select') hint.textContent = '拖出范围选择文字，然后组成一篇笔记';
    }
    function historyButtons(){
      btn(bar,'','undo',()=>history(),'撤销 · '+modLabel('Z')).disabled=!past.length;
      btn(bar,'','redo',()=>history(true),'重做 · '+(isMac?'⌘ ⇧ Z':'Ctrl Y')).disabled=!future.length;
    }
    function splitMenuButton(b) {
      splitMenu(b);
    }
    stage.className = tool === 'select' || source ? 'select' : '';
    btn(zoom, '', 'minus', () => zoomTo(goal.z / 1.25), '缩小');
    btn(zoom, '', '', () => zoomTo(1), '回到 100%', 'ratio').id = 'ratio';
    btn(zoom, '', 'plus', () => zoomTo(goal.z * 1.25), '放大');
    btn(zoom, '', 'fit', () => fit(false), '看全页 · 0');
    wake();
  }
  function clear() {
    close();
    resetPick();
    refresh();
  }

  // Geometry and rendering, in CSS pixels. World coordinates are never mutated by idle motion.
  const tau = Math.PI * 2,
    mix = (x, y, t) => x + (y - x) * t;
  let items = [],
    labels = [],
    curves = [],
    springs = new Map(),
    glyphs = [],
    points = {},
    activeSet,
    neighbors,
    common;
  let old = performance.now(),
    motion = 0,ambientTime=0,inkTime=0,wetUntil=0,
    renderReq = 0,
    lastZ = -2;
  let level=-1, lastReadable=null, emptyNotice=null,hoverTips='',lastHover='',hoverSet=null;
  let drawnPage='',paintedView='',edgeHoverFrame=0;
  const peek=$('peek');
  function hideTip(){peek.hidden=true;hoverTips=''}
  function showTip(k,x,y){
    if(world||edit||busy||!db.thoughts[k]){hideTip();return}
    const it=onPage.get(k);
    if(!it||(!lens&&!it.silent&&!db.thoughts[k].alias&&!pg().views?.[k]&&level>=2&&level!==4)){hideTip();return}
    if(k!==hoverTips){peek.textContent=clip(db.thoughts[k].body,level===4?2000:180);hoverTips=k}
    peek.hidden=false;
    xy(peek,clamp(x+18,10,W-peek.offsetWidth-16),clamp(y+18,50,H-peek.offsetHeight-20));
  }
  let onPage=new Map(),hasNebula=false;

  const project = ([x, y], c = cam) => [W / 2 + (x - c.x) * c.z, H / 2 + (y - c.y) * c.z],
    unproject = (x, y, c = cam) => [c.x + (x - W / 2) / c.z, c.y + (y - H / 2) / c.z];
  // One stable composited layer per thought. Preserve fractional motion for the glyphs AND marker.
  function xy(b,x,y){
    if(b._px===x&&b._py===y)return;
    b._px=x;b._py=y;
    b.style.transform='translate3d('+x+'px,'+y+'px,0)';
  }
  const darken = (hex, m = 0.72) =>
    'rgb(' +
    hex
      .match(/[0-9a-f]{2}/gi)
      .map(h => Math.round(parseInt(h, 16) * m))
      .join(',') +
    ')';
  function dims() {
    W = innerWidth;
    H = innerHeight;
    ratio = Math.min(devicePixelRatio || 1, 2);
    background();
    for (const c of [lines, washes]) {
      const v = c.canvas;
      v.width = Math.round(W * ratio);
      v.height = Math.round(H * ratio);
      v.style.width = W + 'px';
      v.style.height = H + 'px';
      c.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
  }
  function contain(bb, max = 1.36) {
    const extraTop = host === 'windows' ? 20 : host === 'macos' ? 24 : 0;
    const z = clamp(
      Math.min((W - 68) / (bb.w + 242), (H - (W < 921 ? 205 : 174) - extraTop) / (bb.h + 146), max),
      0.015,
      3.8
    );
    return { x: bb.x, y: bb.y + (W < 921 ? 25 : 0) / z - extraTop / (2 * z), z };
  }
  function refreshNormal() {
    normal = contain(bounds(Object.values(pg().xy))).z;
  }
  function fit(now) {
    clearPendingZoom();
    refreshNormal();
    goal = contain(bounds(Object.values(pg().xy)));
    if (!ks().length) goal.z = 1;
    if (now) cam = { ...goal };
    wake();
  }
  function centerGroup(g) {
    clearPendingZoom();
    goal = contain(bounds(g.ids.map(k => pg().xy[k])), 2.1);
    wake();
  }
  // At maximum magnification only, a deliberate zoom on an actual note
  // continues into a reflowed reading surface. Coordinates never move.
  function enterReading(k,origin){
    if(!db.thoughts[k]||!onPage.has(k)||world||lens||busy||edit||veil.children.length)return;
    clearPendingZoom();hideTip();over=overLine='';
    const n=db.thoughts[k],box=modal(''),paper=pg();
    box.textContent='';box.id='deepRead';box.setAttribute('role','dialog');
    box.setAttribute('aria-label','阅读正文');box.setAttribute('aria-modal','true');
    markRead(k);reading={k,origin,until:performance.now()+300};
    veil.classList.add('deep');
    const top=div(box,'deepHeader');
    btn(top,'返回画布','back',close,'返回画布 · Esc');
    put(top,'span','sourceName',clip(paper.title,24));
    const editFull=()=>{
      close();editAt(k);
      if(edit?.k===k){
        writer.classList.add('fullPage');
        const body=writer.querySelector('textarea');body.focus();body.scrollTop=0;
        body.selectionStart=body.selectionEnd=0;
      }
    };
    btn(top,'编辑','pen',editFull,'编辑正文');
    const stream=div(box,'deepStream');stream.tabIndex=0;
    if(n.alias&&n.alias!==n.body.trim())put(stream,'h2','',n.alias);
    const article=put(stream,'article','passage',n.body);article.ondblclick=editFull;
    reading.stream=stream;
    const foot=div(box,'deepFooter');
    put(foot,'span','',Array.from(n.body.replace(/\s/g,'')).length+' 字');
    put(foot,'span','',isMac?'Esc / 右键 / 双指捏合返回　·　页边下滑缩回':'Esc / 右键返回　·　在页边向下滚动缩回');
    stream.focus();
  }
  function endReading(){
    const r=reading;
    reading=null;readGesture=null;veil.classList.remove('deep');
    // Restore the anchor even if the user switched reading or editing modes.
    if(r){cam={...r.origin};goal={...r.origin};clearPendingZoom();wake()}
  }
  function zoomTo(zz, x = W / 2, y = H / 2, allowOverview = true, direct = null) {
    if (world) return;
    if(!pendingOverview&&cam.z>=Math.min(.48,normal*.9))lastReadable={...cam};
    const floorZ = Math.min(0.31, normal * 0.72),
      trigZ = Math.min(0.33, normal * 0.74),
      gateZ = Math.min(0.36, normal * 0.82);

    if (pendingOverview && zz > goal.z) {
      pendingOverview = null;
    }

    const sameAnchor =
      zoomAnchor && Math.hypot(x - zoomAnchor.sx, y - zoomAnchor.sy) < 1;
    const anchorWorld = sameAnchor ? [zoomAnchor.wx, zoomAnchor.wy] : unproject(x, y, cam);
    zoomAnchor = { wx: anchorWorld[0], wy: anchorWorld[1], sx: x, sy: y };

    if (!lens && allowOverview && (pendingOverview || (zz < trigZ && goal.z <= gateZ))) {
      const z = floorZ;
      goal = {
        x: anchorWorld[0] - (x - W / 2) / z,
        y: anchorWorld[1] - (y - H / 2) / z,
        z,
      };
      if (reduced.matches || paused) {
        pendingOverview={origin:lastReadable||{...cam}};
        cam = { ...goal };
        enterOverviewFromWheel();
        return;
      }
      if (!pendingOverview) {
        pendingOverview = {origin:lastReadable||{...cam}};
      }
      wake();
      return;
    }

    const z = clamp(zz, floorZ, 3.8);
    if(z<3.60)pendingRead=null;
    if(z>=3.60&&zz>goal.z&&!lens&&!busy&&!edit&&!source&&!veil.children.length){
      const center=direct===null&&chosen.length===1?chosen[0]:'';
      const k=direct||center||pendingRead?.k;
      const item=onPage.get(k);
      if(item&&!item.outside){
        const prior=cam.z<=3.3?{...cam}:{
          x:anchorWorld[0]-(x-W/2)/3.04, y:anchorWorld[1]-(y-H/2)/3.04,z:3.04
        };
        pendingRead={k,origin:pendingRead?.origin||prior};
      }
    }
    goal = {
      x: anchorWorld[0] - (x - W / 2) / z,
      y: anchorWorld[1] - (y - H / 2) / z,
      z,
    };
    wake();
  }
  function refresh(fitAfter = false) {
    hideTip();lastHover='';hoverSet=null;washKey='';viewKey='';
    if (!S.page(db, pid)) pid = db.pages[0].id;
    chosen = chosen.filter(k => own(pg().xy, k));
    clusters = clusters.filter(k => gr(k)?.page === pid);
    if (!isValidRoute(route)) route = [];
    rebuildPathIndex();
    const entering = world && !showingAtlas,
      leaving = !world && showingAtlas,
      from = flight?.id === pid ? flight.pose : null;
    stopFlight();
    showingAtlas = world;
    if (world) {
      if (renderReq) cancelAnimationFrame(renderReq);
      renderReq = 0;
      goal = { ...cam };
      toolbar();
      setupMini(entering || fitAfter);
      if (entering) fly(true, from);
      else settleLayers();
      return;
    }
    pageLayer.hidden = pageLayer.inert = false;
    if (!leaving) settleLayers();
    const old=onPage,oldLabels=new Map(labels.map(l=>[l.g.id,l])),oldLines=new Map(curves.map(l=>[l.e.id,l]));
    if(drawnPage!==pid){level=-1;lastReadable=null;springs.clear();drawnPage=pid}
    items=[];labels=[];curves=[];glyphs=[];points={};onPage=new Map();lastZ=-2;
    if(emptyNotice){emptyNotice.remove();emptyNotice=null}
    refreshNormal();if(fitAfter)fit(true);
    toolbar();
    const ids=allSelected();activeSet=new Set(ids);
    neighbors=new Map();common=new Set();
    for(const root of ids){
      const ns=new Set((ix.adjacent.get(root)||[]).map(e=>e.a===root?e.b:e.a));
      for(const k of ns)if(!activeSet.has(k))neighbors.set(k,1+(neighbors.get(k)||0));
    }
    if(ids.length>1)for(const [k,n] of neighbors)if(n===ids.length)common.add(k);
    const byMember=new Map();
    for(const g of (lens?[]:ix.groups.get(pid)||[])){
      const prev=oldLabels.get(g.id);oldLabels.delete(g.id);
      const v=prev?.v||put(nodes,'button','label');
      v.classList.toggle('picked',clusters.includes(g.id));v.dataset.g=g.id;
      v.style.color=A.dark(look.bg)?A.accent(g.ink,look):darken(g.ink,.76);v.style.setProperty('--dot',look.theme==='space'?g.ink:A.accent(g.ink,look));
      v.title='拖动整篇 · Shift 多选 · 双击聚焦';
      if(!prev){put(v,'em');put(v,'span');put(v,'small')}
      const title=clip(g.title,20),number=String(g.ids.length);
      if(v.children[1].textContent!==title)v.children[1].textContent=title;
      if(v.children[2].textContent!==number)v.children[2].textContent=number;
      labels.push({v,g,w:0,h:0});
      for(const k of g.ids){if(!byMember.has(k))byMember.set(k,[]);byMember.get(k).push(g)}
    }
    const cloudCount=look.theme==='space'?labels.reduce((n,l)=>n+Number(l.g.wash),0):0;
    hasNebula=cloudCount>0;
    if(hasNebula)scene.prepareClouds(cloudCount);
    const openedAt=Date.now();
    for(const k of ks()){
      const n=db.thoughts[k],list=byMember.get(k)||[],ink=list[0]?.ink||'#397566';
      let a=old.get(k);old.delete(k);
      if(!a){
        const v=div(nodes,'point');v.dataset.k=k;v.role='button';
        a={k,v,b:put(v,'b'),text:put(v,'span','titleText'),sub:put(v,'span','detail'),seed:R.indexOf(k),wetAt:inkTime};
      }
      const {v,b}=a;
      const selected=activeSet.has(k);
      if((selected&&!a.selected)||a.theme!==look.theme||a.body!==n.body){
        a.wetAt=inkTime;
        if(look.theme==='ink')wetUntil=inkTime+3;
      }
      a.selected=selected;a.theme=look.theme;
      a.star=look.theme==='space'?R.stellarProfile(ix,k,Math.max(seenAt.get(k)||0,n.updated||0),openedAt):null;
      if(a.body!==n.body){
        a.body=n.body;a.format=null;v.setAttribute('aria-label',first(k,64));
        const cut=n.body.trim().split('\n');a.title=cut.shift();a.rest=cut.join('\n');
      }
      const cls='point'+(n.pin?' pinned':'')+(activeSet.has(k)?' active':'')+(common.has(k)?' shared':'');
      if(v.className!==cls)v.className=cls;
      if(a.outside)v.classList.add('offscreen');
      const colors=look.theme+'|'+look.bg+'|'+list.map(g=>g.ink).join();
      if(colors!==a.colors){
        const hue=A.accent(ink,look);v.style.setProperty('--dot',hue);v.style.setProperty('--mist',hue+'25');a.colors=colors;
        b.style.background=list.length>1?'conic-gradient('+list.map((g,i)=>g.ink+' '+100*i/list.length+'% '+100*(i+1)/list.length+'%').join(',')+')':'';
      }
      const handle=!lens&&!source&&chosen.length===1&&chosen[0]===k&&!edit;
      if(handle&&!a.handle){a.handle=put(v,'button','handle','+');a.handle.dataset.start=k;a.handle.title='拖到另一个想法，或拖到空处写下新想法'}
      if(!handle&&a.handle){a.handle.remove();a.handle=null}
      Object.assign(a,{n,list,ink,i:items.length,dim:false,major:n.pin||list.some(g=>g.ids[0]===k)});
      onPage.set(k,a);items.push(a);
    }
    if(!items.length&&!edit){
      emptyNotice=div(nodes,'empty');put(emptyNotice,'b','','从一个想法开始');put(emptyNotice,'span','','双击任意空白处，写下第一句话');
    }
    for(const e of (lens?lens.edges:ix.edges.get(pid)||[])){
      const a=onPage.get(e.a),b=onPage.get(e.b);if(!a||!b)continue;
      const v=oldLines.get(e.id)?.v||put(wires,'button','strand');
      oldLines.delete(e.id);v.dataset.edge=e.id;v.title=e.why||e.word||'编辑联系';
      if(v.textContent!==(e.word||'联系'))v.textContent=e.word||'联系';
      v.style.display='none';
      curves.push({e,a,b,v,ink:A.accent(e.tint||(a.list.some(g=>b.list.includes(g))&&a.ink)||(look.theme==='space'?'#708acc':look.theme==='ink'?'#536768':'#6f9c8d'),look),i:curves.length});
    }
    for(const bucket of [old,oldLabels,oldLines])for(const v of bucket.values())v.v.remove();
    redrawNow();
    if (leaving) fly(false, from);
    else queuePreviews();
  }
  function redrawNow() {
    if (renderReq) cancelAnimationFrame(renderReq);
    animate(performance.now());
  }
  function layout(){
    const z=cam.z,previous=level;
    level=M.band(z,level);
    const step=Math.round([12,13,16,19,22][level]*look.size/16);
    const key=level+':'+Math.round(Math.log(z)*15)+':'+(pathActive?'p':'');
    if(key===lastZ)return;
    const measure=lastZ===-2||previous!==level;
    lastZ=key;
    if(measure){
    const onPageView=pg().views||{};
    for(const l of labels)l.v.style.fontSize=Math.round([13,13,14,16,18][level]*look.size/16)+'px';
    for(const a of items){
      const {v,b,text,sub,n,k,major}=a;
      const hot=activeSet.has(k),onPath=pathActive&&pathNodes.has(k);
      v.classList.toggle('resolved',look.theme==='space'&&level===4);
      a.rank=hot?7:n.pin?6:common.has(k)?5:onPath?4:major?3:neighbors.has(k)?2:1;
      const mode=onPageView[k]||'auto',alias=mode==='text'?'':n.alias||'';
      const show=mode!=='dot'&&(hot||n.pin||mode!=='auto'||!!lens||(level>0&&(level>=2||major||onPath||!a.list.length)));
      const length=[10,11,16,26,44][level],sz=n.pin?16:major?12:level<2?7:9;
      const format=JSON.stringify([level,n.pin,major,show,alias,mode,look.size,look.font,look.theme]);
      if(a.format!==format){
        a.format=format;
        v.style.fontSize=(n.pin?Math.round(step*1.28):step)+'px';
        v.style.maxWidth=Math.round([166,176,n.pin?298:223,286,340][level]*Math.min(1.25,look.size/16))+'px';
        v.style.width='max-content';v.style.minWidth='20px';v.style.paddingTop=look.theme==='space'&&level===4?'59px':n.pin?'21px':'16px';
        b.style.width=b.style.height=sz+'px';
        const title=alias||a.title||single(a.body);
        const brief=show?clip(title,mode==='name'?28:alias?Math.max(length,20):length):'';
        if(text.textContent!==brief)text.textContent=brief;
        const expanded=mode==='detail'||(!['name','dot'].includes(mode)&&level>=3);
        const extra=alias?a.body:(Array.from(title).slice(length).join('')+'\n'+a.rest).trim();
        const more=expanded&&show?clip(extra,mode==='detail'||level===4?210:58):'';
        if(sub.textContent!==more)sub.textContent=more;
        sub.style.display=more?'block':'none';
      }
      a.candidate=show;
    }
    // Visibility does not affect measurements. Do not measure inside the animation loop.
    for(const it of items.concat(labels)){it.w=it.v.offsetWidth;it.h=it.v.offsetHeight}
    layoutOrder=items.slice().sort((a,b)=>b.rank-a.rank||a.i-b.i);
    }
    const blocked=new M.Blocks(128),p=pg(),Z=Math.exp((Math.round(Math.log(z)*15)-.5)/15);
    for(const a of layoutOrder){
      const [x,y]=p.xy[a.k],r=[x*Z-a.w/2-8,y*Z+5,a.w+16,a.h+3];
      const silent=!a.candidate||blocked.hits(r);
      if(!silent)blocked.put(r);
      a.silent=silent;a.dim=silent&&level===0&&!activeSet.has(a.k);
      a.v.classList.toggle('dotOnly',silent);
    }
    // Resolve group label offsets from fixed world coordinates, never from a drifting dot.
    for(const l of labels){
      const q=bounds(l.g.ids.map(k=>p.xy[k])),w=l.w,h=l.h;
      let placed=false;
      for(const [dx,dy] of [[0,0],[0,-1],[.75,0],[-.75,0],[0,-2],[1,-1],[-1,-1]]){
        const x=q.x*Z+dx*w-w/2,y=q.t*Z-clamp(45*Z,34,76)+dy*(h+6)-h/2;
        const r=[x-6,y-3,w+12,h+8];if(blocked.hits(r))continue;
        blocked.put(r);l.dx=dx*w;l.dy=dy*(h+6);placed=true;break;
      }
      l.hide=!placed&&!clusters.includes(l.g.id);l.v.style.visibility=l.hide?'hidden':'';
    }
  }
  function dot(c, x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fill();
  }
  function cloud(c, pts, ink, idx, alpha, z, t, groupId) {
    if (!pts.length) return;
    const b = bounds(pts),
      x = b.x,
      y = b.y + 11 * z,
      rx = b.w * 0.57 + 133 * z,
      ry = b.h * 0.58 + 95 * z;
    scene.group(c,x,y,rx,ry,ink,idx,alpha,level,c!==washes,groupId);
    if(c===washes)currents.add(groupId,x,y,rx,ry,ink,alpha,level);
  }
  function miniProjection(p, w, h) {
    const r = bounds(Object.values(p.xy));
    return { r, s: Math.min(w / (r.w + 302), h / (r.h + 239)) };
  }
  function mini(
    c,
    p,
    x,
    y,
    w,
    h,
    d,
    groups = S.groups(d, p.id),
    edges = d.edges,
    view = miniProjection(p, w, h)
  ) {
    const { r, s } = view;
    const pos = k => [x + (p.xy[k][0] - r.x) * s, y + (p.xy[k][1] - r.y) * s],
      colors = {};
    const skyMap=look.theme==='space'&&scene.night;
    scene.galaxy(c,x,y,w*1.13,h*1.33,p.id);
    if (!Object.keys(p.xy).length) {
      if(look.theme==='white')scene.group(c,x,y,54,34,'#6d9b8c',0,.86,0,true,p.id);
      else if(look.theme!=='space'||!scene.night)dot(c, x, y, 26, '#87ac9f25');
      return;
    }
    let i = 0;
    for (const g of groups) {
      if (g.wash) cloud(c, g.ids.map(pos), g.ink, i++, 1.05, s, 0, g.id);
      for (const k of g.ids) colors[k] = g.ink;
    }
    c.strokeStyle = skyMap?'#c3d7ff5a':A.dark(look.bg)?'#aecbea94':'#6e988e75';
    c.lineWidth = skyMap?.72:1;
    c.beginPath();
    for (const e of edges)
      if (own(p.xy, e.a) && own(p.xy, e.b)) {
        c.moveTo(...pos(e.a));
        c.lineTo(...pos(e.b));
      }
    c.stroke();
    for(const k of Object.keys(p.xy)){
      const pin=d.thoughts[k].pin;
      if(skyMap)scene.starPoint(c,...pos(k),R.indexOf(k),pin,false,pin?1:0,.218,1,0,pin);
      else dot(c,...pos(k),pin?5:3.4,A.accent(colors[k]||'#286b5f',look));
    }
  }
  const atlasNodes=$('atlasNodes'), atlasLinks=$('atlasLinks'), linkInk=atlasLinks.getContext('2d');
  const atlasFx=$('atlasFx')||(()=>{const v=put(atlas,'canvas');v.id='atlasFx';return v})();
  const fxInk=atlasFx.getContext('2d');
  const previews=new Map(),visible=new Map(),badges=new Map(),pageW=374,pageH=246;
  let atlasXY=null,atlasModel=null,atlasReq=0,atlasAnimReq=0,atlasOld=performance.now(),atlasTime=0,atlasBridges=[],
      flight=null,showingAtlas=false,idlePreview=0,
      wheelEntry=-Infinity, mapHover='', mapDirty=true, mapPlan=[],atlasLast='', lastWorldId='';
  const mapPoint=pt=>project(pt,worldCam);
  function cancelPreviews(){
    if(idlePreview){if(window.cancelIdleCallback)cancelIdleCallback(idlePreview);else clearTimeout(idlePreview)}
    idlePreview=0;
  }
  function invalidatePreviews(keys){
    cancelPreviews();atlasModel=null;mapDirty=true;
    if(!keys){previews.clear();visible.clear();atlasNodes.replaceChildren();badges.clear();return}
    for(const id of keys){previews.delete(id);const m=visible.get(id);if(m){m.v.remove();visible.delete(id)}}
  }
  function loadPositions(){
    if(atlasModel===stable&&atlasXY)return;
    scene.catalog(db.pages);
    atlasXY=M.positions(db.pages);atlasModel=stable;
  }
  function mapFit(){
    loadPositions();
    const r=bounds([...atlasXY.values()]);
    return {x:r.x,y:r.y,z:clamp(Math.min((W-68)/(r.w+pageW+46),(H-216)/(r.h+pageH+42)),.01,1.14)};
  }
  function mapZoom(f,x=W/2,y=H/2,key=''){
    if(!world||!worldCam)return;
    if(f>1&&key&&worldCam.z>=1.24&&performance.now()-wheelEntry>155){go(key);return}
    const [u,v]=unproject(x,y,worldCam),z=clamp(worldCam.z*f,.01,1.68);
    worldCam={x:u-(x-W/2)/z,y:v-(y-H/2)/z,z};requestMap();stashView();
  }
  function mapHome(){worldCam=mapFit();requestMap();stashView()}
  function mapCenter(){
    loadPositions();const [x,y]=atlasXY.get(pid);worldCam={x,y,z:1};requestMap();stashView()
  }
  function previewFor(p){
    let m=previews.get(p.id);
    if(m){previews.delete(p.id);previews.set(p.id,m);return m}
    const groups=ix.groups.get(p.id)||[],edges=ix.edges.get(p.id)||[];
    const v=document.createElement('button'),canvas=put(v,'canvas');
    v.className='mini';v.dataset.page=p.id;v.title=p.title+' · 拖动摆放，单击进入，Shift 多选';
    v.setAttribute('aria-label',p.title);
    const scale=Math.min(1.5,ratio),h=184;
    canvas.width=Math.ceil(pageW*scale);canvas.height=Math.ceil(h*scale);
    const c=canvas.getContext('2d');c.scale(scale,scale);
    const view=miniProjection(p,pageW-28,h-18);
    mini(c,p,pageW/2,h/2,pageW-28,h-18,db,groups,edges,view);
    const {r,s}=view;
    const pos=k=>[pageW/2+(p.xy[k][0]-r.x)*s,h/2+(p.xy[k][1]-r.y)*s];
    const metaGroups=[],metaColors={};
    for(const g of groups){
      for(const k of g.ids)metaColors[k]=g.ink;
      if(!g.wash||!g.ids.length)continue;
      const pts=g.ids.filter(k=>own(p.xy,k)).map(pos);
      if(!pts.length)continue;
      const b=bounds(pts);
      metaGroups.push({
        id:g.id,x:b.x,y:b.y+11*s,rx:b.w*.57+133*s,ry:b.h*.58+95*s,
        ink:g.ink,alpha:1.05,seed:R.indexOf(g.id)
      });
    }
    const allKeys=Object.keys(p.xy);
    const pinned=allKeys.filter(k=>db.thoughts[k]?.pin);
    const rest=allKeys.filter(k=>!db.thoughts[k]?.pin);
    const step=Math.max(1,Math.ceil(rest.length/Math.max(1,56-pinned.length)));
    const sampled=[...pinned,...rest.filter((_,i)=>i%step===0)].slice(0,60);
    const metaPts=sampled.map(k=>{
      const [px,py]=pos(k);
      return {x:px,y:py,ink:metaColors[k]||'#286b5f',pin:!!db.thoughts[k]?.pin,seed:R.indexOf(k)};
    });
    const metaEdges=[];
    for(const e of edges){
      if(metaEdges.length>=40)break;
      if(e.dash||!own(p.xy,e.a)||!own(p.xy,e.b))continue;
      const [ax,ay]=pos(e.a),[bx,by]=pos(e.b);
      const ink=e.tint||metaColors[e.a]||metaColors[e.b]||'#6f9c8d';
      metaEdges.push([ax,ay,bx,by,ink,e.dir||0]);
    }
    const meta={seed:R.indexOf(p.id),groups:metaGroups,pts:metaPts,edges:metaEdges};
    const title=put(v,'span','',clip(p.title,18));
    put(v,'small','',groups.length+' 篇笔记 · '+allKeys.length+' 个想法');
    m={p,v,canvas,title,view,meta};previews.set(p.id,m);
    if(previews.size>48){
      for(const [k] of previews)if(!visible.has(k)&&k!==p.id){previews.delete(k);break}
    }
    return m;
  }
  function markMini(m){
    if(!m)return;
    const sel=marked.includes(m.p.id);
    m.v.classList.toggle('picked',sel);m.v.classList.toggle('currentPage',m.p.id===pid);
    m.v.setAttribute('aria-pressed',String(sel));
  }
  function requestMap(){
    if(!world||atlasReq)return;
    atlasReq=requestAnimationFrame(()=>{atlasReq=0;if(world)drawMap()});
  }
  function inRange(x,y,w,h){return x+w>=0&&y+h>=0&&x-w<=W&&y-h<=H}
  function requestedPages(){
    const c=worldCam||mapFit();
    const list=[];
    for(const p of db.pages){
      const [x,y]=project(atlasXY.get(p.id),c);
      if(inRange(x,y,pageW*c.z*.55,pageH*c.z*.58))list.push({p,x,y,dist:p.id===pid?-1:Math.abs(x-W/2)+Math.abs(y-H/2)});
    }
    return list.sort((a,b)=>a.dist-b.dist)
  }
  function queuePreviews(){
    if(idlePreview||document.hidden||edit||busy||flight)return;
    const plan=()=>{
      idlePreview=0;
      if(busy||edit||flight||document.hidden)return;
      loadPositions();
      const list=world?mapPlan:requestedPages().slice(0,12);
      if((worldCam||mapFit()).z<.4)return;
      let made=0;
      for(const m of list.slice(0,48)){
        if(previews.has(m.p.id))continue;
        previewFor(m.p);made++;if(made>=2)break;
      }
      if(made){if(world)requestMap();else queuePreviews()}
    };
    idlePreview=window.requestIdleCallback?requestIdleCallback(plan,{timeout:85}):setTimeout(plan,36);
  }
  function bridgeMenu(anchor,key){
    close();
    const bridge=ix.bridges.find(b=>b.l+':'+b.r===key);
    if(!bridge)return;
    const {l,r,pairs}=bridge;
    div(pop,'cap',ix.pages.get(l).title+'  ·  '+ix.pages.get(r).title);
    for(const pair of pairs){
      const e=pair.e, reverse=pair.l!==l, a=reverse?e.b:e.a,b=reverse?e.a:e.b;
      const arrow=!e.dir?'—':e.dir===2?'↔':reverse?'←':'→';
      const rowEl=div(pop,'bridgeRow');
      const travel=(from,to,src,dest)=>{
        close();go(src,from);pushBack({pid:src,k:from,route:[],cam:{...goal}});
        go(dest,to,false);route=[from,to];rebuildPathIndex();lastZ=-2;toolbar();redrawNow();
      };
      btn(rowEl,first(a,12),'',()=>travel(b,a,r,l),db.thoughts[a].body);
      put(rowEl,'span','',arrow+' '+clip(e.word||'联系',9));
      btn(rowEl,first(b,12),'',()=>travel(a,b,l,r),db.thoughts[b].body);
      if(e.why)div(pop,'cap',clip(e.why,90));
    }
    div(pop,'cap','单击任意一端，沿线前往该想法');
    placePop(anchor,438);
  }
  function drawMap(){
    loadPositions();
    if(!worldCam)worldCam=mapFit();
    scene.view(worldCam,true,!reduced.matches&&look.motion>0);
    const c=linkInk,z=worldCam.z;
    if(look.theme==='space'&&scene.night){
      const k=clamp(z*6.24,.38,2.46);
      atlas.style.setProperty('--cluster-scale',k);
      atlas.style.setProperty('--cluster-shift',(-13*Math.max(0,k-1))+'px');
    }
    if(atlasLinks.width!==Math.round(W*ratio)||atlasLinks.height!==Math.round(H*ratio)){
      atlasLinks.width=Math.round(W*ratio);atlasLinks.height=Math.round(H*ratio);
      atlasLinks.style.width=W+'px';atlasLinks.style.height=H+'px';
    }
    if(atlasFx.width!==Math.round(W*ratio)||atlasFx.height!==Math.round(H*ratio)){
      atlasFx.width=Math.round(W*ratio);atlasFx.height=Math.round(H*ratio);
      atlasFx.style.width=W+'px';atlasFx.style.height=H+'px';
    }
    c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,W,H);
    const out=requestedPages(),keep=new Set(out.map(m=>m.p.id));
    for(const [id,m] of visible)if(!keep.has(id)){m.v.remove();visible.delete(id)}
    const taken=new M.Blocks(115);
    mapPlan=z>=.4?out.slice(0,48):[];
    let budget=2;
    for(let i=0;i<out.length;i++){
      const {p,x,y}=out[i];
      let m=visible.get(p.id),full=z>=.4&&i<48;
      if(full&&!previews.has(p.id)&&budget>0){previewFor(p);budget--}
      const ready=full&&previews.has(p.id);
      if(m&&((!m.lite)!==ready)){m.v.remove();visible.delete(p.id);m=null}
      if(!m){
        if(ready)m=previewFor(p);
        else{
          const v=put(atlasNodes,'button','mini lite');
          v.dataset.page=p.id;v.title=p.title;v.setAttribute('aria-label',p.title);
          const symbol=put(v,'i');
          if(look.theme==='space'&&scene.night)scene.thumbnail(symbol,p.id);
          const title=put(v,'span','',clip(p.title,10));
          m={v,p,lite:true,title,symbol};
        }
        visible.set(p.id,m);atlasNodes.appendChild(m.v);
      }
      m.x=x;m.y=y;markMini(m);
      if(m.lite){
        const titleWidth=Math.min(156,Math.max(46,15*[...p.title].length+12));
        const r=[x-titleWidth/2,y-6,titleWidth,43],show=!taken.hits(r)||p.id===pid||marked.includes(p.id);
        if(show)taken.put(r);
        m.title.style.visibility=show?'':'hidden';
        m.v.style.width=show?titleWidth+'px':'18px';
        m.v.style.transform='translate3d('+Math.round(x-(show?titleWidth:18)/2)+'px,'+Math.round(y-9)+'px,0)';
      }else{
        const k=z;
        m.v.style.transform='translate3d('+Math.round(x-k*pageW/2)+'px,'+Math.round(y-k*pageH/2)+'px,0) scale('+k+')';
        taken.put([x-159*k,y-92*k,318*k,202*k]);
      }
    }
    const used=new Set();
    atlasBridges=[];
    for(const br of ix.bridges){
      if(!keep.has(br.l)&&!keep.has(br.r))continue;
      const [x,y]=mapPoint(atlasXY.get(br.l)),[u,v]=mapPoint(atlasXY.get(br.r));
      const dx=u-x,dy=v-y,dis=Math.hypot(dx,dy)||1;
      const hot=mapHover===br.l||mapHover===br.r||marked.includes(br.l)||marked.includes(br.r);
      const bend=Math.min(66,dis*.13);
      const a=[x,y],b=[u,v],m=[(x+u)/2-dy/dis*bend,(y+v)/2+dx/dis*bend];
      const gap=Math.min(.38,(z<.4?10:Math.min(142*z/(Math.abs(dx)/dis||1e-4),87*z/(Math.abs(dy)/dis||1e-4)))/dis);
      const left=along(a,m,b,gap), right=along(a,m,b,1-gap), midpoint=along(a,m,b,.5);
      const ctrl=[2*midpoint[0]-(left[0]+right[0])/2,2*midpoint[1]-(left[1]+right[1])/2];
      const width=hot?2:Math.min(2,.7+.34*Math.log2(br.pairs.length+1));
      const stroke=A.dark(look.bg)?(hot?'#a9d9fe':mapHover?'#99bbe44d':'#91b9ddac'):(hot?'#368568':mapHover?'#7ba59742':'#649d8ab0');
      atlasBridges.push({left,ctrl,right,hot,width,stroke});
      if(z<.3&&!hot)continue;
      let loc;
      for(const t of [.5,.4,.6,.28,.72]){
        const [j,k]=along(a,m,b,t);const rect=[j-15,k-14,30,28];
        if(j<16||k<81||j>W-16||k>H-74||taken.hits(rect))continue;
        taken.put(rect);loc=[j-13,k-12];break;
      }
      if(!loc&&hot&&inRange(...midpoint,0,0))loc=[midpoint[0]-13,midpoint[1]-12];
      if(!loc)continue;
      const key=br.l+':'+br.r;
      let v0=badges.get(key);
      if(!v0){v0=btn(atlasNodes,'','',b=>bridgeMenu(b,key),'','bridgeCount');badges.set(key,v0)}
      const name=ix.pages.get(br.l).title+' ↔ '+ix.pages.get(br.r).title+' · '+br.pairs.length+' 条联系';
      v0.title=name;v0.setAttribute('aria-label',name);v0.textContent=String(br.pairs.length);
      v0.classList.toggle('lit',hot);xy(v0,...loc);used.add(key);
    }
    for(const [k,v] of badges)if(!used.has(k)){v.remove();badges.delete(k)}
    if($('ratio'))$('ratio').textContent=Math.round(z*100)+'%';
    renderAtlasMotion(atlasTime);
    wakeAtlas();
    queuePreviews();
  }
  function stopAtlasMotion(){
    if(atlasAnimReq)cancelAnimationFrame(atlasAnimReq);
    atlasAnimReq=0;
  }
  function atlasStill(){
    return !world||!!flight||paused||reduced.matches||document.hidden||!!veil.children.length||look.motion<=0;
  }
  function renderAtlasMotion(t){
    if(!world||!worldCam)return;
    const strength=reduced.matches?0:look.motion/100;
    const z=worldCam.z;
    const c=linkInk;
    c.setTransform(ratio,0,0,ratio,0,0);
    c.clearRect(0,0,W,H);
    scene.atlasAtmosphere(c,W,H,t,strength,worldCam);
    for(let i=0;i<atlasBridges.length;i++){
      const br=atlasBridges[i];
      c.beginPath();c.moveTo(...br.left);
      c.quadraticCurveTo(...br.ctrl,...br.right);
      c.lineWidth=br.width;c.strokeStyle=br.stroke;c.stroke();
      if(strength>0){
        const q=(t*(br.hot?.28:.15)+i*.29)%1;
        const u=(1-Math.cos(tau*q))/2;
        const pt=along(br.left,br.ctrl,br.right,u);
        const pulse=A.dark(look.bg)?(br.hot?'#d2eeff':'#99cdfa'):(br.hot?'#2f8365':'#5f9a86');
        c.fillStyle=pulse+'38';c.beginPath();c.arc(pt[0],pt[1],br.hot?5.2:3.6,0,tau);c.fill();
        c.fillStyle=A.dark(look.bg)?'#eef7ff':pulse;c.beginPath();c.arc(pt[0],pt[1],br.hot?2.2:1.6,0,tau);c.fill();
      }
    }
    const f=fxInk;
    f.setTransform(ratio,0,0,ratio,0,0);
    f.clearRect(0,0,W,H);
    if(strength<=0)return;
    let richBudget=16,liteBudget=36;
    for(const m of visible.values()){
      const hovered=mapHover===m.p.id;
      if(m.lite){
        if(m.symbol&&look.theme==='space'&&scene.night)scene.thumbnail(m.symbol,m.p.id,t*strength);
        if(liteBudget-->0)scene.atlasLite(f,m.x,m.y,R.indexOf(m.p.id),m.p.id===pid,t,strength,hovered);
      }else{
        scene.atlasThumbnail(f,m,z,t,strength,richBudget-->0,hovered);
      }
    }
  }
  function animateAtlas(now){
    atlasAnimReq=0;
    if(atlasStill())return;
    const dt=Math.min(.041,Math.max(.001,(now-atlasOld)/1000));
    atlasOld=now;
    if(!busy)atlasTime+=dt;
    renderAtlasMotion(atlasTime);
    if(!atlasStill())wakeAtlas();
  }
  function wakeAtlas(){
    if(atlasStill()){stopAtlasMotion();return}
    if(!atlasAnimReq){
      atlasOld=performance.now();
      atlasAnimReq=requestAnimationFrame(animateAtlas);
    }
  }

  function setupMini(reveal){
    cancelPreviews();loadPositions();
    if(!worldCam)worldCam=mapFit();
    if(reveal){
      const pos=atlasXY.get(pid),[x,y]=mapPoint(pos);
      if(!inRange(x,y,0,0)){worldCam={x:pos[0],y:pos[1],z:worldCam.z}}
    }
    stage.style.cursor='';atlas.hidden=atlas.inert=false;drawMap();
  }
  function stopFlight(){
    if(atlasReq)cancelAnimationFrame(atlasReq);atlasReq=0;
    stopAtlasMotion();
    if(flight)cancelAnimationFrame(flight.req);
    flight=null;stage.removeAttribute('data-flight');
    pageLayer.style.transform=pageLayer.style.opacity=atlas.style.opacity='';
  }
  function settleLayers(){
    stopFlight();pageLayer.hidden=pageLayer.inert=world;atlas.hidden=atlas.inert=!world;
    if(!world){wake();queuePreviews()}else{wakeAtlas();queuePreviews()}
  }
  function fly(entering,previous){
    const m=visible.get(pid);
    if(!m||reduced.matches||paused||document.hidden){settleLayers();return}
    const origin=project([bounds(Object.values(pg().xy)).x,bounds(Object.values(pg().xy)).y]);
    const z=clamp((m.view?.s||.12)*worldCam.z/cam.z,.04,1);
    const dest={x:m.x,y:m.y-(m.lite?0:31*worldCam.z),z,a:1},src={x:origin[0],y:origin[1],z:1,a:0};
    const start=previous||(entering?src:dest),end=entering?dest:src,t0=performance.now();
    flight={id:pid};stage.setAttribute('data-flight','');
    pageLayer.inert=entering;atlas.inert=!entering;
    function step(now){
      const t=clamp((now-t0)/(previous?150:260),0,1);
      if(t>=1||paused||document.hidden||reduced.matches){settleLayers();return}
      const f=t*t*(3-2*t),x=mix(start.x,end.x,f),y=mix(start.y,end.y,f),k=mix(start.z,end.z,f),opacity=mix(start.a,end.a,f);
      flight.pose={x,y,z:k,a:opacity};
      pageLayer.style.transform='translate3d('+(x-k*src.x)+'px,'+(y-k*src.y)+'px,0) scale('+k+')';
      pageLayer.style.opacity=1-opacity;atlas.style.opacity=opacity;flight.req=requestAnimationFrame(step);
    }
    step(t0)
  }

  // Cache projections of unmoving geometry. Keep all endpoints available for
  // box selection and long curves crossing the viewport from off-screen.
  let viewKey='',frameItems=[],frameCurves=[],frameGroups=[],layoutOrder=[];
  function projectVisible(coords){
    const free=!busy&&!springs.size;
    const id=free?[cam.x,cam.y,cam.z,W,H,lastZ].join('/'):'';
    if(free&&id===viewKey)return;
    viewKey=id;frameItems=[];frameCurves=[];
    for(const a of items){
      const u=project(coords[a.k]);
      a.base=u;points[a.k]=u;
      // Guard band covers max floating amplitude plus selection attraction.
      const outside=!springs.has(a.k)&&!inRange(u[0],u[1],a.w/2+74,a.h+80);
      if(outside){
        if(!a.outside){a.outside=true;a.v.style.visibility='hidden';a.v.classList.add('offscreen')}
      }else frameItems.push(a);
    }
    for(const line of curves){
      const a=line.a.base,b=line.b.base;
      if(!free||!(Math.max(a[0],b[0])< -96||Math.min(a[0],b[0])>W+96||
        Math.max(a[1],b[1])< -96||Math.min(a[1],b[1])>H+96))frameCurves.push(line);
      else if(line.v.style.display!=='none')line.v.style.display='none';
    }
  }
  function animate(now) {
    renderReq = 0;
    if (world || flight) return;
    const dt = Math.min(0.041, Math.max(0.001, (now - old) / 1000));
    old = now;
    const still = paused || reduced.matches || document.hidden || edit || !!veil.children.length;
    if (!still && !busy && !over && !overLine && now >= hold && look.motion>0) motion += dt;
    if (!still && look.motion>0) ambientTime += dt;
    const wet=look.theme==='ink'&&!still&&!busy&&look.motion>0&&inkTime<wetUntil;
    if(wet)inkTime+=dt;
    const moving =
      Math.abs(goal.z - cam.z) > 0.0004 || Math.hypot(cam.x - goal.x, cam.y - goal.y) * cam.z > 0.12;
    const rate = pendingOverview ? 40 : 14;
    const f = still || !moving ? 1 : 1 - Math.exp(-dt * rate);
    const nextZ = mix(cam.z, goal.z, f);
    if (zoomAnchor && moving) {
      cam = {
        x: zoomAnchor.wx - (zoomAnchor.sx - W / 2) / nextZ,
        y: zoomAnchor.wy - (zoomAnchor.sy - H / 2) / nextZ,
        z: nextZ,
      };
    } else {
      cam = { x: mix(cam.x, goal.x, f), y: mix(cam.y, goal.y, f), z: nextZ };
      if (!moving) zoomAnchor = null;
    }

    if (pendingOverview && cam.z <= Math.min(0.36, normal * 0.82) + 0.003) {
      enterOverviewFromWheel();
      return;
    }

    if(pendingRead&&cam.z>=3.52&&goal.z>=3.60&&!busy&&!edit){
      const {k,origin}=pendingRead;
      pendingRead=null;goal={...cam};enterReading(k,origin);
    }
    const percent=Math.round(cam.z*100)+'%',indicator=$('ratio');
    if(indicator&&indicator.textContent!==percent)indicator.textContent=percent;
    const t = motion, at = ambientTime,
      z = cam.z, strength=reduced.matches?0:look.motion/100;
    layout();
    scene.view(cam,false,strength>0,hasNebula);
    // The ink and nebula are attached to page coordinates. Never rasterize them again just because a glyph floats.
    const stableWash=!moving&&!busy&&!springs.size;
    const id=stableWash?[cam.x,cam.y,z,level,pathActive].join('/'):''; 
    const drawWash=!stableWash||id!==washKey;
    washKey=id;
    if(drawWash)washes.clearRect(0,0,W,H);
    lines.clearRect(0, 0, W, H);
    const roots = !lens && activeSet.size > 0,
      hover = over && !busy ? over : '';
    if(hover!==lastHover){
      lastHover=hover;hoverSet=hover?new Set(connections(hover).map(a=>a.t)):null;
    }
    const touches=hoverSet, coords=pg().xy,anchor=roots?project(coords[activeSet.values().next().value]):null;
    projectVisible(coords);
    for (const a of frameItems) {
      const { k, i, v, n } = a,
        u = a.base.slice(),
        s = springs.get(k),
        p = i * 2.137;
      if (s) {
        for (const dim of ['x', 'y']) {
          const V = 'v' + dim;
          s[V] += ((s['t' + dim] - s[dim]) * 112 - 19 * s[V]) * dt;
          s[dim] += s[V] * dt;
          u[dim === 'x' ? 0 : 1] += s[dim] * z;
        }
        if (!busy && Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.vx) + Math.abs(s.vy) < 0.05)
          springs.delete(k);
      }
      if(s)a.base=[u[0],u[1]];
      if (!n.pin && !reduced.matches) {
        const amp = clamp(z, 0.48, 1.35)*strength;
        u[0] += amp * 4 * Math.sin(0.63 * t + p);
        u[1] += amp * 3.7 * Math.cos(0.78 * t + 0.7 * p);
      }
      if (!pathActive && roots && !n.pin && !busy && !edit && !paused && !reduced.matches && neighbors.has(k)) {
        const origin=anchor;
        u[0] += clamp((origin[0] - u[0]) * 0.033, -10, 10);
        u[1] += clamp((origin[1] - u[1]) * 0.033, -9, 9);
      }
      points[k] = u;
      const outside=!inRange(u[0],u[1],a.w/2+23,a.h+32);
      if(a.outside!==outside){a.outside=outside;v.style.visibility=outside?'hidden':'';v.classList.toggle('offscreen',outside)}
      if(outside)continue;
      xy(v,u[0]-a.w/2,u[1]-6);
      const opacity =
        edit?.k === k
          ? '0'
          : pathActive
            ? pathNodes.has(k) || activeSet.has(k) || hover === k
              ? '1'
              : '0.32'
            : a.dim
              ? '.42'
              : activeSet.has(k) || hover === k || touches?.has(k)
                ? '1'
                : roots
                  ? neighbors.has(k)
                    ? '1'
                    : '.32'
                  : hover
                    ? '.67'
                    : '1';
      if(a.opacity!==opacity){v.style.opacity=opacity;a.opacity=opacity}
    }
    if(drawWash){
      frameGroups=[];
      labels.forEach((label,i)=>{
        const {g,v,w,h}=label;
        const bases=g.ids.map(k=>onPage.get(k).base),b=bounds(bases);
        const active=clusters.includes(g.id)||g.ids.some(k=>activeSet.has(k));
        const alpha=pathActive?.32:roots&&!active?.49:1;
        if(g.wash&&inRange(b.x,b.y,b.w*.9+300,b.h*.9+212)){
          const zz=clamp(z,.35,1.4);
          cloud(washes,bases,g.ink,i,alpha,zz,0,g.id);
          frameGroups.push({id:g.id,x:b.x,y:b.y+11*zz,rx:b.w*.57+133*zz,ry:b.h*.58+95*zz,ink:g.ink,alpha});
        }
        const left=b.x-w/2+(label.dx||0),top=b.t-h/2-clamp(45*z,34,76)+(label.dy||0);
        label.box=[left,top,w,h];xy(v,left,top);
        const labelOpacity=String(look.opacity/100*(pathActive?(clusters.includes(g.id)?1:.32):roots&&!active?.54:1));
        if(label.opacity!==labelOpacity){label.opacity=labelOpacity;v.style.opacity=labelOpacity}
      });
    }
    if(drawWash){
      if(look.theme==='space'&&!hasNebula)currents.sky(scene);
      currents.sync(scene);
    }
    currents.step(at,strength);
    if(drawWash&&look.theme==='space'&&scene.night){
      for(const a of frameItems)if(!a.outside&&!a.silent){
        const offset=level===4?53:a.n.pin?15:10,height=Math.max(18,a.h-6-offset);
        scene.quiet(washes,a.base[0],a.base[1]+offset+height/2,a.w,height);
      }
      for(const l of labels)if(!l.hide){
        const [x,y,w,h]=l.box;
        scene.quiet(washes,x+w/2,y+h/2,w,h);
      }
    }
    if(look.theme==='white'){
      scene.whiteBreeze(lines,W,H,at,strength,cam,frameGroups,z);
    }else if(look.theme==='space'&&scene.night){
      scene.spaceCosmos(lines,W,H,at,strength,cam,z,level,frameGroups,frameItems,points,activeSet);
    }
    drawEdges(hover, at, z, roots);
    if(look.theme!=='white'){
      for(const a of frameItems){
        if(a.outside||a.opacity==='0')continue;
        const [x,y]=points[a.k],priority=a.major||a.selected||hover===a.k;
        if(look.theme==='ink'){
          scene.inkPoint(lines,x,y,a.seed,a.ink,priority,level,+a.opacity,strength>0?inkTime-a.wetAt:12);
        }else if(scene.night){
          const twin=a.star?.pair;
          if(twin&&a.k<twin&&onPage.has(twin)&&!onPage.get(twin).outside)
            scene.doubleLight(lines,points[a.k],points[twin],Math.min(+a.opacity,+onPage.get(twin).opacity));
          scene.starPoint(lines,x,y,a.seed,priority,a.selected&&activeSet.size===1,level,z,+a.opacity,at,!!a.n.pin,a.star);
        }
      }
    }
    if (busy?.kind === 'link' || (source && lastPointer)) {
      const p = points[busy?.k || source],
        q = busy?.end || lastPointer;
      if (p && q) {
        lines.beginPath();
        lines.moveTo(...p);
        lines.lineTo(...q);
        lines.strokeStyle = '#38735e';
        lines.lineWidth = 1.7;
        lines.setLineDash([5, 5]);
        lines.stroke();
        lines.setLineDash([]);
      }
    }
    if(!reading&&!lens&&!moving&&!busy&&!edit&&!pendingOverview){
      const sig=pid+':'+cam.x+':'+cam.y+':'+cam.z;
      if(sig!==paintedView){paintedView=sig;stashView();queuePreviews()}
    }
    const ambientAlive=strength>0&&!still&&(currents.active.size||look.theme==='white'||(look.theme==='space'&&scene.night));
    const floating=strength>0&&!still&&!busy&&!over&&!overLine&&(items.length||labels.length);
    if(!document.hidden&&(ambientAlive||floating||moving||wet||springs.size||pendingOverview))wake();
  }
  function wake() {
    if (!world && !flight && !renderReq) renderReq = requestAnimationFrame(animate);
  }
  function along(a, m, b, t) {
    return [0, 1].map(i => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * m[i] + t * t * b[i]);
  }
  function arrow(c, a, b) {
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    c.beginPath();
    c.moveTo(b[0] - 7 * Math.cos(ang - 0.48), b[1] - 7 * Math.sin(ang - 0.48));
    c.lineTo(...b);
    c.lineTo(b[0] - 7 * Math.cos(ang + 0.48), b[1] - 7 * Math.sin(ang + 0.48));
    c.stroke();
  }
  function drawEdges(hover, t, z, roots) {
    const c = lines,
      spots = [];
    const occupied=new M.Blocks(104);
    for(const a of frameItems)if(!a.outside&&!a.silent){
      const box=[a.base[0]-a.w/2-6,a.base[1]+8,a.w+12,Math.max(0,a.h-6)];spots.push(box);occupied.put(box);
    }
    for(const a of labels)if(!a.hide){spots.push(a.box);occupied.put(a.box)}
    glyphs = [];
    for (const line of frameCurves) {
      const { e, ink, i, v } = line,
        a = points[e.a],
        b = points[e.b],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        r = Math.hypot(dx, dy) || 1;
      if(Math.max(a[0],b[0])< -44||Math.min(a[0],b[0])>W+44||Math.max(a[1],b[1])< -44||Math.min(a[1],b[1])>H+44){
        if(v.style.display!=='none')v.style.display='none';continue
      }
      const bend = (i % 2 ? 1 : -1) * Math.min(37, r * 0.114),
        m = [(a[0] + b[0]) / 2 - (dy / r) * bend, (a[1] + b[1]) / 2 + (dx / r) * bend];
      const isHover = overLine === e.id || hover === e.a || hover === e.b,
        here = activeSet.has(e.a) || activeSet.has(e.b),
        onPath = pathActive && pathEdges.has(e.id),
        hot = pathActive ? onPath || isHover : isHover || here;
      const baseWidth = [0, 0.85, 1.24, 2.04][e.width] * clamp(z, 0.78, 1.25);
      if (pathActive) {
        c.globalAlpha = onPath ? 0.94 : isHover ? 0.75 : 0.11;
        c.lineWidth = baseWidth + (onPath ? 0.65 : isHover ? 0.5 : 0);
      } else {
        c.globalAlpha = hot ? 0.95 : roots ? 0.18 : e.dash ? 0.48 : 0.65;
        c.lineWidth = ([0, 0.85, 1.24, 2.04][e.width] + (hot ? 0.86 : 0)) * clamp(z, 0.78, 1.25);
      }
      if(level===0&&!hot&&!onPath)c.globalAlpha*=.38;
      c.strokeStyle = ink;
      c.setLineDash(e.dash ? [4.3, 5.5] : []);
      c.beginPath();
      c.moveTo(...a);
      c.quadraticCurveTo(...m, ...b);
      if(look.theme==='ink'&&!e.dash&&r>28){
        scene.brush(c,a,m,b,c.lineWidth,dy/r,dx/r);
      }else{
        if(look.theme==='space'){c.globalAlpha*=hot?.74:.61;c.lineWidth*=hot?.67:.8}
        c.stroke();
      }
      c.setLineDash([]);
      if (e.dir && r > 42) {
        const f = 1 - Math.min(0.28, 19 / r);
        arrow(c, along(a, m, b, f - 0.05), along(a, m, b, f));
        if (e.dir === 2) arrow(c, along(a, m, b, 1.05 - f), along(a, m, b, 1 - f));
      }
      c.globalAlpha = 1;
      if (!e.dash && z > 0.48 && (pathActive ? hot : !roots || hot)) {
        const q = (t * (hot ? 0.26 : 0.135) + i * 0.273) % 1,
          u = e.dir ? q : (1 - Math.cos(tau * q)) / 2,
          p = along(a, m, b, u);
        if(look.theme==='ink'){
          dot(c,...p,hot?5.5:3,ink+'1e');
          dot(c,...p,hot?2:1.28,ink+'ae');
        }else if(look.theme==='white'||hot){
          dot(c,...p,hot?5:3.7,ink+'25');
          dot(c,...p,hot?2.55:1.85,hot?'#fafcfb':ink+'b7');
        }
      }
      glyphs.push({ a, b, m, e });
      const show =
        (pathActive ? (onPath && !!e.word) || isHover : hot || (z >= 1.64 && !!e.word)) && r > 54 && !busy;
      let at = null;
      if(show){
        const left=line.a.base,right=line.b.base;
        const baseMid=[(left[0]+right[0])/2-(right[1]-left[1])*.08,(left[1]+right[1])/2+(right[0]-left[0])*.08];
        const width = Math.min(11, [...(e.word || '联系')].length) * 12 + 19;
        for (const [u, dy] of [
          [0.5, 0],
          [0.37, 0],
          [0.65, 0],
          [0.24, 0],
          [0.78, 0],
          ...(hot
            ? [
                [0.5, -19],
                [0.5, 19],
                [0.65, -24],
                [0.36, 24],
              ]
            : []),
        ]) {
          const p=along(left,baseMid,right,u),
            l = p[0] - width / 2,
            y = p[1] - 12 + dy;
          if(!occupied.hits([l,y,width,24])){
            occupied.put([l,y,width,24]);
            at = [l, y];
            spots.push([l, y, width, 24]);
            break;
          }
        }
      }
      if (at) {
        v.style.display = 'block';
        xy(v, ...at);
       } else if(v.style.display!=='none')v.style.display='none';
    }
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = '#000';
    for (const [x, y, w, h] of spots) c.fillRect(x, y, w, h);
    c.globalCompositeOperation = 'source-over';
  }
  function edgeAt(x, y) {
    let best = 7,
      hit;
    for (const { a, b, m, e } of glyphs) {
      if(x<Math.min(a[0],b[0],m[0])-7||x>Math.max(a[0],b[0],m[0])+7||y<Math.min(a[1],b[1],m[1])-7||y>Math.max(a[1],b[1],m[1])+7)continue;
      let prev = a;
      for (let j = 1; j <= 20; j++) {
        const q = along(a, m, b, j / 20),
          dx = q[0] - prev[0],
          dy = q[1] - prev[1],
          f = clamp(((x - prev[0]) * dx + (y - prev[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        const dis = Math.hypot(x - prev[0] - f * dx, y - prev[1] - f * dy);
        if (dis < best) {
          best = dis;
          hit = e;
        }
        prev = q;
      }
    }
    return hit;
  }

  function identify(el) {
    const v = el?.closest('[data-k],[data-g],[data-edge],[data-start],[data-page]');
    return v ? v.dataset : {};
  }
  function magnet(keys, dx, dy) {
    if (reduced.matches || paused || !look.motion) return;
    const set=new Set(keys),near=new Set();
    for(const key of set)for(const e of ix.adjacent.get(key)||[]){
      const k=key===e.a?e.b:e.a;if(!set.has(k))near.add(k);
    }
    for(const k of near)
      if (!db.thoughts[k].pin && own(pg().xy, k)) {
        const s = springs.get(k) || { x: 0, y: 0, vx: 0, vy: 0 };
        s.tx = clamp(dx * 0.13, -22, 22);
        s.ty = clamp(dy * 0.13, -22, 22);
        springs.set(k, s);
      }
  }
  function dragSound(a,x,y,dx,dy){
    if(!effects.audible||a.audio===false)return;
    const now=performance.now();
    if(!a.audio){
      const moving=new Set(a.keys.filter(k=>a.keys.length===1||!db.thoughts[k].pin));
      if(!moving.size){a.audio=false;return}
      const groups=new Set();
      for(const k of moving)for(const g of onPage.get(k)?.list||[])groups.add(g);
      const shape=Sound.shapeProfile(groups,moving,S.page(a.before.db,pid).xy);
      a.audio={shape,x:a.x,y:a.y,t:now-30,speed:0,lastOpen:0};
    }
    const m=a.audio,dt=now-m.t;
    // Smooth pointer jitter and send parameter changes, not a new sound per event.
    if(dt<15)return;
    const distance=Math.hypot(x-m.x,y-m.y);
    if(distance<.22)return;
    const open=m.shape(dx,dy);
    const speed=distance*1000/Math.min(120,dt);
    const change=clamp((open-m.lastOpen)*85/dt,-.55,.55);
    m.speed+=(Math.min(1800,speed)-m.speed)*(1-Math.exp(-dt/55));
    effects.drag(look.theme,a.kind==='group'||a.keys.length>1,m.speed,open+change,2*x/W-1);
    m.t=now;m.x=x;m.y=y;m.lastOpen=open;
  }
  function cancelAction() {
    if (!busy) return;
    effects.endDrag(.035);
    if(busy.before){db=M.initial(busy.before.db);ix=M.index(db)}
    if(busy.mapStart){for(const [k,start] of busy.mapStart)atlasXY.set(k,start);worldCam=busy.mapCam}
    busy = null;
    rect.style.display = 'none';
    springs.clear();
    refresh();
  }
  const stageRestClass = () => (spacePan ? 'panReady' : tool === 'select' || source ? 'select' : '');
  stage.addEventListener('pointerdown', ev => {
    if(ev.button>1||busy||edit||veil.children.length||ev.target.closest?.('.bridgeCount'))return;
    if(flight)settleLayers();hideTip();
    ev.preventDefault();
    clearPendingZoom();
    close();
    const { clientX: x, clientY: y } = ev,
      d = identify(ev.target);
    goal = { ...cam };
    const handPan = spacePan && ev.button === 0;
    const kind = lens?'pan':world
      ? 'mini'
      : handPan || ev.button === 1
        ? 'pan'
        : source || d.start
          ? 'link'
          : d.g
            ? 'group'
            : d.k
              ? 'point'
              : d.edge
                ? 'edge'
                : tool === 'select' || ev.shiftKey
                  ? 'box'
                  : 'pan';
    const k = d.start || source || d.k;
    const keys =
      kind === 'group'
        ? clusters.includes(d.g)
          ? allSelected()
          : gr(d.g).ids
        : kind === 'point'
          ? chosen.includes(k)
            ? chosen
            : [k]
          : [];
    busy = {
      kind,
      x,
      y,
      end: [x, y],
      base: { ...cam },
      k,
      g: d.g,
      page: d.page,
      edge: d.edge,
      keys,
      shift: ev.shiftKey,
      drag: false,
      ptr: ev.pointerId,
      start: d.start,
    };
    if(kind==='mini'){
      busy.mapCam={...worldCam};busy.mapKeys=!handPan&&d.page&&ev.button===0?(marked.includes(d.page)?marked.slice():[d.page]):[];
      busy.mapStart=busy.mapKeys.map(k=>[k,atlasXY.get(k).slice()]);
    }
    if(keys.length){busy.before=remember();effects.activate(look.theme,true)}
    try {
      stage.setPointerCapture(ev.pointerId);
    } catch (_) {}
    wake();
  });
  window.addEventListener('pointermove', ev => {
    const { clientX: x, clientY: y } = ev;
    lastPointer = [x, y];
    if (!busy) {
      if(veil.children.length)return;
      const d=identify(ev.target);
      if(world){
        const next=d.page||'';
        if(mapHover!==next){mapHover=next;requestMap()}
        return;
      }
      if(d.k&&!d.start)showTip(d.k,x,y);else hideTip();
      const nextOver = d.k || d.start || '';
      const nextLine =
        d.edge || (!world && !nextOver && !d.g && ev.target === stage ? edgeAt(x, y)?.id : '') || '';
      if (nextOver !== over || nextLine !== overLine) {
        over = nextOver;
        overLine = nextLine;
        stage.style.cursor = overLine ? 'pointer' : '';
        wake();
      }
      if(source)wake();return;
    }
    if (ev.pointerId !== busy.ptr) return;
    const a = busy;
    a.end = [x, y];
    if (Math.hypot(x - a.x, y - a.y) > 4) a.drag = true;
    if (!a.drag) return;
    const dx = (x - a.x) / a.base.z,
      dy = (y - a.y) / a.base.z;
    if(a.kind==='mini'){
      const mx=(x-a.x)/a.mapCam.z,my=(y-a.y)/a.mapCam.z;
      if(a.mapStart.length){
        for(const [key,[x0,y0]] of a.mapStart)atlasXY.set(key,[x0+mx,y0+my])
      }else worldCam={x:a.mapCam.x-mx,y:a.mapCam.y-my,z:a.mapCam.z};
      requestMap();return
    }
    if (a.kind === 'pan') {
      stage.className = 'move';
      cam = goal = { x: a.base.x - dx, y: a.base.y - dy, z: a.base.z };
    }
    if (a.keys.length) {
      for (const k of a.keys) {
        if (db.thoughts[k].pin && a.keys.length > 1) continue;
        const [px, py] = S.page(a.before.db, pid).xy[k];
        pg().xy[k] = [px + dx, py + dy];
      }
      magnet(a.keys, dx, dy);
      dragSound(a,x,y,dx,dy);
    }
    if (a.kind === 'box') {
      Object.assign(rect.style, {
        display: 'block',
        left: Math.min(x, a.x) + 'px',
        top: Math.min(y, a.y) + 'px',
        width: Math.abs(x - a.x) + 'px',
        height: Math.abs(y - a.y) + 'px',
      });
    }
    wake();
  });
  window.addEventListener('pointerup', ev => {
    if (!busy || busy.ptr !== ev.pointerId) return;
    const a = busy;
    if(a.audio)effects.endDrag();
    busy = null;
    over = '';
    rect.style.display = 'none';
    stage.className = stageRestClass();
    for (const s of springs.values()) s.tx = s.ty = 0;
    const { clientX: x, clientY: y } = ev,
      target = identify(document.elementFromPoint(x, y)),
      now = performance.now();
    hold = now + 350;
    if(lens){
      if(!a.drag&&a.k)readFocused(a.k);
      wake();return;
    }
    if (a.kind === 'mini') {
      if(a.drag){
        if(a.mapStart.length){
          const moved=new Map([...atlasXY].map(([id,v])=>[id,v.slice()]));
          change(()=>{for(const p of db.pages)p.atlas=moved.get(p.id)},'已保存页面位置');
        }else{requestMap();stashView()}
        return;
      }
      if (a.page && !a.drag) {
        if (a.shift) {
          markToggle(marked, a.page);
          markMini(visible.get(a.page));
          toolbar();
        } else go(a.page);
      }
      return;
    }
    if (a.kind === 'link') {
      if (a.start && !a.drag) {
        startLink(a.k);
        return;
      }
      if (target.k && target.k !== a.k) connect(a.k, target.k, { x, y });
      else if (
        !target.k &&
        !target.start &&
        x > 0 &&
        x < W &&
        y > 0 &&
        y < H &&
        stage.contains(document.elementFromPoint(x, y))
      )
        editAt('', unproject(x, y), '', a.k);
      else clear();
      return;
    }
    if (a.drag) {
      lastTap = null;
      if (a.kind === 'box') {
        const ids = ks().filter(k => {
          const [i, j] = points[k];
          return (i - x) * (i - a.x) <= 0 && (j - y) * (j - a.y) <= 0;
        });
        const prev = a.shift ? chosen : [];
        resetPick();
        chosen = distinct([...prev, ...ids]);
        refresh();
      } else if (a.before) commit(a.before);
      wake();
      return;
    }
    const double =
      lastTap &&
      now - lastTap.t < 380 &&
      lastTap.kind === a.kind &&
      lastTap.k === a.k &&
      lastTap.g === a.g &&
      Math.hypot(x - lastTap.x, y - lastTap.y) < 15 &&
      !a.shift;
    const e = a.edge ? db.edges.find(e => e.id === a.edge) : !a.k && !a.g && !a.shift ? edgeAt(x, y) : null;
    if (e) {
      edgeEdit(e, { x, y });
      return;
    }
    if (a.k) {
      if (double) editAt(a.k);
      else {selected(a.k, a.shift);cue('tap')}
    } else if (a.g) {
      selected(a.g, a.shift, true);
      if (double) centerGroup(gr(a.g));
      else cue('tap');
    } else if (double) editAt('', unproject(x, y));
    else clear();
    lastTap = double ? null : { x, y, k: a.k, g: a.g, kind: a.kind, t: now };
  });
  const interrupted=e=>{if(busy&&busy.ptr===e.pointerId)cancelAction()};
  window.addEventListener('pointercancel',interrupted);
  stage.addEventListener('lostpointercapture',interrupted);
  window.addEventListener('blur', () => {
    composing = false;
    spacePan = false;
    readGesture = null;
    cancelAction();effects.silence(.026);
    stage.className = stageRestClass();
    over = '';
    wake();
  });

  let gestureActive = false,
    lastGestureScale = 1;
  stage.addEventListener(
    'gesturestart',
    ev => {
      if (busy || edit || veil.children.length) return;
      ev.preventDefault();
      gestureActive = true;
      lastGestureScale = ev.scale || 1;
    },
    { passive: false }
  );
  stage.addEventListener(
    'gesturechange',
    ev => {
      if (!gestureActive) return;
      ev.preventDefault();
      if (busy || edit || veil.children.length) return;
      const cur = ev.scale || 1,
        factor = clamp(cur / (lastGestureScale || 1), 0.62, 1.62);
      lastGestureScale = cur;
      const x = typeof ev.clientX === 'number' ? ev.clientX : W / 2,
        y = typeof ev.clientY === 'number' ? ev.clientY : H / 2;
      if (world) {
        if (flight) settleLayers();
        mapZoom(factor,x,y,identify(ev.target).page);
        return;
      }
      close();
      hideTip();
      zoomTo(goal.z * factor, x, y,true,identify(ev.target).k||'');
    },
    { passive: false }
  );
  stage.addEventListener(
    'gestureend',
    ev => {
      if (!gestureActive) return;
      ev.preventDefault();
      gestureActive = false;
    },
    { passive: false }
  );

  veil.addEventListener(
    'gesturestart',
    ev => {
      if (!reading) return;
      ev.preventDefault();
      readGesture = { start: ev.scale || 1 };
    },
    { passive: false }
  );
  veil.addEventListener(
    'gesturechange',
    ev => {
      if (!readGesture) return;
      ev.preventDefault();
      if (reading && performance.now() > reading.until && (ev.scale || 1) < readGesture.start * 0.88) {
        readGesture = null;
        close();
      }
    },
    { passive: false }
  );
  veil.addEventListener(
    'gestureend',
    ev => {
      if (!readGesture) return;
      ev.preventDefault();
      readGesture = null;
    },
    { passive: false }
  );

  window.addEventListener(
    'wheel',
    ev => {
      if ((ev.ctrlKey || (isMac && ev.metaKey)) && !stage.contains(ev.target)) {
        ev.preventDefault();
      }
    },
    { passive: false }
  );
  veil.addEventListener(
    'wheel',
    ev => {
      ev.stopPropagation();
      const pinch = ev.ctrlKey || (isMac && ev.metaKey);
      if(reading&&ev.deltaY>0&&performance.now()>reading.until){
        const body=reading.stream;
        if(pinch||!body.contains(ev.target)||body.scrollHeight<=body.clientHeight+1){
          ev.preventDefault();close();return;
        }
      }
      if (ev.target === veil || pinch) ev.preventDefault();
    },
    { passive: false }
  );
  stage.addEventListener(
    'wheel',
    ev => {
      ev.preventDefault();
      if (gestureActive || busy || edit || veil.children.length) return;
      const x = ev.clientX,
        y = ev.clientY,
        unit = ev.deltaMode === 2 ? H : ev.deltaMode === 1 ? 16 : 1,
        rawX = (ev.deltaX || 0) * unit,
        rawY = (ev.deltaY || 0) * unit,
        pinchZoom = ev.ctrlKey || (isMac && ev.metaKey);
      if (isMac && !pinchZoom && scrollMode === 'pan') {
        if (!rawX && !rawY) return;
        close();
        hideTip();
        clearPendingZoom();
        if (flight) settleLayers();
        const dx = clamp(rawX, -240, 240),
          dy = clamp(rawY, -240, 240);
        if (world) {
          if (worldCam) {
            worldCam = {
              x: worldCam.x + dx / worldCam.z,
              y: worldCam.y + dy / worldCam.z,
              z: worldCam.z,
            };
            requestMap();
            stashView();
          }
          return;
        }
        cam = goal = {
          x: cam.x + dx / cam.z,
          y: cam.y + dy / cam.z,
          z: cam.z,
        };
        zoomAnchor = null;
        wake();
        return;
      }
      const horizDominant = !pinchZoom && Math.abs(rawX) > Math.abs(rawY);
      if (horizDominant) return;
      const d = clamp(rawY, -180, 180),
        finePinch = isMac && ev.ctrlKey && ev.deltaMode === 0 && Math.abs(rawY) < 40;
      if (world) {
        if(!d)return;
        if(d>0&&performance.now()-wheelEntry<235)return;
        if(flight&&d<0&&flight.pose?.a<.55){overview();return}
        if(flight)settleLayers();
        mapZoom(Math.exp(-d*(finePinch?.0085:.0025)),x,y,identify(ev.target).page);
        return;
      }
      if (!d) return;
      close();
      const baseZ = (pendingOverview && d < 0) || !zoomAnchor ? cam.z : goal.z;
      hideTip();
      zoomTo(baseZ * Math.exp(-d * (finePinch ? 0.009 : 0.0026)), x, y, true,identify(ev.target).k||'');
    },
    { passive: false }
  );

  document.addEventListener(
    'pointerdown',
    e => {
      if (e.button === 2 || e.button === 3) return;
      if (frame.contains(e.target)) return;
      if (e.target === veil) {
        if (readerState) closePathReader();
        else {
          close();
          wake();
        }
        return;
      }
      if (pop.children.length && !pop.contains(e.target)) close();
      if (edit && !writer.contains(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        finish();
      }
    },
    true
  );
  function isTextInput(target) {
    for (let el = target; el; el = el.parentElement || el.parent) {
      const tag = (el.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable) return true;
    }
    return false;
  }
  function allowNativeContextMenu(target) {
    if (isTextInput(target)) return true;
    const sel = window.getSelection?.()?.toString();
    return !!(sel && sel.trim().length > 0);
  }
  function zoomAction(kind) {
    if (edit || busy || readerState) return;
    if (reading) {
      if (kind === 'out') close();
      return;
    }
    if (veil.children.length || pop.children.length) return;
    if (world && !lens) {
      if (kind === 'fit') mapHome();
      else if (kind === 'in') mapZoom(1.25);
      else if (kind === 'out') mapZoom(0.8);
      return;
    }
    if (kind === 'fit') fit(false);
    else if (kind === 'in') zoomTo(goal.z * 1.25);
    else if (kind === 'out') zoomTo(goal.z / 1.25);
  }
  function toggleMotion(announce = true) {
    paused = !paused;
    if (announce) say(paused ? '已暂停动态' : '已继续动态');
    if (world) {
      if (paused) stopAtlasMotion();
      requestMap();
    } else wake();
  }
  function menuAction(act) {
    if (act === 'save') {
      if (edit) {
        if (finish()?.ok) persist(true);
      } else persist(true);
      return;
    }
    if (act === 'back') {
      if (!edit && !isTextInput(document.activeElement)) smartBack();
      return;
    }
    if (act === 'zoom_in') return zoomAction('in');
    if (act === 'zoom_out') return zoomAction('out');
    if (act === 'zoom_fit') return zoomAction('fit');
    if (act === 'toggle_motion') {
      if (!edit && !busy) toggleMotion(true);
      return;
    }
    if (edit || busy || reading || readerState) return;
    if (act === 'settings') {
      close();
      settings();
    } else if (act === 'guide') {
      close();
      guide();
    } else if (act === 'overview') {
      overview();
    } else if (act === 'bookmarks') {
      if (!lens) {
        close();
        bookmarks();
      }
    } else if (act === 'search') {
      if (!lens) {
        close();
        search();
      }
    } else if (act === 'new_page') {
      if (!lens) {
        close();
        newPage();
      }
    } else if (act === 'export') {
      if (!lens) {
        close();
        exportMenu($('right'));
      }
    }
  }
  function smartBack() {
    if (pendingRead) {
      const r = pendingRead;
      clearPendingZoom();
      goal = { ...r.origin };
      wake();
      return true;
    }
    if (reading) {
      close();
      return true;
    }
    if (readerState) {
      closePathReader();
      return true;
    }
    if (busy) {
      cancelAction();
      return true;
    }
    if (edit) {
      cancelEdit();
      return true;
    }
    if (pop.children.length || veil.children.length) {
      close();
      wake();
      return true;
    }
    if (lens) {
      exitLens();
      return true;
    }
    if (world) {
      overview();
      return true;
    }
    if (back.length) {
      previous();
      return true;
    }
    if (chosen.length || route.length || clusters.length || pickLine || source) {
      clear();
      return true;
    }
    return false;
  }
  window.addEventListener('contextmenu', ev => {
    if (allowNativeContextMenu(ev.target)) return;
    ev.preventDefault();
    smartBack();
  });
  window.addEventListener('mouseup', ev => {
    if (ev.button === 3) {
      ev.preventDefault();
      smartBack();
    }
  });
  window.addEventListener('keyup', ev => {
    if ((ev.code === 'Space' || ev.key === ' ') && spacePan) {
      spacePan = false;
      if (!busy) stage.className = stageRestClass();
    }
  });
  window.addEventListener('keydown', ev => {
    if (inComposition(ev)) return;
    const k = ev.key.toLowerCase(),
      code = ev.code || '',
      mod = ev.ctrlKey || ev.metaKey,
      macBack = isMac && ev.metaKey && !ev.shiftKey && !ev.altKey && (k === '[' || code === 'BracketLeft'),
      macPrefs = isMac && ev.metaKey && !ev.shiftKey && !ev.altKey && (k === ',' || code === 'Comma'),
      modZoom =
        mod &&
        !ev.altKey &&
        (k === '+' || k === '=' || k === '-' || k === '_' || k === '0' || code === 'Equal' || code === 'Minus' || code === 'Digit0');

    if(reading){
      if(k==='escape'||macBack||k==='-'||((mod)&&code==='Minus')){ev.preventDefault();if(!ev.repeat)close()}
      else if(modZoom){ev.preventDefault()}
      else if(k==='tab'){
        ev.preventDefault();
        const options=[...veil.querySelectorAll('button'),reading.stream];
        const i=options.indexOf(document.activeElement);
        options[(i+(ev.shiftKey?-1:1)+options.length)%options.length].focus();
      }
      return;
    }
    if (readerState) {
      if (k === 'escape' || macBack) {
        ev.preventDefault();
        if (!ev.repeat) closePathReader();
        return;
      }
      if (k === 'tab') {
        const sheet = $('pathReader');
        if (sheet) {
          const focusables = [
            readerState.stream,
            ...Array.from(sheet.querySelectorAll('button:not(:disabled)')),
          ].filter(Boolean);
          if (focusables.length) {
            ev.preventDefault();
            const cur = focusables.indexOf(document.activeElement);
            const next = ev.shiftKey
              ? cur <= 0
                ? focusables.length - 1
                : cur - 1
              : cur === -1 || cur >= focusables.length - 1
                ? 0
                : cur + 1;
            focusables[next].focus();
          }
        }
        return;
      }
      if (k === 'arrowleft') {
        ev.preventDefault();
        if (!ev.repeat) readerState.setStep(readerState.index - 1, true);
        return;
      }
      if (k === 'arrowright') {
        ev.preventDefault();
        if (!ev.repeat) readerState.setStep(readerState.index + 1, true);
        return;
      }
      if (k === 'arrowup' || k === 'arrowdown') {
        if (document.activeElement !== readerState.stream && readerState.stream) {
          ev.preventDefault();
          readerState.stream.scrollTop += k === 'arrowdown' ? 68 : -68;
        }
        return;
      }
      if (mod && !['c', 'a'].includes(k)) {
        ev.preventDefault();
      }
      return;
    }

    if (k === 'escape') {
      ev.preventDefault();
      if (ev.repeat) return;
      if(pendingRead){const r=pendingRead;clearPendingZoom();goal={...r.origin};wake();return}
      if (busy) cancelAction();
      else if (edit) cancelEdit();
      else if (pop.children.length || veil.children.length) {
        close();
        wake();
      } else if(lens)exitLens();
      else if (world) overview();
      else clear();
      return;
    }
    if (edit) {
      if(k==='s'&&mod){ev.preventDefault();if(!ev.repeat&&finish()?.ok)persist(true);return}
      if (k === 'enter' && mod) {
        ev.preventDefault();
        if (ev.repeat) return;
        if (ev.shiftKey) continueNext();
        else finish();
      }
      return;
    }
    if (isTextInput(ev.target) || ev.target.matches?.('input,textarea,select')) return;
    if (macBack) {
      ev.preventDefault();
      if (!ev.repeat) smartBack();
      return;
    }
    if (macPrefs) {
      ev.preventDefault();
      if (!ev.repeat && !busy) {
        close();
        settings();
      }
      return;
    }
    if (veil.children.length || pop.children.length || busy) return;
    if (modZoom) {
      ev.preventDefault();
      if (!ev.repeat) {
        const zKind = k === '0' || code === 'Digit0' ? 'fit' : k === '-' || k === '_' || code === 'Minus' ? 'out' : 'in';
        zoomAction(zKind);
      }
      return;
    }
    if (!mod && !ev.altKey && (code === 'Space' || ev.key === ' ')) {
      ev.preventDefault();
      if (!ev.repeat) {
        spacePan = true;
        stage.className = 'panReady';
      }
      return;
    }
    if(lens){
      if(!mod&&!ev.repeat){
        if(['1','2','3'].includes(k))focusOn(lens.root,Number(k));
        else if(k==='0')fit(false);
        else if(k==='+'||k==='=')zoomTo(goal.z*1.25);
        else if(k==='-')zoomTo(goal.z/1.25);
        else if(k==='m'){paused=!paused;wake()}
        else if(k==='tab'||k==='f'){ev.preventDefault();exitLens()}
      }
      return;
    }
    if(mod&&k==='d'){ev.preventDefault();if(!ev.repeat)bookmarks();return}
    if(!mod&&!ev.altKey&&k==='f'&&!ev.repeat&&!world&&chosen.length===1){ev.preventDefault();focusOn(chosen[0]);return}
    if (k === 'enter' && mod && ev.shiftKey) {
      ev.preventDefault();
      if (!ev.repeat && !world && tool === 'hand' && !source && !clusters.length && chosen.length === 1) {
        continueFrom(chosen[0]);
      }
      return;
    }
    if (ev.altKey && k === 'arrowleft') {
      ev.preventDefault();
      if (!ev.repeat) previous();
      return;
    }
    if (isMac && ev.metaKey && !ev.shiftKey && !ev.altKey && k === 'backspace' && !world && chosen.length) {
      ev.preventDefault();
      if (!ev.repeat) remove();
      return;
    }
    if (mod) {
      if (!['z', 'y', 'k', 'f', 'n', 's', 'e'].includes(k)) return;
      ev.preventDefault();
      if (ev.repeat) return;
      if (k === 'z' || k === 'y') history(k === 'y' || ev.shiftKey);
      else if (k === 'k' || k === 'f') search();
      else if (k === 'n') newPage();
      else if (k === 'e') exportMenu($('right'));
      else persist(true);
      return;
    }
    if (k === 'tab') {
      ev.preventDefault();
      if (!ev.repeat) overview();
      return;
    }
    if (k === '?' || k === 'f1') {
      ev.preventDefault();
      if (!ev.repeat) guide();
      return;
    }
    if (k === 'm') {
      if (ev.repeat) return;
      toggleMotion(true);
      return;
    }
    if(world){
      if(k==='0')mapHome();
      else if(k==='+'||k==='=')mapZoom(1.25);
      else if(k==='-')mapZoom(.8);
      return;
    }
    if (k === '0') fit(false);
    else if (k === '+' || k === '=') zoomTo(goal.z * 1.25);
    else if (k === '-') zoomTo(goal.z / 1.25);
    else if (k === 'n') {
      ev.preventDefault();
      if (!ev.repeat) plusWriting(clusters.length === 1 ? gr(clusters[0]) : null);
    } else if (k === 'v') clear();
    else if (k === 's') {
      resetPick();
      tool = 'select';
      refresh();
    } else if ((k === 'delete' || k === 'backspace') && chosen.length) {
      ev.preventDefault();
      if (!ev.repeat) remove();
    } else if (k === 'enter') {
      ev.preventDefault();
      if (ev.repeat) return;
      if (chosen.length === 1) editAt(chosen[0]);
      else if (clusters.length === 1) centerGroup(gr(clusters[0]));
    }
  });
  window.addEventListener('resize', () => {
    clearPendingZoom();
    dims();
    if (canFrame && host === 'windows') {
      io.frameAction('is_maximized')
        .then(syncMaxButton)
        .catch(() => {});
    } else if (canFrame && host === 'macos') {
      io.frameAction('is_fullscreen')
        .then(syncFullscreen)
        .catch(() => {});
    }
    if(pop.children.length)pop.textContent='';
    if(flight)settleLayers();refresh(false);
    if (edit) {
      const { minTop, minBottom } = editorBounds();
      writer.style.left = clamp(writer.offsetLeft, 18, Math.max(18, W - writer.offsetWidth - 18)) + 'px';
      writer.style.top =
        clamp(writer.offsetTop, minTop, Math.max(18, H - writer.offsetHeight - minBottom)) + 'px';
    }
  });
  window.addEventListener('focus',()=>effects.background());
  document.addEventListener('visibilitychange', () => {
    if(document.hidden){effects.silence();stopAtlasMotion()}
    else effects.background();
    if (document.hidden && flight) settleLayers();
    if(world)wakeAtlas();else wake();
  });
  reduced.addEventListener('change', () => {
    washKey='';
    if (reduced.matches) {
      pendingOverview = null;
      stopAtlasMotion();
      if (flight) settleLayers();
    }
    if(world)requestMap();else wake();
  });
  $('logo').onclick = () => (world ? overview() : fit(false));
  A.apply(document.body,look);
  dims();
  if(views.has(pid)){cam={...views.get(pid)};goal={...cam}}
  refresh(!views.has(pid));
  window.addEventListener('pagehide',saveViews);
  window.addEventListener('pagehide',()=>effects.dispose());
  stage.addEventListener('pointerleave',()=>{hideTip();over='';overLine='';mapHover='';if(world)requestMap();else wake()});
  if (document.fonts?.ready) {
    let fontMeasured = false;
    document.fonts.ready
      .then(() => {
        if (fontMeasured) return;
        fontMeasured = true;
        if (!world) {
          lastZ = -2;viewKey=washKey='';
          wake();
        }
      })
      .catch(() => {});
  }
  if (init.draft && init.draft.body?.trim()) {
    const a = init.draft;
    ask(
      '有一段未收笔的文字',
      clip(a.body, 90) + '\n恢复时先作为独立的想法打开，原文不会被覆盖。',
      '恢复草稿',
      () => {
        if (S.page(db, a.pid)) go(a.pid);
        editAt('', a.pos, '', '', a.body);
      }
    );
  }
  if (init.note) say(init.note, 4600);
  if(io.demo&&io.audition)soundSettings();
  io.ready?.({
    append: (d, p) => applyPreview(d, p, '已导入副本 · ' + modLabel('Z') + ' 撤销'),
    editing:()=>!!edit,
    current:()=>stable,
    snapshot: () => ({ db: clone(db), page: pid, editing: !!edit }),
    notify,
    ask,
    finish,
    go,
    hostModal: modal,
    menuAction,
    close,
  });
};

