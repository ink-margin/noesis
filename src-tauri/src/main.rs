#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod store;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs,
    io::{Read, Seek, Write},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use tauri::{Manager, State, WindowEvent};

struct Session {
    transfer: Arc<Mutex<Option<(u64, Transfer)>>>,
    prefs: PathBuf,
    default: PathBuf,
    active: Mutex<Option<PathBuf>>,
}
#[derive(Serialize)]
struct Opened {
    path: String,
    first: bool,
    platform: &'static str,
    disk: store::Files,
}
fn current_platform() -> &'static str {
    #[cfg(target_os = "macos")]
    {
        "macos"
    }
    #[cfg(target_os = "windows")]
    {
        "windows"
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        "linux"
    }
}
fn msg(e: impl std::fmt::Display) -> String {
    format!("文件操作未完成 · {e}")
}
fn prepare(s: &Session, p: PathBuf) -> Result<Opened, String> {
    if !p.is_dir() {
        return Err("找不到上次的文件夹，请确认驱动器可用或选择其他工作区。".into());
    }
    let disk = store::hydrate(&p, store::open(&p)?)?;
    let first = p == s.default && disk.files.is_empty();
    let path = p.to_str().ok_or("路径无法转换为 Unicode")?.to_owned();
    let temp = s.prefs.with_extension("tmp");
    let mut f = fs::File::create(&temp).map_err(msg)?;
    f.write_all(path.as_bytes()).map_err(msg)?;
    f.sync_all().map_err(msg)?;
    drop(f);
    fs::rename(temp, &s.prefs).map_err(msg)?;
    *s.active.lock().map_err(msg)? = Some(p);
    Ok(Opened {
        path,
        first,
        disk,
        platform: current_platform(),
    })
}
#[tauri::command]
async fn open_space(state: State<'_, Session>) -> Result<Opened, String> {
    let p = match fs::read_to_string(&state.prefs) {
        Ok(s) => PathBuf::from(s),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            fs::create_dir_all(&state.default).map_err(msg)?;
            state.default.clone()
        }
        Err(e) => return Err(msg(e)),
    };
    prepare(&state, p)
}
#[tauri::command]
async fn pick_space(state: State<'_, Session>) -> Result<Option<Opened>, String> {
    // AsyncFileDialog dispatches to the main thread on macOS (AppKit requirement).
    let folder = rfd::AsyncFileDialog::new()
        .set_title("选择本地工作区文件夹")
        .pick_folder()
        .await
        .map(|h| h.path().to_path_buf());
    match folder {
        Some(folder) => prepare(&state, folder).map(Some),
        None => Ok(None),
    }
}
fn root(state: &Session) -> Result<PathBuf, String> {
    state
        .active
        .lock()
        .map_err(msg)?
        .clone()
        .ok_or_else(|| "尚未选择工作区".into())
}
#[tauri::command]
async fn save_space(
    state: State<'_, Session>,
    workspace: String,
    expected: String,
    files: BTreeMap<String, String>,
    removed: Vec<String>,
) -> Result<String, String> {
    let folder = root(&state)?;
    if folder != Path::new(&workspace) {
        return Err("工作区已切换，未写入。".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        store::save_patch(&folder, &expected, files, removed)
    })
    .await
    .map_err(msg)?
}
// Recovery is also available when the index or a historical block fails
// validation at startup. The fallback is limited to the last selected folder.
fn recovery_root(state: &Session) -> Result<PathBuf, String> {
    if let Some(p) = state.active.lock().map_err(msg)?.as_ref() {
        return Ok(p.clone());
    }
    let path = match fs::read_to_string(&state.prefs) {
        Ok(s) => PathBuf::from(s),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => state.default.clone(),
        Err(e) => return Err(msg(e)),
    };
    if !path.is_dir() {
        return Err("上次选择的工作区不可用".into());
    }
    Ok(path)
}
#[tauri::command]
async fn list_backups(state: State<'_, Session>) -> Result<Vec<store::Backup>, String> {
    let folder = recovery_root(&state)?;
    tauri::async_runtime::spawn_blocking(move || store::list_backups(&folder))
        .await
        .map_err(msg)?
}
#[tauri::command]
async fn read_backup(state: State<'_, Session>, id: String) -> Result<store::Files, String> {
    let folder = recovery_root(&state)?;
    tauri::async_runtime::spawn_blocking(move || store::read_backup(&folder, &id))
        .await
        .map_err(msg)?
}
#[tauri::command]
fn reveal_space(state: State<Session>) -> Result<(), String> {
    let p = root(&state)?;
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let explorer = PathBuf::from(std::env::var_os("SystemRoot").ok_or("无法定位资源管理器")?)
            .join("explorer.exe");
        std::process::Command::new(explorer)
            .creation_flags(0x08000000)
            .arg(p)
            .spawn()
            .map_err(msg)?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(p)
            .spawn()
            .map_err(msg)?;
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(p)
            .spawn()
            .map_err(msg)?;
    }
    Ok(())
}
// Only the native file picker can create a transfer. Data commands have no paths.
const COPY_MAX: u64 = 512 * 1024 * 1024;
const CHUNK: usize = 512 * 1024;
enum Transfer {
    Read { file: fs::File, left: u64 },
    Write(PendingCopy),
}
struct PendingCopy {
    file: Option<fs::File>,
    tmp: PathBuf,
    path: PathBuf,
    size: u64,
    sha: Sha256,
    committed: bool,
}
impl Drop for PendingCopy {
    fn drop(&mut self) {
        self.file.take();
        if !self.committed {
            let _ = fs::remove_file(&self.tmp);
        }
    }
}
impl PendingCopy {
    fn create(path: PathBuf) -> Result<Self, String> {
        let tmp = path.with_extension(format!("noesis-{}-{}-tmp", std::process::id(), ticket()));
        let file = fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&tmp)
            .map_err(msg)?;
        Ok(Self {
            file: Some(file),
            tmp,
            path,
            size: 0,
            sha: Sha256::new(),
            committed: false,
        })
    }
    fn push(&mut self, body: &str) -> Result<(), String> {
        if body.len() > CHUNK || self.size + body.len() as u64 > COPY_MAX {
            return Err("备份超过 512 MiB，已取消，原文件保留。".into());
        }
        self.file
            .as_mut()
            .ok_or("备份已结束")?
            .write_all(body.as_bytes())
            .map_err(msg)?;
        self.sha.update(body.as_bytes());
        self.size += body.len() as u64;
        Ok(())
    }
    fn finish(mut self) -> Result<bool, String> {
        let file = self.file.take().ok_or("备份已结束")?;
        file.sync_all().map_err(msg)?;
        drop(file);
        let mut f = fs::File::open(&self.tmp).map_err(msg)?;
        let mut check = Sha256::new();
        let mut buf = vec![0u8; CHUNK];
        loop {
            let n = f.read(&mut buf).map_err(msg)?;
            if n == 0 {
                break;
            }
            check.update(&buf[..n]);
        }
        if check.finalize() != self.sha.clone().finalize() {
            return Err("备份回读校验失败，原文件保留。".into());
        }
        f.rewind().map_err(msg)?;
        let mut json = serde_json::Deserializer::from_reader(std::io::BufReader::new(f));
        <serde::de::IgnoredAny as serde::Deserialize>::deserialize(&mut json).map_err(msg)?;
        json.end().map_err(msg)?;
        drop(json);
        fs::rename(&self.tmp, &self.path).map_err(msg)?;
        self.committed = true;
        Ok(true)
    }
}
fn ticket() -> u64 {
    use std::sync::atomic::{AtomicU64, Ordering};
    static NEXT: AtomicU64 = AtomicU64::new(1);
    NEXT.fetch_add(1, Ordering::Relaxed)
}
fn register(state: &Session, item: Transfer) -> Result<u64, String> {
    let mut active = state.transfer.lock().map_err(msg)?;
    if active.is_some() {
        return Err("请等待当前备份操作完成。".into());
    }
    let id = ticket();
    *active = Some((id, item));
    Ok(id)
}
#[tauri::command]
fn cancel_copy(state: State<Session>, id: u64) -> Result<(), String> {
    let mut active = state.transfer.lock().map_err(msg)?;
    if active.as_ref().map(|x| x.0) == Some(id) {
        active.take();
    }
    Ok(())
}
#[tauri::command]
async fn read_copy(state: State<'_, Session>) -> Result<Option<u64>, String> {
    let Some(handle) = rfd::AsyncFileDialog::new()
        .add_filter("Noesis JSON", &["json"])
        .set_title("导入 Noesis 备份副本")
        .pick_file()
        .await
    else {
        return Ok(None);
    };
    let path = handle.path().to_path_buf();
    let item = tauri::async_runtime::spawn_blocking(move || -> Result<Transfer, String> {
        let file = fs::File::open(path).map_err(msg)?;
        let meta = file.metadata().map_err(msg)?;
        if !meta.is_file() || meta.len() == 0 || meta.len() > COPY_MAX {
            return Err("请选择有效的 JSON 备份，最大支持 512 MiB。".into());
        }
        Ok(Transfer::Read {
            file,
            left: meta.len(),
        })
    })
    .await
    .map_err(msg)??;
    register(&state, item).map(Some)
}
fn next_chunk(file: &mut fs::File, left: &mut u64) -> Result<(String, bool), String> {
    let mut buf = vec![0u8; (*left).min(CHUNK as u64) as usize];
    file.read_exact(&mut buf).map_err(msg)?;
    if let Err(e) = std::str::from_utf8(&buf) {
        if e.error_len().is_some() || buf.len() as u64 == *left || e.valid_up_to() == 0 {
            return Err("备份不是完整的 UTF-8 文本".into());
        }
        file.seek(std::io::SeekFrom::Current(
            e.valid_up_to() as i64 - buf.len() as i64,
        ))
        .map_err(msg)?;
        buf.truncate(e.valid_up_to());
    }
    *left -= buf.len() as u64;
    Ok((String::from_utf8(buf).map_err(msg)?, *left == 0))
}
#[tauri::command]
async fn read_part(state: State<'_, Session>, id: u64) -> Result<(String, bool), String> {
    let shared = state.transfer.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<(String, bool), String> {
        let mut slot = shared.lock().map_err(msg)?;
        let Some((current, Transfer::Read { file, left })) = slot.as_mut() else {
            return Err("没有打开的备份".into());
        };
        if *current != id {
            return Err("备份会话已过期".into());
        }
        let part = next_chunk(file, left)?;
        if part.1 {
            slot.take();
        }
        Ok(part)
    })
    .await
    .map_err(msg)?
}
#[tauri::command]
async fn begin_copy(state: State<'_, Session>, name: String) -> Result<Option<u64>, String> {
    let workspace = recovery_root(&state)?;
    let Some(handle) = rfd::AsyncFileDialog::new()
        .add_filter("Noesis", &["json"])
        .set_title("另存空间备份")
        .set_file_name(safe_name(&name, "json"))
        .save_file()
        .await
    else {
        return Ok(None);
    };
    let path = handle.path().to_path_buf();
    let pending = tauri::async_runtime::spawn_blocking(move || -> Result<PendingCopy, String> {
        validate_target(&workspace, &path, "json")?;
        PendingCopy::create(path)
    })
    .await
    .map_err(msg)??;
    register(&state, Transfer::Write(pending)).map(Some)
}
#[tauri::command]
async fn write_part(
    state: State<'_, Session>,
    id: u64,
    body: String,
    done: bool,
) -> Result<bool, String> {
    let shared = state.transfer.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<bool, String> {
        let mut slot = shared.lock().map_err(msg)?;
        let Some((current, Transfer::Write(file))) = slot.as_mut() else {
            return Err("没有待写入的备份".into());
        };
        if *current != id {
            return Err("备份会话已过期".into());
        }
        file.push(&body)?;
        if !done {
            return Ok(false);
        }
        let Some((_, Transfer::Write(out))) = slot.take() else {
            return Err("写入会话中断".into());
        };
        out.finish()
    })
    .await
    .map_err(msg)?
}
fn safe_name(raw: &str, ext: &str) -> String {
    let mut name: String = raw
        .trim_end_matches(&format!(".{ext}"))
        .chars()
        .take(90)
        .map(|c| {
            if c.is_control() || "\\/:*?\"<>|".contains(c) {
                '_'
            } else {
                c
            }
        })
        .collect();
    name = name.trim_matches(['.', ' ']).to_owned();
    let head = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    if name.is_empty()
        || ["CON", "PRN", "AUX", "NUL"].contains(&head.as_str())
        || head.starts_with("COM")
        || head.starts_with("LPT")
    {
        name.insert_str(0, "Noesis-")
    }
    format!("{name}.{ext}")
}
fn validate_target(workspace: &Path, p: &Path, ext: &str) -> Result<(), String> {
    if !p
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.eq_ignore_ascii_case(ext))
        .unwrap_or(false)
    {
        return Err(format!("扩展名必须是 .{ext}"));
    }
    let parent = p
        .parent()
        .ok_or("请选择文件夹")?
        .canonicalize()
        .map_err(msg)?
        .to_string_lossy()
        .to_lowercase();
    for n in [".noesis", "Noesis"] {
        let managed = workspace.join(n);
        if managed.exists()
            && Path::new(&parent).starts_with(
                managed
                    .canonicalize()
                    .map_err(msg)?
                    .to_string_lossy()
                    .to_lowercase(),
            )
        {
            return Err("请选择笔记目录之外的位置。".into());
        }
    }
    Ok(())
}
#[tauri::command]
async fn write_copy(
    state: State<'_, Session>,
    name: String,
    body: String,
    kind: String,
) -> Result<bool, String> {
    let workspace = root(&state)?;
    let ext = match kind.as_str() {
        "text/markdown" => "md",
        _ => return Err("不支持的导出类型".to_owned()),
    };
    let Some(handle) = rfd::AsyncFileDialog::new()
        .add_filter("Noesis", &[ext])
        .set_title("另存副本")
        .set_file_name(safe_name(&name, ext))
        .save_file()
        .await
    else {
        return Ok(false);
    };
    let p = handle.path().to_path_buf();
    tauri::async_runtime::spawn_blocking(move || {
        validate_target(&workspace, &p, ext)?;
        let tmp = p.with_extension(format!("noesis-{}-tmp", std::process::id()));
        let mut f = fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&tmp)
            .map_err(msg)?;
        let out = (|| {
            f.write_all(body.as_bytes()).map_err(msg)?;
            f.sync_all().map_err(msg)?;
            drop(f);
            fs::rename(&tmp, &p).map_err(msg)
        })();
        if out.is_err() {
            let _ = fs::remove_file(tmp);
        }
        out.map(|_| true)
    })
    .await
    .map_err(msg)?
}
#[tauri::command]
fn finish_close(app: tauri::AppHandle) {
    app.exit(0)
}
#[tauri::command]
fn host_platform() -> &'static str {
    current_platform()
}
#[tauri::command]
fn frame_action(window: tauri::WebviewWindow, action: String) -> Result<bool, String> {
    if window.label() != "main" {
        return Err("非法窗口请求".into());
    }
    match action.as_str() {
        "minimize" => window.minimize().map_err(msg)?,
        "toggle_maximize" => {
            if !window.is_fullscreen().unwrap_or(false) {
                if window.is_maximized().map_err(msg)? {
                    window.unmaximize().map_err(msg)?
                } else {
                    window.maximize().map_err(msg)?
                }
            }
        }
        "is_maximized" => {}
        "is_fullscreen" => return window.is_fullscreen().map_err(msg),
        "drag" => window.start_dragging().map_err(msg)?,
        "close" => {
            window.close().map_err(msg)?;
            return Ok(false);
        }
        _ => return Err("不支持的窗口操作".into()),
    }
    window.is_maximized().map_err(msg)
}
fn request_close(app: &tauri::AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|web| {
            web.eval("if(window.noesisClose){window.noesisClose()}else{window.__TAURI__.core.invoke('finish_close')}")
                .ok()
        })
        .is_some()
}
#[cfg(target_os = "macos")]
fn dispatch_menu(app: &tauri::AppHandle, action: &str) {
    let cmd = match action {
        "settings" | "new_page" | "save" | "export" | "reveal" | "switch_folder"
        | "reload" | "search" | "back" | "overview" | "bookmarks" | "zoom_in"
        | "zoom_out" | "zoom_fit" | "toggle_motion" | "guide" => action,
        _ => return,
    };
    if let Some(web) = app.get_webview_window("main") {
        let _ = web.eval(&format!(
            "if(window.noesisMenu){{window.noesisMenu('{}')}}",
            cmd
        ));
    }
}
#[cfg(target_os = "macos")]
fn build_macos_menu(app: &tauri::App) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
    let settings = MenuItem::with_id(app, "settings", "设置…", true, Some("CmdOrCtrl+,"))?;
    let quit = MenuItem::with_id(app, "quit", "退出 Noesis", true, Some("CmdOrCtrl+Q"))?;
    let app_menu = Submenu::with_items(
        app,
        "Noesis",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("关于 Noesis"), None)?,
            &PredefinedMenuItem::separator(app)?,
            &settings,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::services(app, Some("服务"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::hide(app, Some("隐藏 Noesis"))?,
            &PredefinedMenuItem::hide_others(app, Some("隐藏其他"))?,
            &PredefinedMenuItem::show_all(app, Some("全部显示"))?,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )?;
    let new_page = MenuItem::with_id(app, "new_page", "新建页面", true, Some("CmdOrCtrl+N"))?;
    let save = MenuItem::with_id(app, "save", "立即保存", true, Some("CmdOrCtrl+S"))?;
    let export = MenuItem::with_id(app, "export", "导出与备份…", true, Some("CmdOrCtrl+E"))?;
    let reveal = MenuItem::with_id(app, "reveal", "打开工作区文件夹", true, None::<&str>)?;
    let switch_folder =
        MenuItem::with_id(app, "switch_folder", "切换本地工作区…", true, None::<&str>)?;
    let reload = MenuItem::with_id(app, "reload", "重新读取本地笔记", true, Some("CmdOrCtrl+R"))?;
    let file_menu = Submenu::with_items(
        app,
        "文件",
        true,
        &[
            &new_page,
            &save,
            &PredefinedMenuItem::separator(app)?,
            &export,
            &PredefinedMenuItem::separator(app)?,
            &reveal,
            &switch_folder,
            &reload,
        ],
    )?;
    // Provide native clipboard shortcuts for WKWebView inputs while leaving
    // Cmd+Z / Cmd+Shift+Z for Noesis's own canvas undo/redo history.
    let search = MenuItem::with_id(app, "search", "全库搜索…", true, Some("CmdOrCtrl+K"))?;
    let edit_menu = Submenu::with_items(
        app,
        "编辑",
        true,
        &[
            &PredefinedMenuItem::cut(app, Some("剪切"))?,
            &PredefinedMenuItem::copy(app, Some("复制"))?,
            &PredefinedMenuItem::paste(app, Some("粘贴"))?,
            &PredefinedMenuItem::select_all(app, Some("全选"))?,
            &PredefinedMenuItem::separator(app)?,
            &search,
        ],
    )?;
    let back = MenuItem::with_id(app, "back", "返回上一层", true, Some("CmdOrCtrl+["))?;
    let overview = MenuItem::with_id(app, "overview", "全局页面视图", true, None::<&str>)?;
    let bookmarks = MenuItem::with_id(app, "bookmarks", "空间书签…", true, Some("CmdOrCtrl+D"))?;
    let zoom_in = MenuItem::with_id(app, "zoom_in", "放大", true, Some("CmdOrCtrl+="))?;
    let zoom_out = MenuItem::with_id(app, "zoom_out", "缩小", true, Some("CmdOrCtrl+-"))?;
    let zoom_fit = MenuItem::with_id(app, "zoom_fit", "居中看全页", true, Some("CmdOrCtrl+0"))?;
    let toggle_motion =
        MenuItem::with_id(app, "toggle_motion", "暂停 / 继续动态", true, None::<&str>)?;
    let view_menu = Submenu::with_items(
        app,
        "视图",
        true,
        &[
            &back,
            &overview,
            &bookmarks,
            &PredefinedMenuItem::separator(app)?,
            &zoom_in,
            &zoom_out,
            &zoom_fit,
            &PredefinedMenuItem::separator(app)?,
            &toggle_motion,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::fullscreen(app, Some("进入全屏"))?,
        ],
    )?;
    let window_menu = Submenu::with_items(
        app,
        "窗口",
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some("最小化"))?,
            &PredefinedMenuItem::maximize(app, Some("缩放"))?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, Some("关闭窗口"))?,
        ],
    )?;
    let guide = MenuItem::with_id(app, "guide", "Noesis 使用方法", true, None::<&str>)?;
    let help_menu = Submenu::with_items(app, "帮助", true, &[&guide])?;
    Menu::with_items(
        app,
        &[
            &app_menu,
            &file_menu,
            &edit_menu,
            &view_menu,
            &window_menu,
            &help_menu,
        ],
    )
}
fn main() {
    // Noesis 0.8 fixed.2 used this same dedicated profile via an external launcher.
    #[cfg(target_os = "windows")]
    if std::env::var_os("WEBVIEW2_USER_DATA_FOLDER").is_none() {
        if let Some(base) = std::env::var_os("LOCALAPPDATA") {
            let profile = PathBuf::from(base).join("Noesis").join("WebView2Data");
            if fs::create_dir_all(&profile).is_ok() {
                std::env::set_var("WEBVIEW2_USER_DATA_FOLDER", profile);
            }
        }
    }
    let app = tauri::Builder::default()
        .setup(|app| {
            #[cfg(target_os = "macos")]
            {
                let menu = build_macos_menu(app)?;
                app.set_menu(menu)?;
            }
            if let Some(window) = app.get_webview_window("main") {
                if let Ok(Some(monitor)) = window.current_monitor() {
                    let area = monitor
                        .work_area()
                        .size
                        .to_logical::<f64>(monitor.scale_factor());
                    if area.width < 1420.0 || area.height < 935.0 {
                        let _ = window.maximize();
                    }
                }
            }
            let base = app.path().app_local_data_dir()?;
            fs::create_dir_all(&base)?;
            app.manage(Session {
                transfer: Arc::new(Mutex::new(None)),
                prefs: base.join("workspace.txt"),
                default: base.join("工作区"),
                active: Mutex::new(None),
            });
            Ok(())
        })
        .on_menu_event(|app, event| match event.id().as_ref() {
            "quit" => {
                if !request_close(app) {
                    app.exit(0);
                }
            }
            #[cfg(target_os = "macos")]
            id => dispatch_menu(app, id),
            #[cfg(not(target_os = "macos"))]
            _ => {}
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if let Some(web) = window.get_webview_window("main") {
                    if web
                        .eval("if(window.noesisClose){window.noesisClose()}else{window.__TAURI__.core.invoke('finish_close')}")
                        .is_ok()
                    {
                        api.prevent_close();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            host_platform,
            frame_action,
            open_space,
            pick_space,
            save_space,
            list_backups,
            read_backup,
            read_copy,
            read_part,
            cancel_copy,
            begin_copy,
            write_part,
            write_copy,
            reveal_space,
            finish_close
        ])
        .build(tauri::generate_context!())
        .expect("Noesis 无法启动");

    app.run(|_app_handle, _event| {
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::ExitRequested { api, code, .. } = _event {
            if code.is_none() && request_close(_app_handle) {
                api.prevent_exit();
            }
        }
    });
}

#[cfg(test)]
mod copy_tests {
    use super::*;
    #[test]
    fn copy_verifies_the_staged_file_and_splits_utf8_at_a_valid_boundary() {
        let path = std::env::temp_dir().join(format!(
            "noesis-json-test-{}-{}.json",
            std::process::id(),
            ticket()
        ));
        assert!(!path.exists());
        let mut out = PendingCopy::create(path.clone()).unwrap();
        let prefix = format!("\"{}", "a".repeat(CHUNK - 3));
        out.push(&prefix).unwrap();
        out.push("🌙思想\"").unwrap();
        out.finish().unwrap();
        let mut f = fs::File::open(&path).unwrap();
        let mut left = f.metadata().unwrap().len();
        assert_eq!(next_chunk(&mut f, &mut left).unwrap(), (prefix, false));
        assert_eq!(
            next_chunk(&mut f, &mut left).unwrap(),
            ("🌙思想\"".into(), true)
        );
        drop(f);
        let original = fs::read(&path).unwrap();
        let mut partial = PendingCopy::create(path.clone()).unwrap();
        let temp = partial.tmp.clone();
        partial.push("{").unwrap();
        assert!(partial.finish().is_err());
        assert!(!temp.exists());
        assert_eq!(fs::read(&path).unwrap(), original);
        fs::remove_file(&path).unwrap();
    }
    #[test]
    fn export_limit_preserves_the_previous_file_and_cleans_the_new_temporary_copy() {
        let p = std::env::temp_dir().join(format!(
            "noesis-limit-test-{}-{}.json",
            std::process::id(),
            ticket()
        ));
        assert!(!p.exists());
        let mut transfer = PendingCopy::create(p.clone()).unwrap();
        let temp = transfer.tmp.clone();
        transfer.size = COPY_MAX;
        assert!(transfer.push("x").is_err());
        drop(transfer);
        assert!(!p.exists());
        assert!(!temp.exists());
    }
}
