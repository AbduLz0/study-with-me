CREATE TABLE semesters (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE courses (
  id INTEGER PRIMARY KEY,
  semester_id INTEGER NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
  name TEXT NOT NULL, color TEXT NOT NULL DEFAULT 'blue', position INTEGER NOT NULL DEFAULT 0,
  exam_format TEXT, exam_date TEXT, language TEXT, depth TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE chapters (
  id INTEGER PRIMARY KEY,
  course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  name TEXT NOT NULL, position INTEGER NOT NULL DEFAULT 0, completed_at INTEGER,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE documents (
  id INTEGER PRIMARY KEY,
  chapter_id INTEGER NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
  title TEXT NOT NULL, original_name TEXT NOT NULL, kind TEXT NOT NULL,
  sha256 TEXT NOT NULL, folder TEXT NOT NULL UNIQUE,
  page_count INTEGER NOT NULL DEFAULT 0,
  compat TEXT NOT NULL DEFAULT '[]',
  last_slide INTEGER NOT NULL DEFAULT 1, zoom REAL NOT NULL DEFAULT 1, fit TEXT NOT NULL DEFAULT 'slide',
  last_opened_at INTEGER, position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX documents_sha ON documents(sha256);
CREATE TABLE slide_views (
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  slide INTEGER NOT NULL, PRIMARY KEY (document_id, slide)
) WITHOUT ROWID;
CREATE TABLE slide_text (
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  slide INTEGER NOT NULL, lines TEXT NOT NULL, PRIMARY KEY (document_id, slide)
) WITHOUT ROWID;
CREATE TABLE bookmarks (
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  slide INTEGER NOT NULL, created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (document_id, slide)
) WITHOUT ROWID;
CREATE TABLE notes (
  id INTEGER PRIMARY KEY,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  slide INTEGER NOT NULL, body TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()), updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE annotations (
  id INTEGER PRIMARY KEY,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  slide INTEGER NOT NULL, author TEXT NOT NULL CHECK (author IN ('student','companion')),
  data TEXT NOT NULL, created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX annotations_doc ON annotations(document_id, slide);
CREATE TABLE sessions (
  id INTEGER PRIMARY KEY,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  started_at INTEGER NOT NULL DEFAULT (unixepoch()), last_seen_at INTEGER NOT NULL DEFAULT (unixepoch()),
  seconds INTEGER NOT NULL DEFAULT 0, start_slide INTEGER NOT NULL, end_slide INTEGER NOT NULL
);
CREATE TABLE chat_messages (
  id INTEGER PRIMARY KEY,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  role TEXT NOT NULL, content TEXT NOT NULL, slide INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE quiz_results (
  id INTEGER PRIMARY KEY,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  scope TEXT NOT NULL, correct INTEGER NOT NULL, total INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
