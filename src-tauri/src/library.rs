//! Semester → course → chapter → document tree, and everything attached to a slide.
use crate::db::Store;
use crate::error::{AppError, Result};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Semester {
    id: i64,
    name: String,
    courses: Vec<Course>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Course {
    id: i64,
    semester_id: i64,
    name: String,
    color: String,
    exam_format: Option<String>,
    exam_date: Option<String>,
    language: Option<String>,
    depth: Option<String>,
    chapters: Vec<Chapter>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Chapter {
    id: i64,
    course_id: i64,
    name: String,
    completed_at: Option<i64>,
    documents: Vec<Document>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    pub id: i64,
    chapter_id: i64,
    title: String,
    original_name: String,
    kind: String,
    page_count: i64,
    compat: serde_json::Value,
    last_slide: i64,
    zoom: f64,
    fit: String,
    last_opened_at: Option<i64>,
    seen: i64,
    study_seconds: i64,
}

const DOC_COLUMNS: &str = "d.id, d.chapter_id, d.title, d.original_name, d.kind, d.page_count, d.compat, d.last_slide, d.zoom, d.fit, d.last_opened_at,
  (SELECT count(*) FROM slide_views v WHERE v.document_id=d.id),
  (SELECT coalesce(sum(seconds),0) FROM sessions s WHERE s.document_id=d.id)";

fn read_document(r: &rusqlite::Row) -> rusqlite::Result<Document> {
    Ok(Document {
        id: r.get(0)?,
        chapter_id: r.get(1)?,
        title: r.get(2)?,
        original_name: r.get(3)?,
        kind: r.get(4)?,
        page_count: r.get(5)?,
        compat: serde_json::from_str(&r.get::<_, String>(6)?).unwrap_or_default(),
        last_slide: r.get(7)?,
        zoom: r.get(8)?,
        fit: r.get(9)?,
        last_opened_at: r.get(10)?,
        seen: r.get(11)?,
        study_seconds: r.get(12)?,
    })
}

pub fn get_document_row(c: &Connection, id: i64) -> Result<Document> {
    Ok(c.query_row(&format!("SELECT {DOC_COLUMNS} FROM documents d WHERE d.id=?1"), [id], read_document)?)
}

pub fn load_tree(c: &Connection) -> Result<Vec<Semester>> {
    let mut docs: Vec<Document> = c
        // Half-finished imports have no pages yet and stay hidden.
        .prepare(&format!("SELECT {DOC_COLUMNS} FROM documents d WHERE d.page_count>0 ORDER BY d.position, d.id"))?
        .query_map([], read_document)?
        .collect::<std::result::Result<_, _>>()?;
    let mut chapters: Vec<Chapter> = c
        .prepare("SELECT id, course_id, name, completed_at FROM chapters ORDER BY position, id")?
        .query_map([], |r| {
            Ok(Chapter { id: r.get(0)?, course_id: r.get(1)?, name: r.get(2)?, completed_at: r.get(3)?, documents: vec![] })
        })?
        .collect::<std::result::Result<_, _>>()?;
    let mut courses: Vec<Course> = c
        .prepare("SELECT id, semester_id, name, color, exam_format, exam_date, language, depth FROM courses ORDER BY position, id")?
        .query_map([], |r| {
            Ok(Course {
                id: r.get(0)?,
                semester_id: r.get(1)?,
                name: r.get(2)?,
                color: r.get(3)?,
                exam_format: r.get(4)?,
                exam_date: r.get(5)?,
                language: r.get(6)?,
                depth: r.get(7)?,
                chapters: vec![],
            })
        })?
        .collect::<std::result::Result<_, _>>()?;
    let mut semesters: Vec<Semester> = c
        .prepare("SELECT id, name FROM semesters ORDER BY position, id")?
        .query_map([], |r| Ok(Semester { id: r.get(0)?, name: r.get(1)?, courses: vec![] }))?
        .collect::<std::result::Result<_, _>>()?;
    for ch in &mut chapters {
        let (mine, rest) = docs.into_iter().partition(|d| d.chapter_id == ch.id);
        ch.documents = mine;
        docs = rest;
    }
    for co in &mut courses {
        let (mine, rest) = chapters.into_iter().partition(|x| x.course_id == co.id);
        co.chapters = mine;
        chapters = rest;
    }
    for s in &mut semesters {
        let (mine, rest) = courses.into_iter().partition(|x| x.semester_id == s.id);
        s.courses = mine;
        courses = rest;
    }
    Ok(semesters)
}

#[tauri::command]
pub fn get_library(store: State<Store>) -> Result<Vec<Semester>> {
    load_tree(&store.conn())
}

/// The four movable kinds. Table and parent column names come from here, never from the page.
#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Semester,
    Course,
    Chapter,
    Document,
}

impl Kind {
    fn table(self) -> &'static str {
        match self {
            Kind::Semester => "semesters",
            Kind::Course => "courses",
            Kind::Chapter => "chapters",
            Kind::Document => "documents",
        }
    }
    fn parent(self) -> Option<&'static str> {
        match self {
            Kind::Semester => None,
            Kind::Course => Some("semester_id"),
            Kind::Chapter => Some("course_id"),
            Kind::Document => Some("chapter_id"),
        }
    }
    fn name_column(self) -> &'static str {
        if self == Kind::Document { "title" } else { "name" }
    }
}

fn clean_name(name: &str) -> Result<String> {
    let name: String = name.trim().chars().filter(|c| !c.is_control()).take(160).collect();
    if name.is_empty() {
        return Err(AppError::new("name_empty", ""));
    }
    Ok(name)
}

pub fn create(c: &Connection, kind: Kind, parent: Option<i64>, name: &str) -> Result<i64> {
    let name = clean_name(name)?;
    match kind.parent() {
        None => c.execute(
            "INSERT INTO semesters(name, position) VALUES (?1, (SELECT coalesce(max(position),-1)+1 FROM semesters))",
            [&name],
        )?,
        Some(_) if kind == Kind::Document => return Err(AppError::new("bad_request", "import documents instead")),
        Some(col) => {
            let parent = parent.ok_or_else(|| AppError::new("bad_request", "missing parent"))?;
            let t = kind.table();
            c.execute(
                &format!("INSERT INTO {t}(name, {col}, position) VALUES (?1, ?2, (SELECT coalesce(max(position),-1)+1 FROM {t} WHERE {col}=?2))"),
                params![name, parent],
            )?
        }
    };
    Ok(c.last_insert_rowid())
}

#[tauri::command]
pub fn create_item(store: State<Store>, kind: Kind, parent_id: Option<i64>, name: String) -> Result<i64> {
    create(&store.conn(), kind, parent_id, &name)
}

#[tauri::command]
pub fn rename_item(store: State<Store>, kind: Kind, id: i64, name: String) -> Result<()> {
    store.conn().execute(
        &format!("UPDATE {} SET {}=?1 WHERE id=?2", kind.table(), kind.name_column()),
        params![clean_name(&name)?, id],
    )?;
    Ok(())
}

pub fn move_to(c: &mut Connection, kind: Kind, id: i64, parent: Option<i64>, index: usize) -> Result<()> {
    let t = kind.table();
    let tx = c.transaction()?;
    let siblings: Vec<i64> = match (kind.parent(), parent) {
        (Some(col), Some(p)) => {
            tx.execute(&format!("UPDATE {t} SET {col}=?1 WHERE id=?2"), [p, id])?;
            let mut q = tx.prepare(&format!("SELECT id FROM {t} WHERE {col}=?1 AND id<>?2 ORDER BY position, id"))?;
            let rows = q.query_map([p, id], |r| r.get(0))?.collect::<std::result::Result<_, _>>()?;
            rows
        }
        (None, _) => {
            let mut q = tx.prepare(&format!("SELECT id FROM {t} WHERE id<>?1 ORDER BY position, id"))?;
            let rows = q.query_map([id], |r| r.get(0))?.collect::<std::result::Result<_, _>>()?;
            rows
        }
        _ => return Err(AppError::new("bad_request", "missing parent")),
    };
    let mut order = siblings;
    order.insert(index.min(order.len()), id);
    for (pos, item) in order.iter().enumerate() {
        tx.execute(&format!("UPDATE {t} SET position=?1 WHERE id=?2"), params![pos as i64, item])?;
    }
    tx.commit()?;
    Ok(())
}

#[tauri::command]
pub fn move_item(store: State<Store>, kind: Kind, id: i64, parent_id: Option<i64>, index: usize) -> Result<()> {
    move_to(&mut store.conn(), kind, id, parent_id, index)
}

pub fn delete(store: &Store, kind: Kind, id: i64) -> Result<()> {
    let filter = match kind {
        Kind::Document => "d.id=?1",
        Kind::Chapter => "h.id=?1",
        Kind::Course => "o.id=?1",
        Kind::Semester => "o.semester_id=?1",
    };
    let folders: Vec<String> = {
        let c = store.conn();
        let folders = c
            .prepare(&format!(
                "SELECT d.folder FROM documents d JOIN chapters h ON h.id=d.chapter_id JOIN courses o ON o.id=h.course_id WHERE {filter}"
            ))?
            .query_map([id], |r| r.get(0))?
            .collect::<std::result::Result<_, _>>()?;
        c.execute(&format!("DELETE FROM {} WHERE id=?1", kind.table()), [id])?;
        folders
    };
    for f in folders {
        let _ = std::fs::remove_dir_all(store.root.join("documents").join(f));
    }
    Ok(())
}

#[tauri::command]
pub fn delete_item(store: State<Store>, kind: Kind, id: i64) -> Result<()> {
    delete(&store, kind, id)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CourseSettings {
    name: String,
    color: String,
    exam_format: Option<String>,
    exam_date: Option<String>,
    language: Option<String>,
    depth: Option<String>,
}

#[tauri::command]
pub fn update_course(store: State<Store>, id: i64, course: CourseSettings) -> Result<()> {
    store.conn().execute(
        "UPDATE courses SET name=?1, color=?2, exam_format=?3, exam_date=?4, language=?5, depth=?6 WHERE id=?7",
        params![clean_name(&course.name)?, course.color, course.exam_format, course.exam_date, course.language, course.depth, id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn set_chapter_complete(store: State<Store>, id: i64, complete: bool) -> Result<()> {
    store.conn().execute(
        "UPDATE chapters SET completed_at = CASE WHEN ?1 THEN coalesce(completed_at, unixepoch()) END WHERE id=?2",
        params![complete, id],
    )?;
    Ok(())
}

// ---------------------------------------------------------------- reading position

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SlideExtras {
    bookmarks: Vec<i64>,
    seen: Vec<i64>,
    notes: Vec<Note>,
    annotations: Vec<Annotation>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Note {
    id: i64,
    slide: i64,
    body: String,
    updated_at: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Annotation {
    id: i64,
    slide: i64,
    author: String,
    data: serde_json::Value,
}

#[tauri::command]
pub fn open_document(store: State<Store>, id: i64) -> Result<(Document, SlideExtras)> {
    let c = store.conn();
    c.execute("UPDATE documents SET last_opened_at=unixepoch() WHERE id=?1", [id])?;
    let ints = |sql: &str| -> Result<Vec<i64>> {
        Ok(c.prepare(sql)?.query_map([id], |r| r.get(0))?.collect::<std::result::Result<_, _>>()?)
    };
    let extras = SlideExtras {
        bookmarks: ints("SELECT slide FROM bookmarks WHERE document_id=?1 ORDER BY slide")?,
        seen: ints("SELECT slide FROM slide_views WHERE document_id=?1")?,
        notes: c
            .prepare("SELECT id, slide, body, updated_at FROM notes WHERE document_id=?1 ORDER BY slide, id")?
            .query_map([id], |r| Ok(Note { id: r.get(0)?, slide: r.get(1)?, body: r.get(2)?, updated_at: r.get(3)? }))?
            .collect::<std::result::Result<_, _>>()?,
        annotations: c
            .prepare("SELECT id, slide, author, data FROM annotations WHERE document_id=?1 ORDER BY id")?
            .query_map([id], |r| {
                Ok(Annotation {
                    id: r.get(0)?,
                    slide: r.get(1)?,
                    author: r.get(2)?,
                    data: serde_json::from_str(&r.get::<_, String>(3)?).unwrap_or_default(),
                })
            })?
            .collect::<std::result::Result<_, _>>()?,
    };
    Ok((get_document_row(&c, id)?, extras))
}

#[tauri::command]
pub fn save_position(store: State<Store>, id: i64, slide: i64, zoom: f64, fit: String) -> Result<()> {
    store.conn().execute(
        "UPDATE documents SET last_slide=max(1,min(?1,page_count)), zoom=?2, fit=?3, last_opened_at=unixepoch() WHERE id=?4",
        params![slide, zoom, fit, id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn mark_seen(store: State<Store>, id: i64, slide: i64) -> Result<()> {
    store.conn().execute(
        "INSERT OR IGNORE INTO slide_views(document_id, slide) SELECT id, ?2 FROM documents WHERE id=?1 AND ?2 BETWEEN 1 AND page_count",
        [id, slide],
    )?;
    Ok(())
}

#[tauri::command]
pub fn set_bookmark(store: State<Store>, id: i64, slide: i64, on: bool) -> Result<()> {
    let c = store.conn();
    if on {
        c.execute("INSERT OR IGNORE INTO bookmarks(document_id, slide) VALUES (?1,?2)", [id, slide])?;
    } else {
        c.execute("DELETE FROM bookmarks WHERE document_id=?1 AND slide=?2", [id, slide])?;
    }
    Ok(())
}

/// Creates, updates, or (with an empty body) deletes a note. Returns its id, or 0 once deleted.
#[tauri::command]
pub fn save_note(store: State<Store>, id: Option<i64>, document_id: i64, slide: i64, body: String) -> Result<i64> {
    let c = store.conn();
    match (id, body.trim().is_empty()) {
        (Some(id), true) => {
            c.execute("DELETE FROM notes WHERE id=?1", [id])?;
            Ok(0)
        }
        (None, true) => Ok(0),
        (Some(id), false) => {
            c.execute("UPDATE notes SET body=?1, updated_at=unixepoch() WHERE id=?2", params![body, id])?;
            Ok(id)
        }
        (None, false) => {
            c.execute("INSERT INTO notes(document_id, slide, body) VALUES (?1,?2,?3)", params![document_id, slide, body])?;
            Ok(c.last_insert_rowid())
        }
    }
}

#[tauri::command]
pub fn add_annotation(store: State<Store>, document_id: i64, slide: i64, author: String, data: serde_json::Value) -> Result<i64> {
    let c = store.conn();
    c.execute(
        "INSERT INTO annotations(document_id, slide, author, data) VALUES (?1,?2,?3,?4)",
        params![document_id, slide, author, data.to_string()],
    )?;
    Ok(c.last_insert_rowid())
}

#[tauri::command]
pub fn delete_annotation(store: State<Store>, id: i64) -> Result<()> {
    store.conn().execute("DELETE FROM annotations WHERE id=?1", [id])?;
    Ok(())
}

// ---------------------------------------------------------------- cached slide text and search

#[tauri::command]
pub fn get_slide_text(store: State<Store>, id: i64) -> Result<Vec<(i64, serde_json::Value)>> {
    let c = store.conn();
    let rows = c
        .prepare("SELECT slide, lines FROM slide_text WHERE document_id=?1 ORDER BY slide")?
        .query_map([id], |r| Ok((r.get(0)?, serde_json::from_str(&r.get::<_, String>(1)?).unwrap_or_default())))?
        .collect::<std::result::Result<_, _>>()?;
    Ok(rows)
}

#[tauri::command]
pub fn save_slide_text(store: State<Store>, id: i64, pages: Vec<(i64, serde_json::Value)>) -> Result<()> {
    let mut c = store.conn();
    let tx = c.transaction()?;
    for (slide, lines) in pages {
        tx.execute("INSERT OR REPLACE INTO slide_text(document_id, slide, lines) VALUES (?1,?2,?3)", params![id, slide, lines.to_string()])?;
    }
    tx.commit()?;
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hit {
    document_id: i64,
    title: String,
    course: String,
    slide: i64,
    kind: String,
    text: String,
}

pub fn search(c: &Connection, query: &str) -> Result<Vec<Hit>> {
    let query = query.trim();
    if query.chars().count() < 2 {
        return Ok(vec![]);
    }
    let like = format!("%{}%", query.replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_"));
    let sql = "SELECT d.id, d.title, o.name, x.slide, x.kind, x.body FROM (
         SELECT document_id, slide, 'note' kind, body FROM notes WHERE body LIKE ?1 ESCAPE '\\'
         UNION ALL
         SELECT t.document_id, t.slide, 'slide', json_extract(j.value,'$.text') FROM slide_text t, json_each(t.lines) j
           WHERE t.lines LIKE ?1 ESCAPE '\\' AND json_extract(j.value,'$.text') LIKE ?1 ESCAPE '\\'
       ) x JOIN documents d ON d.id=x.document_id JOIN chapters h ON h.id=d.chapter_id JOIN courses o ON o.id=h.course_id
       GROUP BY d.id, x.slide, x.kind ORDER BY x.kind, d.last_opened_at DESC, x.slide LIMIT 40";
    let hits = c
        .prepare(sql)?
        .query_map([like], |r| {
            Ok(Hit { document_id: r.get(0)?, title: r.get(1)?, course: r.get(2)?, slide: r.get(3)?, kind: r.get(4)?, text: r.get(5)? })
        })?
        .collect::<std::result::Result<_, _>>()?;
    Ok(hits)
}

#[tauri::command]
pub fn search_library(store: State<Store>, query: String) -> Result<Vec<Hit>> {
    search(&store.conn(), &query)
}

// ---------------------------------------------------------------- sessions, chat, quizzes, settings

#[tauri::command]
pub fn start_session(store: State<Store>, document_id: i64, slide: i64) -> Result<i64> {
    let c = store.conn();
    c.execute("INSERT INTO sessions(document_id, start_slide, end_slide) VALUES (?1,?2,?2)", [document_id, slide])?;
    Ok(c.last_insert_rowid())
}

#[tauri::command]
pub fn touch_session(store: State<Store>, id: i64, seconds: i64, slide: i64) -> Result<()> {
    store.conn().execute(
        "UPDATE sessions SET seconds=max(seconds,?1), end_slide=?2, last_seen_at=unixepoch() WHERE id=?3",
        [seconds, slide, id],
    )?;
    Ok(())
}

#[derive(Serialize, Deserialize)]
pub struct ChatMessage {
    role: String,
    content: String,
    slide: i64,
}

#[tauri::command]
pub fn get_chat(store: State<Store>, document_id: i64) -> Result<Vec<ChatMessage>> {
    let c = store.conn();
    let rows = c
        .prepare("SELECT role, content, slide FROM chat_messages WHERE document_id=?1 ORDER BY id")?
        .query_map([document_id], |r| Ok(ChatMessage { role: r.get(0)?, content: r.get(1)?, slide: r.get(2)? }))?
        .collect::<std::result::Result<_, _>>()?;
    Ok(rows)
}

#[tauri::command]
pub fn add_chat(store: State<Store>, document_id: i64, message: ChatMessage) -> Result<()> {
    store.conn().execute(
        "INSERT INTO chat_messages(document_id, role, content, slide) VALUES (?1,?2,?3,?4)",
        params![document_id, message.role, message.content, message.slide],
    )?;
    Ok(())
}

/// Clears one document's conversation, or every conversation when no id is given.
#[tauri::command]
pub fn clear_chat(store: State<Store>, document_id: Option<i64>) -> Result<()> {
    store.conn().execute("DELETE FROM chat_messages WHERE ?1 IS NULL OR document_id=?1", [document_id])?;
    Ok(())
}

#[tauri::command]
pub fn save_quiz_result(store: State<Store>, document_id: i64, scope: String, correct: i64, total: i64) -> Result<()> {
    store.conn().execute(
        "INSERT INTO quiz_results(document_id, scope, correct, total) VALUES (?1,?2,?3,?4)",
        params![document_id, scope, correct, total],
    )?;
    Ok(())
}

#[tauri::command]
pub fn get_settings(store: State<Store>) -> Result<serde_json::Value> {
    let c = store.conn();
    let text: Option<String> =
        c.query_row("SELECT value FROM settings WHERE key='app'", [], |r| r.get(0)).optional()?;
    Ok(text.and_then(|t| serde_json::from_str(&t).ok()).unwrap_or(serde_json::json!({})))
}

#[tauri::command]
pub fn save_settings(store: State<Store>, settings: serde_json::Value) -> Result<()> {
    store.conn().execute("INSERT OR REPLACE INTO settings(key, value) VALUES ('app', ?1)", [settings.to_string()])?;
    Ok(())
}

// ---------------------------------------------------------------- privacy tools

#[tauri::command]
pub fn data_location(store: State<Store>) -> String {
    store.root.display().to_string()
}

pub fn export(c: &Connection, path: &std::path::Path) -> Result<()> {
    let mut out = serde_json::Map::new();
    // File contents, API keys and cached text are deliberately left out.
    for t in ["semesters", "courses", "chapters", "documents", "bookmarks", "notes", "annotations", "slide_views", "sessions", "chat_messages", "quiz_results", "settings"] {
        let mut q = c.prepare(&format!("SELECT * FROM {t}"))?;
        let names: Vec<String> = q.column_names().iter().map(|s| s.to_string()).collect();
        let rows: Vec<serde_json::Value> = q
            .query_map([], |r| {
                let mut o = serde_json::Map::new();
                for (i, n) in names.iter().enumerate() {
                    use rusqlite::types::ValueRef::*;
                    let v = match r.get_ref(i)? {
                        Null | Blob(_) => serde_json::Value::Null,
                        Integer(n) => n.into(),
                        Real(n) => n.into(),
                        Text(t) => String::from_utf8_lossy(t).into(),
                    };
                    o.insert(n.clone(), v);
                }
                Ok(o.into())
            })?
            .collect::<std::result::Result<_, _>>()?;
        out.insert(t.into(), rows.into());
    }
    std::fs::write(path, serde_json::to_vec_pretty(&out)?)?;
    Ok(())
}

#[tauri::command]
pub fn export_data(store: State<Store>, path: String) -> Result<()> {
    let path = std::path::PathBuf::from(path);
    if path.extension().and_then(|e| e.to_str()) != Some("json") {
        return Err(AppError::new("bad_request", "expected a .json path"));
    }
    export(&store.conn(), &path)
}

#[tauri::command]
pub fn delete_all_materials(store: State<Store>) -> Result<()> {
    store.conn().execute("DELETE FROM semesters", [])?;
    let dir = store.root.join("documents");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup() -> (tempfile::TempDir, Store) {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::in_memory(dir.path());
        (dir, store)
    }

    fn add_doc(c: &Connection, chapter: i64, name: &str) -> i64 {
        c.execute("INSERT INTO documents(chapter_id,title,original_name,kind,sha256,folder,page_count) VALUES (?1,?2,?2,'pdf',?2,?2,10)", params![chapter, name]).unwrap();
        c.last_insert_rowid()
    }

    #[test]
    fn builds_the_tree_and_reorders() {
        let (_d, s) = setup();
        let mut c = s.conn();
        let sem = create(&c, Kind::Semester, None, "Fall").unwrap();
        let co = create(&c, Kind::Course, Some(sem), "Crypto").unwrap();
        let a = create(&c, Kind::Chapter, Some(co), "One").unwrap();
        let b = create(&c, Kind::Chapter, Some(co), "Two").unwrap();
        let d1 = add_doc(&c, a, "x");
        let d2 = add_doc(&c, b, "y");
        move_to(&mut c, Kind::Chapter, b, Some(co), 0).unwrap();
        move_to(&mut c, Kind::Document, d1, Some(b), 0).unwrap();
        let tree = load_tree(&c).unwrap();
        let ch = &tree[0].courses[0].chapters;
        assert_eq!(ch.iter().map(|x| x.id).collect::<Vec<_>>(), [b, a]);
        assert_eq!(ch[0].documents.iter().map(|x| x.id).collect::<Vec<_>>(), [d1, d2]);
    }

    #[test]
    fn rejects_blank_names() {
        let (_d, s) = setup();
        assert_eq!(create(&s.conn(), Kind::Semester, None, "  \n").unwrap_err().code, "name_empty");
    }

    #[test]
    fn deleting_a_course_removes_its_files_and_notes() {
        let (_d, s) = setup();
        let (co, folder) = {
            let c = s.conn();
            let sem = create(&c, Kind::Semester, None, "Fall").unwrap();
            let co = create(&c, Kind::Course, Some(sem), "Crypto").unwrap();
            let ch = create(&c, Kind::Chapter, Some(co), "One").unwrap();
            let d = add_doc(&c, ch, "gone");
            c.execute("INSERT INTO notes(document_id,slide,body) VALUES (?1,1,'hi')", [d]).unwrap();
            (co, s.root.join("documents/gone"))
        };
        std::fs::create_dir_all(&folder).unwrap();
        delete(&s, Kind::Course, co).unwrap();
        assert!(!folder.exists());
        let n: i64 = s.conn().query_row("SELECT count(*) FROM notes", [], |r| r.get(0)).unwrap();
        assert_eq!(n, 0);
    }

    #[test]
    fn search_treats_wildcards_as_text_and_export_has_no_blobs() {
        let (d, s) = setup();
        let c = s.conn();
        let sem = create(&c, Kind::Semester, None, "Fall").unwrap();
        let co = create(&c, Kind::Course, Some(sem), "Crypto").unwrap();
        let ch = create(&c, Kind::Chapter, Some(co), "One").unwrap();
        let doc = add_doc(&c, ch, "x");
        c.execute("INSERT INTO notes(document_id,slide,body) VALUES (?1,2,'about 50% done')", [doc]).unwrap();
        c.execute("INSERT INTO slide_text VALUES (?1,3,?2)", params![doc, r#"[{"text":"Public key"},{"text":"Other"}]"#]).unwrap();
        assert_eq!(search(&c, "50%").unwrap().len(), 1);
        assert_eq!(search(&c, "%%").unwrap().len(), 0);
        let hit = search(&c, "public").unwrap();
        assert_eq!((hit[0].slide, hit[0].text.as_str()), (3, "Public key"));
        let out = d.path().join("e.json");
        export(&c, &out).unwrap();
        assert!(std::fs::read_to_string(out).unwrap().contains("about 50% done"));
    }
}
