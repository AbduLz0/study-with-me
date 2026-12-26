use serde::Serialize;

/// Every command fails with a stable `code`. The interface turns codes into
/// friendly sentences (see src/lib/errors.ts); `detail` is for diagnosis only.
#[derive(Debug, Clone, Serialize)]
pub struct AppError {
    pub code: String,
    pub detail: String,
}

pub type Result<T> = std::result::Result<T, AppError>;

impl AppError {
    pub fn new(code: &str, detail: impl ToString) -> Self {
        Self { code: code.into(), detail: detail.to_string() }
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}: {}", self.code, self.detail)
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        match e {
            rusqlite::Error::QueryReturnedNoRows => Self::new("not_found", "row"),
            e => Self::new("storage", e),
        }
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        let code = match e.kind() {
            std::io::ErrorKind::NotFound => "file_missing",
            std::io::ErrorKind::PermissionDenied => "file_denied",
            std::io::ErrorKind::StorageFull => "disk_full",
            _ => "storage",
        };
        Self::new(code, e)
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        Self::new("storage", e)
    }
}
