use crate::error::Result;
use rusqlite::Connection;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

const MIGRATIONS: &[&str] = &[include_str!("../migrations/001_initial.sql")];

/// Shared application state: one SQLite connection and the data folder.
pub struct Store {
    conn: Mutex<Connection>,
    pub root: PathBuf,
}

impl Store {
    pub fn open(root: &Path) -> Result<Self> {
        std::fs::create_dir_all(root.join("documents"))?;
        std::fs::create_dir_all(root.join("voice-cache"))?;
        let conn = Connection::open(root.join("library.db"))?;
        Self::prepare(conn, root)
    }

    #[cfg(test)]
    pub fn in_memory(root: &Path) -> Self {
        std::fs::create_dir_all(root.join("documents")).unwrap();
        Self::prepare(Connection::open_in_memory().unwrap(), root).unwrap()
    }

    fn prepare(mut conn: Connection, root: &Path) -> Result<Self> {
        // WAL keeps every committed change even if the app is killed mid-session.
        conn.execute_batch(
            "PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;",
        )?;
        let version: usize = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        for (i, sql) in MIGRATIONS.iter().enumerate().skip(version) {
            let tx = conn.transaction()?;
            tx.execute_batch(sql)?;
            tx.pragma_update(None, "user_version", i + 1)?;
            tx.commit()?;
        }
        Ok(Self { conn: Mutex::new(conn), root: root.to_path_buf() })
    }

    pub fn conn(&self) -> MutexGuard<'_, Connection> {
        self.conn.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// Folder of one document. Built from the database id only, never from the page.
    pub fn document_dir(&self, id: i64) -> Result<PathBuf> {
        let folder: String =
            self.conn().query_row("SELECT folder FROM documents WHERE id=?1", [id], |r| r.get(0))?;
        Ok(self.root.join("documents").join(folder))
    }
}
