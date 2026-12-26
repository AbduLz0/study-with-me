//! Bringing lecture files in. Originals are copied and never modified. Presentations
//! are rendered to PDF by LibreOffice, so slides keep their real layout.
use crate::db::Store;
use crate::error::{AppError, Result};
use crate::pptx;
use base64::Engine;
use rusqlite::{params, OptionalExtension};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::Duration;
use tauri::ipc::{Channel, Response};
use tauri::State;

const PRESENTATIONS: &[&str] = &["pptx", "ppt", "ppsx", "pps", "odp"];
const MAX_BYTES: u64 = 1024 * 1024 * 1024;
const CONVERT_TIMEOUT: Duration = Duration::from_secs(300);

/// One conversion at a time: LibreOffice locks its profile folder.
#[derive(Default)]
pub struct Converter(tokio::sync::Mutex<()>);

#[derive(Serialize)]
pub struct Candidate {
    path: String,
    name: String,
    size: u64,
    supported: bool,
}

fn extension(p: &Path) -> String {
    p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase()
}

fn supported(p: &Path) -> bool {
    let e = extension(p);
    e == "pdf" || PRESENTATIONS.contains(&e.as_str())
}

/// Expands dropped folders and says which files can be imported.
#[tauri::command(async)]
pub fn inspect_paths(paths: Vec<String>) -> Vec<Candidate> {
    fn visit(p: &Path, depth: usize, explicit: bool, out: &mut Vec<Candidate>) {
        if out.len() >= 200 {
            return;
        }
        let Ok(meta) = std::fs::metadata(p) else { return };
        if meta.is_dir() {
            if depth > 2 { return; }
            let mut items: Vec<PathBuf> =
                std::fs::read_dir(p).map(|d| d.flatten().map(|e| e.path()).collect()).unwrap_or_default();
            items.sort();
            for i in items {
                visit(&i, depth + 1, false, out);
            }
            return;
        }
        let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("").to_string();
        let ok = supported(p) && !name.starts_with("~$") && !name.starts_with('.');
        if ok || explicit {
            out.push(Candidate { path: p.display().to_string(), name, size: meta.len(), supported: ok });
        }
    }
    let mut out = vec![];
    for p in paths {
        visit(Path::new(&p), 0, true, &mut out);
    }
    out
}

fn looks_right(path: &Path, ext: &str) -> bool {
    let mut head = [0u8; 1024];
    let n = std::fs::File::open(path).and_then(|mut f| f.read(&mut head)).unwrap_or(0);
    let head = &head[..n];
    match ext {
        "pdf" => head.windows(5).any(|w| w == b"%PDF-"),
        "ppt" | "pps" => head.starts_with(&[0xD0, 0xCF, 0x11, 0xE0]),
        _ => head.starts_with(b"PK"),
    }
}

fn hash_file(path: &Path) -> Result<String> {
    let mut f = std::fs::File::open(path)?;
    let mut h = Sha256::new();
    std::io::copy(&mut f, &mut h)?;
    Ok(format!("{:x}", h.finalize()))
}

/// Program and leading arguments that start LibreOffice, if it is installed.
fn find_office() -> Option<(PathBuf, Vec<String>)> {
    let mut candidates: Vec<PathBuf> = vec![];
    if let Some(paths) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&paths) {
            for n in ["soffice", "libreoffice", "soffice.exe"] {
                candidates.push(dir.join(n));
            }
        }
    }
    for p in [
        "/usr/lib/libreoffice/program/soffice",
        "/opt/libreoffice/program/soffice",
        "/snap/bin/libreoffice",
        "/Applications/LibreOffice.app/Contents/MacOS/soffice",
        "C:\\Program Files\\LibreOffice\\program\\soffice.exe",
        "C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe",
    ] {
        candidates.push(p.into());
    }
    if let Some(p) = candidates.into_iter().find(|p| p.is_file()) {
        return Some((p, vec![]));
    }
    let home = std::env::var("HOME").unwrap_or_default();
    [PathBuf::from("/var/lib/flatpak/app/org.libreoffice.LibreOffice"), Path::new(&home).join(".local/share/flatpak/app/org.libreoffice.LibreOffice")]
        .iter()
        .any(|p| p.exists())
        .then(|| ("flatpak".into(), vec!["run".into(), "org.libreoffice.LibreOffice".into()]))
}

#[tauri::command]
pub fn converter_available() -> bool {
    find_office().is_some()
}

async fn convert(store_root: &Path, source: &Path, out_dir: &Path) -> Result<()> {
    let (program, lead) = find_office().ok_or_else(|| AppError::new("converter_missing", ""))?;
    // A snap may not read hidden folders such as ~/.local/share, so it works in its own folder instead.
    let snap_room = match snap_folder(Path::new(&program)) {
        Some(d) => {
            std::fs::create_dir_all(&d)?;
            Some(tempfile::Builder::new().prefix("study-with-me-").tempdir_in(d)?)
        }
        None => None,
    };
    let final_dir = out_dir;
    let moved;
    let (source, out_dir, store_root) = match &snap_room {
        Some(room) => {
            moved = room.path().join(source.file_name().unwrap_or_default());
            std::fs::copy(source, &moved)?;
            (moved.as_path(), room.path(), room.path())
        }
        None => (source, out_dir, store_root),
    };
    let profile = store_root.join("converter-profile");
    std::fs::create_dir_all(&profile)?;
    let profile = profile.display().to_string().replace('\\', "/").replace(' ', "%20");
    let slash = if profile.starts_with('/') { "" } else { "/" };
    let mut cmd = tokio::process::Command::new(program);
    cmd.args(lead)
        .arg(format!("-env:UserInstallation=file://{slash}{profile}"))
        .args(["--headless", "--norestore", "--nolockcheck", "--convert-to", "pdf", "--outdir"])
        .arg(out_dir)
        .arg(source)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true);
    if std::env::var_os("APPIMAGE").is_some() {
        // The AppImage's own libraries must not leak into LibreOffice.
        for v in ["LD_LIBRARY_PATH", "PYTHONHOME", "PYTHONPATH", "GTK_PATH", "GIO_MODULE_DIR", "GDK_PIXBUF_MODULE_FILE"] {
            cmd.env_remove(v);
        }
    }
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // no console window
    match tokio::time::timeout(CONVERT_TIMEOUT, cmd.status()).await {
        Err(_) => return Err(AppError::new("convert_timeout", "")),
        Ok(Err(e)) => return Err(AppError::new("convert_failed", e)),
        Ok(Ok(_)) => {}
    }
    let made = out_dir.join("source.pdf");
    if !made.is_file() || !looks_right(&made, "pdf") {
        return Err(AppError::new("convert_failed", "no output"));
    }
    if snap_room.is_some() {
        std::fs::copy(made, final_dir.join("slides.pdf"))?;
    } else {
        std::fs::rename(made, final_dir.join("slides.pdf"))?;
    }
    Ok(())
}

/// The folder a snap-packaged LibreOffice is allowed to use, or None for every other kind of install.
fn snap_folder(program: &Path) -> Option<PathBuf> {
    let real = std::fs::canonicalize(program).ok()?;
    let is_snap = program.starts_with("/snap") || real.ends_with("bin/snap");
    is_snap.then(|| std::env::var_os("HOME").map(|h| Path::new(&h).join("snap/libreoffice/common"))).flatten()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase", tag = "status")]
pub enum Imported {
    #[serde(rename_all = "camelCase")]
    Added { id: i64 },
    #[serde(rename_all = "camelCase")]
    Duplicate { id: i64, title: String },
}

/// Copies and converts one file. The new document stays hidden until the page has
/// opened it and called `finish_import`, so a broken file never reaches the library.
#[tauri::command]
pub async fn import_file(
    store: State<'_, Store>,
    converter: State<'_, Converter>,
    chapter_id: i64,
    path: String,
    title: String,
    allow_duplicate: bool,
    stage: Channel<String>,
) -> Result<Imported> {
    let source = PathBuf::from(&path);
    let ext = extension(&source);
    if !supported(&source) {
        return Err(AppError::new("unsupported_type", ext));
    }
    let size = std::fs::metadata(&source)?.len();
    if size > MAX_BYTES {
        return Err(AppError::new("file_too_large", size));
    }
    if size == 0 || !looks_right(&source, &ext) {
        return Err(AppError::new("damaged", "signature"));
    }
    let _ = stage.send("copying".into());
    let hash = {
        let s = source.clone();
        tauri::async_runtime::spawn_blocking(move || hash_file(&s)).await.map_err(|e| AppError::new("storage", e))??
    };
    if !allow_duplicate {
        let found = store
            .conn()
            .query_row(
                "SELECT d.id, d.title FROM documents d JOIN chapters h ON h.id=d.chapter_id
                 WHERE d.sha256=?1 AND d.page_count>0 AND h.course_id=(SELECT course_id FROM chapters WHERE id=?2)",
                params![hash, chapter_id],
                |r| Ok(Imported::Duplicate { id: r.get(0)?, title: r.get(1)? }),
            )
            .optional()?;
        if let Some(d) = found {
            return Ok(d);
        }
    }
    let documents = store.root.join("documents");
    let dir = tempfile::Builder::new().prefix("doc-").rand_bytes(12).tempdir_in(&documents)?;
    let is_pdf = ext == "pdf";
    let copy = dir.path().join(if is_pdf { "slides.pdf".into() } else { format!("source.{ext}") });
    tokio::fs::copy(&source, &copy).await?;
    let mut compat = vec![];
    if !is_pdf {
        let _guard = converter.0.lock().await;
        let _ = stage.send("converting".into());
        if matches!(ext.as_str(), "pptx" | "ppsx") {
            compat = pptx::inspect(&copy);
        } else {
            compat.push(serde_json::json!({"kind": "legacy", "count": 1}));
        }
        convert(&store.root, &copy, dir.path()).await?;
    }
    let original = source.file_name().and_then(|n| n.to_str()).unwrap_or("lecture").to_string();
    let title = if title.trim().is_empty() { original.clone() } else { title.trim().chars().take(160).collect() };
    let folder = dir.keep();
    let name = folder.file_name().unwrap().to_string_lossy().to_string();
    let c = store.conn();
    let inserted = c.execute(
        "INSERT INTO documents(chapter_id,title,original_name,kind,sha256,folder,compat,position)
         VALUES (?1,?2,?3,?4,?5,?6,?7,(SELECT coalesce(max(position),-1)+1 FROM documents WHERE chapter_id=?1))",
        params![chapter_id, title, original, if is_pdf { "pdf" } else { "presentation" }, hash, name, serde_json::to_string(&compat)?],
    );
    if let Err(e) = inserted {
        let _ = std::fs::remove_dir_all(&folder);
        return Err(e.into());
    }
    Ok(Imported::Added { id: c.last_insert_rowid() })
}

#[tauri::command(async)]
pub fn finish_import(store: State<'_, Store>, id: i64, pages: i64, cover: String) -> Result<()> {
    let bytes = base64::engine::general_purpose::STANDARD.decode(cover).map_err(|e| AppError::new("bad_request", e))?;
    std::fs::write(store.document_dir(id)?.join("cover.jpg"), bytes)?;
    store.conn().execute("UPDATE documents SET page_count=?1 WHERE id=?2", params![pages.max(1), id])?;
    Ok(())
}

/// Removes imports that never finished, for example after a crash mid-conversion.
pub fn sweep(store: &Store) -> Result<()> {
    let known: Vec<String> = {
        let c = store.conn();
        c.execute("DELETE FROM documents WHERE page_count=0", [])?;
        let rows = c.prepare("SELECT folder FROM documents")?.query_map([], |r| r.get(0))?.collect::<std::result::Result<_, _>>()?;
        rows
    };
    for e in std::fs::read_dir(store.root.join("documents"))?.flatten() {
        let name = e.file_name().to_string_lossy().to_string();
        if name.starts_with("doc-") && !known.contains(&name) {
            let _ = std::fs::remove_dir_all(e.path());
        }
    }
    Ok(())
}

#[tauri::command(async)]
pub fn document_size(store: State<'_, Store>, id: i64) -> Result<u64> {
    Ok(std::fs::metadata(store.document_dir(id)?.join("slides.pdf"))?.len())
}

/// Serves part of a PDF, so large lectures open without loading the whole file.
#[tauri::command(async)]
pub fn read_document(store: State<'_, Store>, id: i64, start: u64, end: u64) -> Result<Response> {
    let mut f = std::fs::File::open(store.document_dir(id)?.join("slides.pdf"))?;
    let end = end.min(f.metadata()?.len());
    let len = end.saturating_sub(start).min(32 * 1024 * 1024);
    f.seek(SeekFrom::Start(start))?;
    let mut buf = Vec::with_capacity(len as usize);
    f.take(len).read_to_end(&mut buf)?;
    Ok(Response::new(buf))
}

#[tauri::command(async)]
pub fn read_cover(store: State<'_, Store>, id: i64) -> Result<Response> {
    Ok(Response::new(std::fs::read(store.document_dir(id)?.join("cover.jpg"))?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn checks_content_not_just_the_name() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("a.pdf");
        std::fs::write(&p, "just text").unwrap();
        assert!(!looks_right(&p, "pdf"));
        std::fs::write(&p, "%PDF-1.7\n").unwrap();
        assert!(looks_right(&p, "pdf"));
    }

    #[test]
    fn expands_folders_and_skips_lock_files() {
        let d = tempfile::tempdir().unwrap();
        for n in ["b.pptx", "a.pdf", "~$b.pptx", "notes.txt"] {
            std::fs::write(d.path().join(n), "x").unwrap();
        }
        let names: Vec<_> = inspect_paths(vec![d.path().display().to_string()]).into_iter().map(|c| c.name).collect();
        assert_eq!(names, ["a.pdf", "b.pptx"]);
        let txt = inspect_paths(vec![d.path().join("notes.txt").display().to_string()]);
        assert!(!txt[0].supported);
    }

    #[test]
    fn sweep_removes_unfinished_imports() {
        let d = tempfile::tempdir().unwrap();
        let s = Store::in_memory(d.path());
        std::fs::create_dir_all(s.root.join("documents/doc-orphan")).unwrap();
        sweep(&s).unwrap();
        assert!(!s.root.join("documents/doc-orphan").exists());
    }
}
