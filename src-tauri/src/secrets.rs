//! API keys live in the operating system's credential store (Keychain, Windows
//! Credential Manager, or the Linux Secret Service). If none is available the key
//! is kept in memory for this run only and never written to disk.
use crate::error::{AppError, Result};
use serde::Serialize;
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::State;

const SERVICE: &str = "study-with-me";
const NAMES: &[&str] = &["anthropic", "openai", "gemini", "groq", "deepseek", "openrouter", "custom", "elevenlabs"];

#[derive(Default)]
pub struct Secrets {
    session: Mutex<HashMap<String, String>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct KeyStatus {
    present: bool,
    /// False when the key will be forgotten once the app closes.
    persisted: bool,
    /// Last four characters, so a student can recognise which key is saved.
    hint: String,
}

fn check(name: &str) -> Result<()> {
    if NAMES.contains(&name) { Ok(()) } else { Err(AppError::new("bad_request", "unknown key name")) }
}

fn entry(name: &str) -> Option<keyring::Entry> {
    keyring::Entry::new(SERVICE, name).ok()
}

impl Secrets {
    fn session(&self) -> std::sync::MutexGuard<'_, HashMap<String, String>> {
        self.session.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn get(&self, name: &str) -> Option<String> {
        if let Some(k) = self.session().get(name) {
            return Some(k.clone());
        }
        entry(name)?.get_password().ok()
    }

    pub fn set(&self, name: &str, value: &str) -> bool {
        // Read back what was written: some systems accept a write with no working store behind it.
        let saved = entry(name)
            .map(|e| e.set_password(value).is_ok() && e.get_password().is_ok_and(|v| v == value))
            .unwrap_or(false);
        if saved {
            self.session().remove(name);
        } else {
            self.session().insert(name.into(), value.into());
        }
        saved
    }

    pub fn delete(&self, name: &str) {
        self.session().remove(name);
        if let Some(e) = entry(name) {
            let _ = e.delete_credential();
        }
    }

    fn status(&self, name: &str) -> KeyStatus {
        let in_session = self.session().contains_key(name);
        let key = self.get(name);
        let hint = key.as_deref().map(|k| {
            let n = k.chars().count();
            if n > 12 { k.chars().skip(n - 4).collect() } else { String::new() }
        });
        KeyStatus { present: key.is_some(), persisted: key.is_some() && !in_session, hint: hint.unwrap_or_default() }
    }
}

// The credential store can block on an unlock prompt, so these run off the UI thread.
#[tauri::command(async)]
pub fn set_key(secrets: State<'_, Secrets>, name: String, value: String) -> Result<KeyStatus> {
    check(&name)?;
    let value = value.trim();
    if value.is_empty() || value.chars().any(|c| c.is_whitespace() || c.is_control() || !c.is_ascii()) {
        return Err(AppError::new("key_malformed", ""));
    }
    secrets.set(&name, value);
    Ok(secrets.status(&name))
}

#[tauri::command(async)]
pub fn key_status(secrets: State<'_, Secrets>, name: String) -> Result<KeyStatus> {
    check(&name)?;
    Ok(secrets.status(&name))
}

#[tauri::command(async)]
pub fn delete_key(secrets: State<'_, Secrets>, name: String) -> Result<()> {
    check(&name)?;
    secrets.delete(&name);
    Ok(())
}
