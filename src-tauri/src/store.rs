//! The caller chooses the workspace. All names inside it come from this module
//! or from the checked, flat list in the index. The index itself stays opaque.
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, BTreeSet},
    fs::{self, File, Metadata, OpenOptions},
    io::{self, Read, Write},
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

#[path = "archive.rs"]
mod archive;

const META: &str = ".noesis";
const NOTES: &str = "Noesis";
const INDEX: &str = ".noesis/space.json";
const LOCK: &str = "noesis-v1.lock";
const PENDING: &str = "noesis-pending-v1";
const BEFORE: &str = "noesis-before-v1.json";
const AFTER: &str = "noesis-after-v1.json";
const BACKUP: &str = "noesis-backup-v1-";

type Texts = BTreeMap<String, String>;
type Result<T> = std::result::Result<T, String>;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Files {
    pub revision: String,
    pub files: BTreeMap<String, String>,
}

impl Files {
    fn new(files: Texts) -> Self {
        let mut sha = Sha256::new();
        for (name, text) in &files {
            for part in [name, text] {
                sha.update((part.len() as u64).to_be_bytes());
                sha.update(part.as_bytes());
            }
        }
        Self {
            revision: format!("{:x}", sha.finalize()),
            files,
        }
    }

    fn validate(&self) -> Result<()> {
        let raw = self.files.get(INDEX).ok_or("缺少 .noesis/space.json")?;
        let names = managed(raw)?;
        if self.files.len() != names.len() + 1 || names.iter().any(|n| !self.files.contains_key(n))
        {
            return Err("提交的文件与索引中的 managed 清单不一致".into());
        }
        Ok(())
    }
}

fn managed(raw: &str) -> Result<Vec<String>> {
    #[derive(Deserialize)]
    struct Index {
        managed: Vec<String>,
    }
    if !raw.trim_start().starts_with('{') {
        return Err("工作区索引必须是一个 JSON 对象".into());
    }
    let index: Index =
        serde_json::from_str(raw).map_err(|e| format!("工作区索引或 managed 清单无效（{e}）"))?;
    let mut unique = BTreeSet::new();
    for name in &index.managed {
        let id = name
            .strip_prefix("Noesis/")
            .and_then(|s| s.strip_suffix(".md"))
            .unwrap_or("");
        let upper = id.to_ascii_uppercase();
        let reserved = matches!(upper.as_str(), "AUX" | "CON" | "PRN" | "NUL")
            || matches!(
                upper.as_bytes(),
                [b'C', b'O', b'M', b'0'..=b'9'] | [b'L', b'P', b'T', b'0'..=b'9']
            );
        if !(1..=64).contains(&id.len())
            || !id.as_bytes()[0].is_ascii_alphabetic()
            || !id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
            || reserved
        {
            return Err(format!("非法或保留的笔记路径「{name}」"));
        }
        if !unique.insert(upper) {
            return Err(format!("笔记路径重复或大小写冲突「{name}」"));
        }
    }
    Ok(index.managed)
}

fn disk(path: &Path, e: io::Error) -> String {
    format!("无法操作「{}」（{e}）", path.display())
}

// symlink_metadata also detects dangling links. On Windows reject all reparse
// points, including directory junctions which are not regular symbolic links.
fn entry(path: &Path) -> Result<Option<Metadata>> {
    let m = match fs::symlink_metadata(path) {
        Ok(m) => m,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(disk(path, e)),
    };
    #[cfg(windows)]
    let linked = std::os::windows::fs::MetadataExt::file_attributes(&m) & 0x400 != 0;
    #[cfg(not(windows))]
    let linked = m.file_type().is_symlink();
    if linked {
        return Err(format!("拒绝访问链接或重定向「{}」", path.display()));
    }
    Ok(Some(m))
}

fn directory(path: &Path) -> Result<bool> {
    match entry(path)? {
        None => Ok(false),
        Some(m) if m.is_dir() => Ok(true),
        _ => Err(format!("应为目录「{}」", path.display())),
    }
}

fn require_dir(path: &Path) -> Result<()> {
    if !directory(path)? {
        return Err(format!("目录不存在「{}」", path.display()));
    }
    Ok(())
}

fn sync_dir(path: &Path) -> Result<()> {
    // Windows does not support FlushFileBuffers on ordinary directory handles.
    #[cfg(unix)]
    File::open(path)
        .and_then(|f| f.sync_all())
        .map_err(|e| disk(path, e))?;
    #[cfg(not(unix))]
    require_dir(path)?;
    Ok(())
}

fn names_in(dir: &Path) -> Result<Vec<String>> {
    require_dir(dir)?;
    let mut names = Vec::new();
    for item in fs::read_dir(dir).map_err(|e| disk(dir, e))? {
        if let Ok(name) = item.map_err(|e| disk(dir, e))?.file_name().into_string() {
            names.push(name);
        }
    }
    Ok(names)
}

// Check only names we will actually use. Unrelated entries never get opened.
fn exact<'a>(dir: &Path, wanted: impl IntoIterator<Item = &'a str>) -> Result<()> {
    let mut known = BTreeMap::new();
    for name in wanted {
        if let Some(old) = known.insert(name.to_ascii_lowercase(), name) {
            if old != name {
                return Err(format!("文件名大小写冲突「{name}」"));
            }
        }
    }
    for name in names_in(dir)? {
        let folded = name.trim_end_matches([' ', '.']).to_ascii_lowercase();
        if let Some(&canonical) = known.get(&folded) {
            if canonical != name {
                return Err(format!("已有文件名大小写冲突「{name}」"));
            }
        }
    }
    Ok(())
}

fn ensure_dir(parent: &Path, name: &str) -> Result<()> {
    let path = parent.join(name);
    if !directory(&path)? {
        match fs::create_dir(&path) {
            Err(e) if e.kind() == io::ErrorKind::AlreadyExists => require_dir(&path)?,
            Err(e) => return Err(disk(&path, e)),
            Ok(()) => sync_dir(parent)?,
        }
    }
    Ok(())
}

fn plain(path: &Path, m: &Metadata, _stage: Option<&Path>) -> Result<()> {
    if !m.is_file() {
        return Err(format!("应为普通文件「{}」", path.display()));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        // An interrupted exclusive install can leave a second name for our
        // own staged file. No other hard links are accepted.
        if m.nlink() != 1 {
            if let Some(stage) = _stage {
                if let Some(s) = entry(stage)? {
                    if m.nlink() == 2 && m.dev() == s.dev() && m.ino() == s.ino() {
                        return Ok(());
                    }
                }
            }
            return Err(format!("拒绝访问硬链接「{}」", path.display()));
        }
    }
    Ok(())
}

fn read(path: &Path, stage: Option<&Path>) -> Result<Option<String>> {
    let Some(m) = entry(path)? else {
        return Ok(None);
    };
    plain(path, &m, stage)?;
    let mut file = File::open(path).map_err(|e| disk(path, e))?;
    let opened = file.metadata().map_err(|e| disk(path, e))?;
    plain(path, &opened, stage)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if (m.dev(), m.ino()) != (opened.dev(), opened.ino()) {
            return Err(format!("读取时路径发生变化「{}」", path.display()));
        }
    }
    let mut text = String::new();
    file.read_to_string(&mut text).map_err(|e| disk(path, e))?;
    Ok(Some(text))
}

fn write_new(path: &Path, bytes: &[u8]) -> Result<()> {
    let mut file = File::create_new(path).map_err(|e| disk(path, e))?;
    file.write_all(bytes)
        .and_then(|_| file.sync_all())
        .map_err(|e| disk(path, e))
}

fn lock(meta: &Path) -> Result<File> {
    exact(meta, [LOCK, PENDING, "space.json"])?;
    let path = meta.join(LOCK);
    if let Some(m) = entry(&path)? {
        plain(&path, &m, None)?;
    }
    let file = OpenOptions::new()
        .read(true)
        .write(true)
        .create(true)
        .truncate(false)
        .open(&path)
        .map_err(|e| disk(&path, e))?;
    file.try_lock()
        .map_err(|e| format!("工作区正忙或无法独占锁定（{e}）"))?;
    let m = file.metadata().map_err(|e| disk(&path, e))?;
    plain(&path, &m, None)?;
    if m.len() != 0 {
        return Err("锁文件与已有文件冲突".into());
    }
    Ok(file)
}

fn check_notes<'a>(root: &Path, paths: impl Iterator<Item = &'a str>, create: bool) -> Result<()> {
    let mut wanted = paths.filter_map(|p| p.strip_prefix("Noesis/")).peekable();
    if wanted.peek().is_some() {
        exact(root, [NOTES])?;
        if create {
            ensure_dir(root, NOTES)?;
        }
        exact(&root.join(NOTES), wanted)?;
    }
    Ok(())
}

fn snapshot(root: &Path) -> Result<Files> {
    require_dir(&root.join(META))?;
    let mut files = Texts::new();
    if let Some(raw) = read(&root.join(INDEX), None)? {
        let names = managed(&raw)?;
        check_notes(root, names.iter().map(String::as_str), false)?;
        for name in names {
            let body = read(&root.join(&name), None)?
                .ok_or_else(|| format!("索引中的笔记已不存在「{name}」"))?;
            files.insert(name, body);
        }
        files.insert(INDEX.to_owned(), raw);
    }
    Ok(Files::new(files))
}

fn encode(data: &Files) -> Result<Vec<u8>> {
    serde_json::to_vec(data).map_err(|e| format!("无法写入事务记录（{e}）"))
}

fn load_record(path: &Path, empty_ok: bool) -> Result<Files> {
    let body = read(path, None)?.ok_or("事务记录缺失，已停止自动恢复")?;
    let record: Files = serde_json::from_str(&body).map_err(|e| format!("事务记录损坏（{e}）"))?;
    let valid = Files::new(record.files);
    if valid.revision != record.revision {
        return Err("事务记录校验失败，已停止自动恢复".into());
    }
    if !empty_ok || !valid.files.is_empty() {
        valid.validate()?;
    }
    Ok(valid)
}

struct Transaction {
    before: Files,
    after: Files,
}

impl Transaction {
    // Publish the new index only after all notes have been installed.
    fn paths(&self) -> Vec<&str> {
        let names: BTreeSet<_> = self
            .before
            .files
            .keys()
            .chain(self.after.files.keys())
            .map(String::as_str)
            .filter(|n| *n != INDEX)
            .collect();
        names.into_iter().chain([INDEX]).collect()
    }

    fn prepare(&self, root: &Path, stage: &Path) -> Result<()> {
        let names = self.paths();
        check_notes(root, names.iter().copied(), true)?;
        self.check(root, None)?;
        fs::create_dir(stage).map_err(|e| disk(stage, e))?;
        if let Err(e) = self.stage(stage, names) {
            self.clean(stage, false);
            return Err(e);
        }
        if let Err(e) = move_dir(stage, &root.join(META).join(PENDING)) {
            self.clean(stage, false);
            return Err(e);
        }
        Ok(())
    }

    fn stage(&self, stage: &Path, names: Vec<&str>) -> Result<()> {
        write_new(&stage.join(BEFORE), &encode(&self.before)?)?;
        write_new(&stage.join(AFTER), &encode(&self.after)?)?;
        // Reserve even the rollback bytes before making a live change. Recovery
        // needs no new copy of a note when the disk has filled up.
        for (i, name) in names.into_iter().enumerate() {
            let old = self.before.files.get(name);
            let new = self.after.files.get(name);
            if old != new {
                for (suffix, value) in [("old", old), ("new", new)] {
                    if let Some(body) = value {
                        write_new(&stage.join(format!("{i}.{suffix}")), body.as_bytes())?;
                    }
                }
            }
        }
        sync_dir(stage)
    }

    fn check(&self, root: &Path, rollback: Option<&Path>) -> Result<()> {
        let names = self.paths();
        check_notes(root, names.iter().copied(), false)?;
        for (i, name) in names.into_iter().enumerate() {
            let old = self.before.files.get(name);
            let new = self.after.files.get(name);
            let linked = rollback.and_then(|dir| link_source(dir, i, old, new));
            let present = read(&root.join(name), linked.as_deref())?;
            if present.as_ref() != old && !(rollback.is_some() && present.as_ref() == new) {
                return Err(format!("文件已被外部修改或与未托管文件冲突「{name}」"));
            }
        }
        Ok(())
    }

    fn apply(&self, root: &Path, rollback: bool) -> Result<()> {
        let meta = root.join(META);
        let tx = meta.join(PENDING);
        require_dir(&tx)?;
        self.check(root, rollback.then_some(tx.as_path()))?;
        let names = self.paths();
        for (i, name) in names.iter().copied().enumerate() {
            let old = self.before.files.get(name);
            let new = self.after.files.get(name);
            if old == new {
                continue;
            }
            let (from, to, suffix) = if rollback {
                (new, old, "old")
            } else {
                (old, new, "new")
            };
            let path = root.join(name);
            require_dir(path.parent().unwrap())?;
            require_dir(&tx)?;
            let linked = link_source(&tx, i, old, new);
            let current = read(&path, linked.as_deref())?;
            if rollback && current.as_ref() == to {
                // A crash between link and unlink during the prior rollback.
                if from.is_none() {
                    unlink_twin(&path, linked.as_deref())?;
                }
                continue;
            }
            if current.as_ref() != from {
                return Err(format!("文件在保存期间被修改，已停止操作「{name}」"));
            }
            if let Some(body) = to {
                let source = tx.join(format!("{i}.{suffix}"));
                if read(&source, None)?.as_ref() != Some(body) {
                    return Err(format!("临时副本已损坏「{name}」"));
                }
                if from.is_none() {
                    publish_new(&source, &path)?;
                } else {
                    fs::rename(&source, &path).map_err(|e| disk(&path, e))?;
                }
            } else {
                fs::remove_file(&path).map_err(|e| disk(&path, e))?;
            }
        }
        if names.len() > 1 {
            sync_dir(&root.join(NOTES))?;
        }
        sync_dir(&meta)?;
        sync_dir(&tx)?;
        let expected = if rollback { &self.before } else { &self.after };
        if snapshot(root)? != *expected {
            return Err("保存时文件发生变化，无法确认写入结果".into());
        }
        Ok(())
    }

    // Never recursively remove a directory. Only discard staged bytes which
    // still belong to this transaction and still match their recorded value.
    fn clean(&self, dir: &Path, keep_before: bool) {
        if require_dir(dir).is_err() {
            return;
        }
        for (i, name) in self.paths().into_iter().enumerate() {
            let old = self.before.files.get(name);
            let new = self.after.files.get(name);
            if old != new {
                for (suffix, value) in [("old", old), ("new", new)] {
                    if let Some(body) = value {
                        discard(&dir.join(format!("{i}.{suffix}")), body);
                    }
                }
            }
        }
        for (name, data) in [(AFTER, &self.after), (BEFORE, &self.before)] {
            if !(name == BEFORE && keep_before) {
                if let Ok(raw) = serde_json::to_string(data) {
                    discard(&dir.join(name), &raw);
                }
            }
        }
        if !keep_before {
            let _ = fs::remove_dir(dir);
        }
    }
}

// The stage and destination live in the same workspace. Unlike std::fs::rename,
// MoveFileExW without REPLACE_EXISTING fails if a third party just created the name.
// No hard-link capability or permission is required for a new Windows note.
#[cfg(windows)]
fn publish_new(src: &Path, dst: &Path) -> Result<()> {
    use std::os::windows::ffi::OsStrExt;
    #[link(name="kernel32")]
    unsafe extern "system" {
        fn MoveFileExW(src: *const u16, dst: *const u16, flags: u32) -> i32;
    }
    let wide=|p:&Path| p.as_os_str().encode_wide().chain(std::iter::once(0)).collect::<Vec<u16>>();
    let (a,b)=(wide(src),wide(dst));
    // SAFETY: both NUL-terminated buffers remain alive until the synchronous call returns.
    if unsafe { MoveFileExW(a.as_ptr(),b.as_ptr(),0) } == 0 {
        return Err(disk(dst,io::Error::last_os_error()));
    }
    Ok(())
}

#[cfg(not(windows))]
fn publish_new(src: &Path, dst: &Path) -> Result<()> {
    fs::hard_link(src,dst).map_err(|e|disk(dst,e))?;
    fs::remove_file(src).map_err(|e|disk(src,e))
}

fn link_source(
    dir: &Path,
    i: usize,
    old: Option<&String>,
    new: Option<&String>,
) -> Option<PathBuf> {
    match (old, new) {
        (None, Some(_)) => Some(dir.join(format!("{i}.new"))),
        (Some(_), None) => Some(dir.join(format!("{i}.old"))),
        _ => None,
    }
}

fn unlink_twin(_path: &Path, _source: Option<&Path>) -> Result<()> {
    #[cfg(unix)]
    if let Some(source) = _source {
        use std::os::unix::fs::MetadataExt;
        if let (Some(a), Some(b)) = (entry(_path)?, entry(source)?) {
            if (a.dev(), a.ino()) == (b.dev(), b.ino()) {
                fs::remove_file(source).map_err(|e| disk(source, e))?;
            }
        }
    }
    Ok(())
}

fn discard(path: &Path, body: &str) {
    if matches!(read(path, None), Ok(Some(s)) if s == body) {
        let _ = fs::remove_file(path);
    }
}

fn move_dir(source: &Path, target: &Path) -> Result<()> {
    require_dir(source)?;
    if entry(target)?.is_some() {
        return Err(format!("事务目录已存在「{}」", target.display()));
    }
    fs::rename(source, target).map_err(|e| disk(target, e))
}

fn nonce() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos()
}

fn temp_dir(meta: &Path) -> PathBuf {
    meta.join(format!(
        "noesis-stage-v1-{:032x}-{}",
        nonce(),
        std::process::id()
    ))
}

fn recover(root: &Path) -> Result<()> {
    let meta = root.join(META);
    let dir = meta.join(PENDING);
    if !directory(&dir)? {
        return Ok(());
    }
    let tx = Transaction {
        before: load_record(&dir.join(BEFORE), true)?,
        after: load_record(&dir.join(AFTER), false)?,
    };
    tx.apply(root, true)
        .map_err(|e| format!("已保留恢复记录，回滚未完成。{e}"))?;
    let done = temp_dir(&meta);
    move_dir(&dir, &done)?;
    sync_dir(&meta)?;
    tx.clean(&done, false);
    Ok(())
}

fn history(meta: &Path) -> Result<Vec<(u128, PathBuf, String)>> {
    let mut list = Vec::new();
    for name in names_in(meta)? {
        let Some((stamp, rev)) = name.strip_prefix(BACKUP).and_then(|s| s.split_once('-')) else {
            continue;
        };
        if stamp.len() == 32 && rev.len() == 64 && rev.bytes().all(|c| c.is_ascii_hexdigit()) {
            if let Ok(n) = u128::from_str_radix(stamp, 16) {
                list.push((n, meta.join(&name), rev.to_owned()));
            }
        }
    }
    list.sort();
    Ok(list)
}

fn prune(meta: &Path) {
    let Ok(history) = history(meta) else { return };
    if history.len() <= 10 {
        return;
    }
    let mut retained = 0;
    for (_, dir, rev) in history.into_iter().rev() {
        if !matches!(names_in(&dir), Ok(names) if names == [BEFORE]) {
            continue;
        }
        let path = dir.join(BEFORE);
        let Ok(data) = load_record(&path, false) else {
            continue;
        };
        if data.revision != rev {
            continue;
        }
        retained += 1;
        if retained > 10 {
            if let Ok(raw) = serde_json::to_string(&data) {
                discard(&path, &raw);
                if fs::remove_dir(&dir).is_ok() {
                    let _ = archive::retire(meta, &data);
                }
            }
        }
    }
}

fn workspace(root: &Path) -> Result<PathBuf> {
    require_dir(root)?;
    let root = root.canonicalize().map_err(|e| disk(root, e))?;
    exact(&root, [META])?;
    Ok(root)
}

pub fn open(root: &Path) -> Result<Files> {
    let root = workspace(root)?;
    let meta = root.join(META);
    if !directory(&meta)? {
        return Ok(Files::new(Texts::new()));
    }
    let _lock = lock(&meta)?;
    recover(&root)?;
    snapshot(&root)
}

#[cfg(test)]
pub fn save(root: &Path, expected: &str, files: BTreeMap<String, String>) -> Result<String> {
    let after = Files::new(files);
    after.validate()?;
    save_with(root, expected, |_| Ok(after))
}

pub fn save_patch(root: &Path, expected: &str, mut changes: Texts, removed: Vec<String>) -> Result<String> {
    save_with(root, expected, move |before| {
        archive::pack(root, before, &mut changes)?;
        let mut next=before.files.clone();
        for name in removed {
            if name == INDEX || changes.contains_key(&name) || next.remove(&name).is_none() {
                return Err("增量文件清单无效，已停止写入".into());
            }
        }
        next.extend(changes);
        let after=Files::new(next);
        after.validate()?;
        Ok(after)
    })
}

fn save_with(root:&Path, expected:&str, assemble:impl FnOnce(&Files)->Result<Files>)->Result<String> {
    let root = workspace(root)?;
    ensure_dir(&root, META)?;
    let meta = root.join(META);
    let _lock = lock(&meta)?;
    recover(&root)?;
    let before = snapshot(&root)?;
    if before.revision != expected {
        return Err("工作区已被外部修改，请重新打开后再保存".into());
    }
    let after=assemble(&before)?;
    if before == after {
        return Ok(before.revision);
    }
    let tx = Transaction { before, after };
    let stage = temp_dir(&meta);
    let keep = !tx.before.files.is_empty();
    let dest = if keep {
        let last = history(&meta)?.last().map(|item| item.0).unwrap_or(0);
        let stamp = nonce().max(last.saturating_add(1));
        meta.join(format!("{BACKUP}{stamp:032x}-{}", tx.before.revision))
    } else {
        stage.clone()
    };
    tx.prepare(&root, &stage)?;
    let result = sync_dir(&meta)
        .and_then(|_| tx.apply(&root, false))
        .and_then(|_| move_dir(&meta.join(PENDING), &dest));
    if let Err(err) = result {
        // Once the transaction directory has been published, only recovery
        // may consume it.
        if let Err(recovery) = recover(&root) {
            return Err(format!("{err}。{recovery}"));
        }
        return Err(err);
    }
    // The directory rename above is the commit point. Never report a failed
    // save for an already committed generation due to optional housekeeping.
    if sync_dir(&meta).is_ok() {
        tx.clean(&dest, keep);
        prune(&meta);
    }
    Ok(tx.after.revision)
}

pub fn hydrate(root: &Path, data: Files) -> Result<Files> {
    let root = workspace(root)?;
    archive::expand(&root, data)
}

#[derive(Serialize)]
pub struct Backup {
    id: String,
    at: u64,
}
pub fn list_backups(root: &Path) -> Result<Vec<Backup>> {
    let root = workspace(root)?;
    let meta = root.join(META);
    if !directory(&meta)? { return Ok(vec![]) }
    let _lock = lock(&meta)?;
    let mut out = Vec::new();
    for (stamp, dir, rev) in history(&meta)?.into_iter().rev() {
        if !matches!(directory(&dir),Ok(true)) { continue }
        out.push(Backup { id: format!("{stamp:032x}-{rev}"), at: (stamp/1_000_000) as u64 });
        if out.len() == 10 { break }
    }
    Ok(out)
}
pub fn read_backup(root: &Path, id: &str) -> Result<Files> {
    let root = workspace(root)?;
    let meta = root.join(META);
    require_dir(&meta)?;
    let _lock = lock(&meta)?;
    let (_, dir, rev) = history(&meta)?.into_iter()
        .find(|(t, _, r)| format!("{t:032x}-{r}") == id)
        .ok_or("这份备份已过期，请重新选择")?;
    require_dir(&dir)?;
    let data = load_record(&dir.join(BEFORE), false)?;
    if data.revision != rev { return Err("自动备份校验失败".into()); }
    archive::expand(&root, data)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    struct Workspace(PathBuf);

    impl Workspace {
        fn new() -> Self {
            static NEXT: AtomicU64 = AtomicU64::new(0);
            let path = std::env::temp_dir().join(format!(
                "测试 工作区-{}-{}-{}",
                std::process::id(),
                nonce(),
                NEXT.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for Workspace {
        fn drop(&mut self) {
            // This is the isolated, exclusively created fixture directory.
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn docs(rows: &[(&str, &str)]) -> Texts {
        let mut files: Texts = rows
            .iter()
            .map(|(id, body)| (format!("Noesis/{id}.md"), body.to_string()))
            .collect();
        let json = serde_json::json!({
            "managed": files.keys().collect::<Vec<_>>(),
            "anything": {"title": "未知字段", "z": [4, false]}
        });
        files.insert(INDEX.to_owned(), format!("  {json}\r\n"));
        files
    }

    fn put(root: &Path, rows: &[(&str, &str)]) -> Files {
        let old = open(root).unwrap();
        let rev = save(root, &old.revision, docs(rows)).unwrap();
        let data = open(root).unwrap();
        assert_eq!(data.files, docs(rows));
        assert_eq!(data.revision, rev);
        data
    }

    fn pending(root: &Path, before: Files, rows: &[(&str, &str)]) -> Transaction {
        let tx = Transaction {
            before,
            after: Files::new(docs(rows)),
        };
        tx.prepare(root, &temp_dir(&root.join(META))).unwrap();
        tx
    }

    #[test]
    fn delta_updates_only_owned_files_and_checks_revisions() {
        let root = Workspace::new();
        let p = &root.0;
        let orig=put(p,&[("alpha","一"),("beta","二")]);
        let mut patch=Texts::new();
        patch.insert("Noesis/alpha.md".into(),"三".into());
        let rev=save_patch(p,&orig.revision,patch.clone(),vec![]).unwrap();
        assert_eq!(open(p).unwrap().files,docs(&[("alpha","三"),("beta","二")]));
        assert!(save_patch(p,&orig.revision,patch,vec![]).is_err());
        assert!(save_patch(p,&rev,Texts::new(),vec!["Noesis/beta.md".to_string()]).is_err());
        let mut edit=Texts::new();
        edit.insert(INDEX.into(),docs(&[("alpha","三")])[INDEX].clone());
        save_patch(p,&rev,edit,vec!["Noesis/beta.md".to_string()]).unwrap();
        assert_eq!(open(p).unwrap().files,docs(&[("alpha","三")]));
    }
    #[test]
    fn no_patch_can_overwrite_an_external_change() {
        let root=Workspace::new();
        let orig=put(&root.0,&[("a","原始内容"),("b","未动")]);
        fs::write(root.0.join("Noesis/b.md"),"外部编辑").unwrap();
        let mut patch=Texts::new();
        patch.insert("Noesis/a.md".into(),"新内容".into());
        assert!(save_patch(&root.0,&orig.revision,patch,vec![]).is_err());
        assert_eq!(open(&root.0).unwrap().files,docs(&[("a","原始内容"),("b","外部编辑")]));
    }
    #[test]
    fn empty_open_does_not_create_anything() {
        let root = Workspace::new();
        let empty = open(&root.0).unwrap();
        assert_eq!(
            empty.revision,
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert!(empty.files.is_empty());
        assert!(names_in(&root.0).unwrap().is_empty());
        assert!(open(&root.0.join("不存在")).is_err());
        assert!(save(&root.0.join("不存在"), &empty.revision, docs(&[])).is_err());
    }

    #[test]
    fn raw_round_trip_update_and_delete_preserve_unmanaged_data() {
        let root = Workspace::new();
        let root = &root.0;
        fs::create_dir(root.join(NOTES)).unwrap();
        let personal = root.join("Noesis/私人.md");
        fs::write(&personal, [0xff, 0x80]).unwrap();
        let first = put(root, &[("Z_2-a", "\u{feff}字\r\n"), ("b", "")]);
        assert_eq!(
            save(root, &first.revision, first.files.clone()).unwrap(),
            first.revision
        );
        assert!(history(&root.join(META)).unwrap().is_empty());
        let second = put(root, &[("Z_2-a", "字\n"), ("c", "别的文字")]);
        assert_ne!(first.revision, second.revision);
        assert!(!root.join("Noesis/b.md").exists());
        assert_eq!(
            fs::read_to_string(root.join(INDEX)).unwrap(),
            second.files[INDEX]
        );
        put(root, &[]);
        assert_eq!(names_in(&root.join(NOTES)).unwrap(), ["私人.md"]);
        assert_eq!(fs::read(personal).unwrap(), [0xff, 0x80]);
    }

    #[test]
    fn restrict_paths_manifest_and_case() {
        let root = Workspace::new();
        let root = &root.0;
        let rev = open(root).unwrap().revision;
        for id in [
            "",
            "1a",
            "_a",
            "-a",
            "foo.bar",
            "汉字",
            "a/",
            "a/../b",
            "..",
            "/tmp/f",
            "a\\b",
            "a:b",
            "CON",
            "pRn",
            "aux",
            "NuL",
            "Lpt9",
            "com1",
            &"x".repeat(65),
        ] {
            assert!(save(root, &rev, docs(&[(id, "bad")])).is_err(), "{id}");
        }
        for raw in [
            "null",
            "{}",
            "[[]]",
            r#"{"managed":null}"#,
            r#"{"managed":["../x"]}"#,
            r#"{"managed":["Noesis/a.md","Noesis/a.md"]}"#,
            r#"{"managed":[],"managed":[]}"#,
            r#"{"managed":["Noesis/X.MD"]}"#,
        ] {
            assert!(
                save(root, &rev, Texts::from([(INDEX.into(), raw.into())])).is_err(),
                "{raw}"
            );
        }
        assert!(save(root, &rev, Texts::new()).is_err());
        let mut extra = docs(&[]);
        extra.insert("Noesis/free.md".into(), "!".into());
        assert!(save(root, &rev, extra).is_err());
        let mut missing = docs(&[("a", "!")]);
        missing.remove("Noesis/a.md");
        assert!(save(root, &rev, missing).is_err());
        assert!(save(root, &rev, docs(&[("a", "a"), ("A", "b")])).is_err());
        assert!(!root.join(META).exists());
        put(root, &[(&"a".repeat(64), "可以")]);
    }

    #[test]
    fn detects_external_edits_missing_notes_and_invalid_index() {
        let root = Workspace::new();
        let root = &root.0;
        let original = put(root, &[("a", "原值")]);
        let note = root.join("Noesis/a.md");
        fs::write(&note, "外部改动").unwrap();
        assert!(save(root, &original.revision, docs(&[("a", "覆盖")])).is_err());
        assert_eq!(fs::read_to_string(&note).unwrap(), "外部改动");
        assert_ne!(open(root).unwrap().revision, original.revision);
        fs::remove_file(&note).unwrap();
        assert!(open(root).is_err());
        assert!(save(root, &original.revision, docs(&[])).is_err());
        fs::write(root.join(INDEX), r#"{"managed":["../private.md"]}"#).unwrap();
        assert!(open(root).is_err());
        assert!(save(root, &original.revision, original.files).is_err());
    }

    #[test]
    fn same_bytes_do_not_make_an_unmanaged_note_ours() {
        let root = Workspace::new();
        let root = &root.0;
        let original = put(root, &[("a", "A")]);
        fs::write(root.join("Noesis/free.md"), "个人笔记").unwrap();
        for id in ["free", "Free", "A"] {
            assert!(save(root, &original.revision, docs(&[(id, "个人笔记")])).is_err());
        }
        assert_eq!(open(root).unwrap(), original);
        assert_eq!(
            fs::read_to_string(root.join("Noesis/free.md")).unwrap(),
            "个人笔记"
        );
    }

    #[test]
    fn exclusive_lock_prevents_competing_writers_and_releases_on_drop() {
        let root = Workspace::new();
        let root = &root.0;
        let initial = put(root, &[]);
        let guard = lock(&root.join(META)).unwrap();
        assert!(save(root, &initial.revision, docs(&[("a", "!")])).is_err());
        assert!(open(root).is_err());
        drop(guard);
        assert_eq!(open(root).unwrap(), initial);
    }

    #[test]
    fn publish_new_preserves_intervening_file_and_staged_copy() {
        let dir=Workspace::new();
        let a=dir.0.join("staged");let b=dir.0.join("用户.md");
        fs::write(&a,"暂存").unwrap();
        fs::write(&b,"外部内容").unwrap();
        assert!(publish_new(&a,&b).is_err());
        assert_eq!(fs::read_to_string(&a).unwrap(),"暂存");
        assert_eq!(fs::read_to_string(&b).unwrap(),"外部内容");
    }

    #[test]
    fn partial_install_and_interrupted_restore_are_idempotent() {
        let root = Workspace::new();
        let root = &root.0;
        let old = put(root, &[("a", "1"), ("b", "2")]);
        pending(root, old.clone(), &[("a", "改"), ("c", "3")]);
        let tx = root.join(META).join(PENDING);
        fs::rename(tx.join("0.new"), root.join("Noesis/a.md")).unwrap();
        fs::remove_file(root.join("Noesis/b.md")).unwrap();
        #[cfg(windows)]
        publish_new(&tx.join("2.new"), &root.join("Noesis/c.md")).unwrap();
        #[cfg(not(windows))]
        fs::hard_link(tx.join("2.new"), root.join("Noesis/c.md")).unwrap();
        assert_eq!(open(root).unwrap(), old);
        assert!(!root.join("Noesis/c.md").exists());
        assert!(!tx.exists());
        let next = pending(root, old.clone(), &[("a", "再次修改")]);
        next.apply(root, false).unwrap();
        #[cfg(windows)]
        publish_new(&tx.join("1.old"), &root.join("Noesis/b.md")).unwrap();
        #[cfg(not(windows))]
        fs::hard_link(tx.join("1.old"), root.join("Noesis/b.md")).unwrap();
        assert_eq!(open(root).unwrap(), old);
        assert_eq!(open(root).unwrap(), old);
        assert!(!tx.exists());
    }

    #[test]
    fn save_recovers_before_comparing_expected_revision() {
        let root = Workspace::new();
        let root = &root.0;
        let old = put(root, &[("a", "1")]);
        let tx = pending(root, old.clone(), &[("b", "2")]);
        tx.apply(root, false).unwrap();
        assert!(save(root, &tx.after.revision, docs(&[])).is_err());
        assert_eq!(open(root).unwrap(), old);
        assert!(!root.join("Noesis/b.md").exists());
    }

    #[test]
    fn recovery_stops_before_touching_any_external_edit() {
        let root = Workspace::new();
        let root = &root.0;
        let old = put(root, &[("a", "1"), ("b", "2")]);
        let tx = pending(root, old.clone(), &[("a", "3"), ("b", "4")]);
        tx.apply(root, false).unwrap();
        let edited = root.join("Noesis/b.md");
        fs::write(&edited, "外部文本").unwrap();
        assert!(open(root).is_err());
        assert!(root.join(META).join(PENDING).exists());
        assert_eq!(fs::read_to_string(root.join("Noesis/a.md")).unwrap(), "3");
        assert_eq!(fs::read_to_string(&edited).unwrap(), "外部文本");
        fs::write(&edited, "4").unwrap();
        assert_eq!(open(root).unwrap(), old);
    }

    #[test]
    fn backup_retention_preserves_unrecognized_files() {
        let root = Workspace::new();
        let root = &root.0;
        let mut old = vec![put(root, &[("a", "0")])];
        let meta = root.join(META);
        let foreign = meta.join(format!("{BACKUP}{:032x}-{}", 0, "a".repeat(64)));
        fs::create_dir(&foreign).unwrap();
        fs::write(foreign.join(BEFORE), "用户文件").unwrap();
        for i in 1..=13 {
            old.push(put(root, &[("a", &i.to_string())]));
        }
        let snapshots: Vec<_> = history(&meta)
            .unwrap()
            .into_iter()
            .filter_map(|(_, path, _)| load_record(&path.join(BEFORE), false).ok())
            .collect();
        assert_eq!(snapshots, old[3..13]);
        assert_eq!(
            fs::read_to_string(foreign.join(BEFORE)).unwrap(),
            "用户文件"
        );
    }

    #[cfg(unix)]
    #[test]
    fn reject_symbolic_links_junction_paths_and_unrelated_hard_links() {
        use std::os::unix::fs::symlink;
        let root = Workspace::new();
        let other = Workspace::new();
        let external = other.0.join("secret.md");
        fs::write(&external, "外部内容").unwrap();
        let root = &root.0;
        let rev = open(root).unwrap().revision;
        symlink(&other.0, root.join(META)).unwrap();
        assert!(open(root).is_err());
        assert!(save(root, &rev, docs(&[])).is_err());
        fs::remove_file(root.join(META)).unwrap();
        symlink(&other.0, root.join(NOTES)).unwrap();
        assert!(save(root, &rev, docs(&[("a", "1")])).is_err());
        fs::remove_file(root.join(NOTES)).unwrap();
        let before = put(root, &[("a", "a")]);
        let file = root.join("Noesis/a.md");
        fs::remove_file(&file).unwrap();
        symlink(&external, &file).unwrap();
        assert!(open(root).is_err());
        assert!(save(root, &before.revision, docs(&[])).is_err());
        fs::remove_file(&file).unwrap();
        fs::hard_link(&external, &file).unwrap();
        assert!(open(root).is_err());
        fs::remove_file(&file).unwrap();
        fs::write(&file, "a").unwrap();
        symlink(&other.0, root.join(META).join(PENDING)).unwrap();
        assert!(open(root).is_err());
        assert_eq!(fs::read_to_string(external).unwrap(), "外部内容");
        assert_eq!(names_in(&other.0).unwrap(), ["secret.md"]);
    }
    fn patch_history(prev: &Files, root: &Path, x: i32, data: Option<&str>) -> Files {
        let index = serde_json::json!({"format":5,"managed":[],"blocks":["@h01"],"x":x});
        let mut patch=Texts::new();
        patch.insert(INDEX.to_owned(),index.to_string());
        if let Some(body)=data { patch.insert("@h01".into(),body.to_string()); }
        let rev=save_patch(root,&prev.revision,patch,vec![]).unwrap();
        let disk=open(root).unwrap();
        assert_eq!(disk.revision,rev);
        assert!(!disk.files.contains_key("@h01"));
        disk
    }
    #[test]
    fn archived_history_is_verified_and_unchanged_across_moves_and_recovery() {
        let w=Workspace::new();
        let root=&w.0;
        let a=patch_history(&open(root).unwrap(),root,1,Some("最初的文字"));
        let b=patch_history(&a,root,2,None);
        assert_ne!(a.revision,b.revision);
        assert_eq!(hydrate(root,b.clone()).unwrap().files["@h01"],"最初的文字");
        let folder=root.join(META).join("noesis-objects-v1");
        assert_eq!(names_in(&folder).unwrap().len(),1);
        let c=patch_history(&b,root,3,Some("后来修改"));
        let entries=list_backups(root).unwrap();
        assert_eq!(entries.len(),2);
        let copy=read_backup(root,&entries[0].id).unwrap();
        assert_eq!(copy.files["@h01"],"最初的文字");
        assert!(read_backup(root,"../escape").is_err());
        assert_eq!(open(root).unwrap(),c);
        let mut d=c;
        for i in 4..17 {d=patch_history(&d,root,i,None)}
        assert_eq!(list_backups(root).unwrap().len(),10);
        let names=names_in(&folder).unwrap();
        assert_eq!(names.len(),1);
        let path=folder.join(&names[0]);
        fs::write(&path,"外部变更").unwrap();
        assert!(hydrate(root,d).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(),"外部变更");
    }
    #[test]
    fn bad_block_name_or_missing_block_cannot_publish_a_partial_layout() {
        let w=Workspace::new();let root=&w.0;
        let before=put(root,&[("a","原文")]);
        for slot in ["@h00","@h../file","@hGG","bad","@trash"] {
            let mut patch=Texts::new();
            let index=serde_json::json!({"format":5,"managed":["Noesis/a.md"],"blocks":[slot]});
            patch.insert(INDEX.into(),index.to_string());
            assert!(save_patch(root,&before.revision,patch,vec![]).is_err());
            assert_eq!(open(root).unwrap(),before);
        }
    }
}
