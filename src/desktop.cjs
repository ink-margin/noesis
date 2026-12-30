'use strict';
const S = require('./space.cjs'),
  welcome = require('./welcome.cjs'),
  transfer = require('./transfer.cjs'),
  codec = require('./codec.cjs'),
  importCopy = require('./legacy.cjs');
const call = async (cmd, args = {}) => {
  try {
    return await window.__TAURI__.core.invoke(cmd, args);
  } catch (e) {
    throw Error(e.message || String(e));
  }
};
let migrating=false, copyBusy=false, pendingDraft=null,draftTimer=0,draftWritten=0;
function syncDraft(){
  clearTimeout(draftTimer);draftTimer=0;
  if(pendingDraft){localWrite(draftKey,pendingDraft);pendingDraft=null;draftWritten=Date.now()}
}
let draftSeq = 0,
  clearDraftSeq = 0,
  hostPlatform = '',
  closeInstalled = false,
  keysInstalled = false,
  ui,
  root,
  revision,
  dirty = null,
  inflight = null,
  failure = '',
  draftKey = '',
  pageKey = '',
  closing = false,
  baseline=null, saveTimer=0, broken=null, viewsKey="", prefsKey="";
const localRead = k => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null');
  } catch (_) {
    return null;
  }
};
function localWrite(k, v) {
  if (!k) return;
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, JSON.stringify(v));
  } catch (_) {
    ui?.notify('草稿不可用', '无法缓存草稿，请先收笔再关闭窗口。', true);
  }
}
function flush() {
  clearTimeout(saveTimer); saveTimer=0;
  if (inflight) return inflight;
  if (!dirty || failure) return Promise.resolve(!failure);
  inflight = (async () => {
    await Promise.resolve();
    try {
      while (dirty) {
        const current = dirty;
        ui?.notify('正在保存', root);
        const {files,removed}=codec.plan(current,baseline,migrating);
        if(Object.keys(files).length||removed.length)
          revision = await call('save_space', { expected:revision, files, removed, workspace:root });
        migrating=false;baseline=current;
        if (dirty === current) dirty = null;
      }
      if (clearDraftSeq && clearDraftSeq === draftSeq) {
        localWrite(draftKey, null);
        clearDraftSeq = 0;
      }
      ui?.notify('已保存', root);
      return true;
    } catch (e) {
      failure = e.message;
      ui?.notify('保存异常', failure, true);
      return false;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}
async function clean() {
  if (ui?.editing()) {
    const res = ui.finish();
    if (res && res.ok === false) return false;
  }
  const ok = await flush();
  if (!ok && ui) recover();
  return ok;
}
function installClose() {
  if (!closeInstalled) {
    closeInstalled = true;
    window.addEventListener('blur',syncDraft);
    window.addEventListener('pagehide',syncDraft);
    window.noesisClose = async () => {
      if (closing) return;
      closing = true;
      try {
        if(copyBusy){ui?.notify('备份中','请在备份完成后关闭窗口');return}
        if (!ui || (await clean())) await call('finish_close');
      } finally {
        closing = false;
      }
    };
    window.noesisMenu = act => {
      if (act === 'reload') return app.reload();
      if (act === 'switch_folder') return app.switchFolder();
      if (act === 'reveal') return app.reveal();
      ui?.menuAction?.(act);
    };
  }
  if (!keysInstalled) {
    keysInstalled = true;
    window.addEventListener(
      'keydown',
      e => {
        if (e.isComposing || e.keyCode === 229 || e.repeat) return;
        const mod = hostPlatform === 'macos' ? e.metaKey : e.ctrlKey;
        if (e.key === 'F5' || (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'r')) {
          e.preventDefault();
          app.reload();
        }
      },
      true
    );
  }
}
function action(p, t, f, cls = '') {
  const b = document.createElement('button');
  b.className = cls;
  b.textContent = t;
  b.onclick = f;
  p.appendChild(b);
}
function alertMsg(t) {
  const p = ui.hostModal('Noesis', t);
  action(p, '关闭', ui.close);
}
function recover() {
  const box = ui.hostModal(
    '笔记尚未写入',
    failure + '\n内存中的修改仍然保留。请先另存 JSON，再处理文件冲突。'
  );
  action(box, '返回', ui.close);
  action(box, '另存 JSON', () =>
    app
      .backup(ui.current(), 'Noesis-未保存副本.json')
      .catch(e => alertMsg(e.message))
  );
  action(box, '重新尝试', async () => {
    ui.close();
    failure = '';
    if (!(await flush())) recover();
  });
  action(
    box,
    '以磁盘为准',
    () =>
      ui.ask(
        '重新载入磁盘版本',
        '未另存的修改将丢失。',
        '放弃内存修改',
        () => {
          clearDraftSeq = 0;
          localWrite(draftKey, null);
          location.reload();
        },
        true
      ),
    'red'
  );
}
async function pick() {
  if(copyBusy)return;
  try {
    if (ui && !(await clean())) return;
    if (ui) ui.hostModal('选择本地工作区', '请在系统对话框中选择一个文件夹。');
    const x = await call('pick_space');
    if (x) location.reload();
    else ui?.close();
  } catch (e) {
    if (ui) alertMsg(e.message);
    else window.alert(e.message);
  }
}
function appendCopy(src) {
  const at=ui.current(),out=importCopy(at,src);
  ui.ask('导入副本', out.summary, '追加副本', () => {
    if(ui.current()!==at||ui.editing())return alertMsg('当前工作区已更改，请重新选择备份。');
    ui.append(out.db, out.page);
  });
}
async function migrate() {
  try {
    if (!(await clean())) return;
    ui.hostModal('打开备份副本', '仅从手动选择的 JSON 追加新页面。');
    if(copyBusy)return;
    let src;
    copyBusy=true;
    try{src=await transfer.read(call)}finally{copyBusy=false}
    if (!src) {
      ui.close();
      return;
    }
    appendCopy(src);
  } catch (e) {
    alertMsg(e.message);
  }
}
const app = {
  demo: false,
  platform: () => hostPlatform,
  frameAction(act) {
    if (!hostPlatform) return Promise.resolve(false);
    return call('frame_action', { action: act });
  },
  views(v){localWrite(viewsKey,v)},
  prefs(v){localWrite(prefsKey,v)},
  appearance(v){localWrite('noesis:appearance:1',v)},
  sound(v){
    try{localStorage.setItem('noesis:sound:1',JSON.stringify(v));return true}
    catch{return false}
  },
  async recoverText(){
    if(!broken)return;
    const raw=Object.entries(broken).filter(([k])=>k.endsWith('.md')).map(([k,s])=>'## '+k+'\n\n'+s).join('\n\n');
    await app.download('Noesis-原始文字副本.md',raw,'text/markdown');
  },
  async open() {
    let x;
    try {
      x = await call('open_space');
    } catch (e) {
      try {
        const p = await call('host_platform');
        if (typeof p === 'string') hostPlatform = p;
      } catch (_) {}
      installClose();
      throw e;
    }
    hostPlatform = typeof x.platform === 'string' ? x.platform : '';
    root = x.path;
    revision = x.disk.revision;
    draftKey = 'noesis:desktop:draft:' + root;
    pageKey = 'noesis:desktop:page:' + root;
    const empty = !Object.keys(x.disk.files).length;
    let db;
    try { db = empty ? (x.first ? welcome() : S.blank()) : codec.decode(x.disk.files); }
    catch(e){broken=x.disk.files;installClose();e.canRescue=true;throw e}
    viewsKey='noesis:views:9:'+root; prefsKey='noesis:prefs:9:'+root;
    if (empty) dirty=S.clone(db);
    else {
      baseline=require('./model.cjs').initial(db);
      migrating=Object.values(db.thoughts).some(n=>n.revisions!==undefined)&&!Object.keys(x.disk.files).some(k=>k.startsWith('@h'));
    }
    return {
      platform: hostPlatform,
      db,baseline:baseline||dirty,
      page: localRead(pageKey),
      views:localRead(viewsKey),prefs:localRead(prefsKey),
      appearance:localRead('noesis:appearance:1'),
      sound:localRead('noesis:sound:1'),
      draft: localRead(draftKey),
      status: '本地工作区',
      note: empty ? (x.first ? '已载入上手引导 · 熟悉后可新建页面或直接清空' : '本地工作区 · 右上角「更多」可打开或切换文件夹') : '',
    };
  },
  save(d,page,immediate=false){
    dirty=d;
    localWrite(pageKey,page);
    if(failure)return;
    ui?.notify('等待保存',root);
    if(immediate)return flush();
    if(!saveTimer)saveTimer=setTimeout(flush,240);
  },
  page(id) {
    localWrite(pageKey, id);
  },
  draft(x) {
    if (!x) {
      syncDraft();draftWritten=0;
      if (dirty || inflight) {
        clearDraftSeq = draftSeq;
        return;
      }
      clearDraftSeq = 0;
      localWrite(draftKey, null);
      return;
    }
    draftSeq++;
    clearDraftSeq = 0;
    pendingDraft=x;
    const delay=90-(Date.now()-draftWritten);
    if(delay<=0||!x.pid)syncDraft();
    else if(!draftTimer)draftTimer=setTimeout(syncDraft,delay);
  },
  download(name, body, kind) {
    return call('write_copy', { name, body, kind });
  },
  async backup(db,name='Noesis-空间备份.json'){
    if(copyBusy)throw Error('正在备份，请稍候');
    copyBusy=true;
    try{return await transfer.write(call,name,db)}finally{copyBusy=false}
  },
  async listBackups(){
    if(ui&&!(await clean()))return null;
    return call('list_backups');
  },
  async readBackup(id){
    const disk=await call('read_backup',{id});
    return codec.decode(disk.files);
  },
  appendCopy,
  switchFolder: pick,
  migrate,
  recover,
  reveal() {
    call('reveal_space').catch(e => alertMsg(e.message));
  },
  async reload() {
    if(copyBusy)return;
    if (!ui || (await clean())) location.reload();
  },
  ready(handle) {
    ui = handle;
    ui.notify('本地工作区', root);
    installClose();
    flush();
  },
};
module.exports = app;

