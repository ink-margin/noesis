// Immutable history and recycle-bin blocks. This module is a child of store so it
// uses exactly the same lock, path checks, fsync and transaction ordering as notes.
use super::*;
const DIR: &str = "noesis-objects-v1";

#[derive(Default, Deserialize)]
struct Manifest {
    #[serde(default)]
    blocks: Vec<String>,
    #[serde(default)]
    archive: Texts,
}
fn manifest(index: Option<&String>) -> Result<Manifest> {
    let Some(raw) = index else { return Ok(Manifest::default()) };
    let m: Manifest = serde_json::from_str(raw).map_err(|e| format!("历史索引无效（{e}）"))?;
    let mut seen = BTreeSet::new();
    for slot in &m.blocks {
        if !(slot == "@trash" || (slot.len() == 4 && slot.starts_with("@h") && hex(&slot[2..])))
            || !seen.insert(slot.clone()) {
            return Err("历史分块标识无效".into());
        }
    }
    for (slot, id) in &m.archive {
        if !seen.contains(slot) || id.len() != 64 || !hex(id) {
            return Err("历史文件标识无效".into());
        }
    }
    Ok(m)
}
fn hex(s: &str) -> bool {
    s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
fn digest(s: &str) -> String { format!("{:x}", Sha256::digest(s.as_bytes())) }
fn folder(root: &Path, create: bool) -> Result<PathBuf> {
    let meta = root.join(META);
    exact(&meta, [DIR])?;
    if create { ensure_dir(&meta, DIR)?; }
    let dir = meta.join(DIR);
    require_dir(&dir)?;
    Ok(dir)
}
fn load(dir: &Path, id: &str) -> Result<String> {
    let body = read(&dir.join(format!("{id}.json")), None)?
        .ok_or("历史分块缺失，请保留原工作区并检查备份")?;
    if digest(&body) != id { return Err("历史分块校验失败，已停止载入".into()); }
    Ok(body)
}
fn publish(dir: &Path, body: &str) -> Result<String> {
    let id = digest(body);
    let path = dir.join(format!("{id}.json"));
    if entry(&path)?.is_none() {
        let temp = dir.join(format!("pending-{:032x}-{}", nonce(), std::process::id()));
        write_new(&temp, body.as_bytes())?;
        if let Err(e) = publish_new(&temp, &path) {
            discard(&temp, body);
            return Err(e);
        }
    }
    if load(dir, &id)? != body { return Err("分块写入校验失败".into()); }
    Ok(id)
}

// The caller's index omits physical names. Reuse existing references by slot,
// publish changed bytes first and publish the new manifest last, in Transaction.
pub(super) fn pack(root: &Path, old: &Files, changes: &mut Texts) -> Result<()> {
    if !changes.contains_key(INDEX) { return Ok(()) }
    let m = manifest(changes.get(INDEX))?;
    if !m.archive.is_empty() { return Err("不能直接指定历史文件".into()); }
    if m.blocks.is_empty() { return Ok(()) }
    let prior = manifest(old.files.get(INDEX))?;
    let dir = folder(root, true)?;
    let mut refs = Texts::new();
    for slot in m.blocks {
        let id = if let Some(body) = changes.remove(&slot) {
            publish(&dir, &body)?
        } else {
            let id = prior.archive.get(&slot).ok_or("没有旧历史可复用")?;
            // Never follow symlinks, including when reusing an immutable block.
            let p = dir.join(format!("{id}.json"));
            plain(&p, &entry(&p)?.ok_or("历史文件缺失，已停止保存")?, None)?;
            id.clone()
        };
        refs.insert(slot, id);
    }
    sync_dir(&dir)?;
    let index = changes.get_mut(INDEX).ok_or("缺少布局")?;
    let head = index.trim_end().strip_suffix('}').ok_or("无效的历史布局")?;
    let refs = serde_json::to_string(&refs).map_err(|e| e.to_string())?;
    *index = format!("{head},\"archive\":{refs}}}\n");
    let parsed = manifest(Some(index))?;
    if parsed.archive.len() != parsed.blocks.len() { return Err("历史清单不完整".into()); }
    Ok(())
}
pub(super) fn expand(root: &Path, mut data: Files) -> Result<Files> {
    let m = manifest(data.files.get(INDEX))?;
    if m.archive.len() != m.blocks.len() { return Err("历史清单不完整".into()); }
    if !m.blocks.is_empty() {
        let dir = folder(root, false)?;
        for (slot, id) in m.archive {
            data.files.insert(slot, load(&dir, &id)?);
        }
    }
    Ok(data)
}
// Collect only blocks belonging to a verified, just-expired snapshot. Unknown
// files and corrupt records are never removed. Called under the workspace lock.
pub(super) fn retire(meta: &Path, expired: &Files) -> Result<()> {
    let root = meta.parent().ok_or("目录无效")?;
    let mut candidates: BTreeSet<String> = manifest(expired.files.get(INDEX))?.archive.into_values().collect();
    if candidates.is_empty() { return Ok(()) }
    let current = read(&root.join(INDEX), None)?.ok_or("缺少当前索引")?;
    for id in manifest(Some(&current))?.archive.values() { candidates.remove(id); }
    for (_, path, rev) in history(meta)?.into_iter().rev() {
        if candidates.is_empty() { return Ok(()) }
        require_dir(&path)?;
        let item = load_record(&path.join(BEFORE), false)?;
        if item.revision != rev { return Err("备份索引异常".into()); }
        for id in manifest(item.files.get(INDEX))?.archive.values() { candidates.remove(id); }
    }
    let dir = folder(root, false)?;
    for id in candidates {
        if let Ok(body) = load(&dir, &id) { discard(&dir.join(format!("{id}.json")), &body); }
    }
    Ok(())
}
