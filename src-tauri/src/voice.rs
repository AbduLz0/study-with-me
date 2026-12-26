//! Turns one narration step into audio. The page plays the result, so speed,
//! volume, pause and replay work the same for every voice provider.
use crate::ai::{classify, http, network_error};
use crate::db::Store;
use crate::error::{AppError, Result};
use crate::secrets::Secrets;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::path::Path;
use std::process::Stdio;
use tauri::ipc::Response;
use tauri::State;
use tokio::io::AsyncWriteExt;

const CACHE_LIMIT: u64 = 150 * 1024 * 1024;

#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum VoiceProvider {
    System,
    Gemini,
    ElevenLabs,
}

#[derive(Serialize)]
pub struct Voice {
    id: String,
    name: String,
    lang: String,
}

fn voice(id: &str, name: &str, lang: &str) -> Voice {
    Voice { id: id.into(), name: name.into(), lang: lang.into() }
}

fn command(program: &str) -> tokio::process::Command {
    let mut c = tokio::process::Command::new(program);
    c.kill_on_drop(true).stderr(Stdio::null());
    #[cfg(windows)]
    c.creation_flags(0x0800_0000);
    c
}

#[cfg(target_os = "linux")]
mod system {
    use super::*;

    async fn program() -> Result<&'static str> {
        for p in ["espeak-ng", "espeak"] {
            if command(p).arg("--version").stdout(Stdio::null()).status().await.is_ok() {
                return Ok(p);
            }
        }
        Err(AppError::new("voice_missing", "espeak-ng"))
    }

    pub async fn voices() -> Result<Vec<Voice>> {
        let out = command(program().await?).arg("--voices").output().await?;
        let text = String::from_utf8_lossy(&out.stdout).to_string();
        Ok(text
            .lines()
            .skip(1)
            .filter_map(|l| {
                let f: Vec<&str> = l.split_whitespace().collect();
                (f.len() >= 4).then(|| voice(f[1], &f[3].replace('_', " "), f[1]))
            })
            .collect())
    }

    pub async fn speak(text: &str, voice: &str, out: &Path) -> Result<()> {
        let mut c = command(program().await?);
        c.args(["-v", voice, "-s", "155", "-w"]).arg(out).arg("--stdin").stdin(Stdio::piped());
        super::feed(c, text).await
    }
    pub const DEFAULT: &str = "en-us";
}

#[cfg(target_os = "macos")]
mod system {
    use super::*;

    pub async fn voices() -> Result<Vec<Voice>> {
        let out = command("say").args(["-v", "?"]).output().await?;
        Ok(String::from_utf8_lossy(&out.stdout)
            .lines()
            .filter_map(|l| {
                let (left, _) = l.split_once('#')?;
                let (name, lang) = left.trim().rsplit_once(' ')?;
                Some(voice(name.trim(), name.trim(), &lang.replace('_', "-")))
            })
            .collect())
    }

    pub async fn speak(text: &str, voice: &str, out: &Path) -> Result<()> {
        let mut c = command("say");
        if !voice.is_empty() { c.args(["-v", voice]); }
        c.args(["--file-format=WAVE", "--data-format=LEI16@22050", "-f", "-", "-o"]).arg(out).stdin(Stdio::piped());
        super::feed(c, text).await
    }
    pub const DEFAULT: &str = "";
}

#[cfg(windows)]
mod system {
    use super::*;

    // Text arrives on stdin and names through the environment, so neither is parsed as script.
    const LIST: &str = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).GetInstalledVoices() | ForEach-Object { $_.VoiceInfo.Name + '|' + $_.VoiceInfo.Culture.Name }";
    const SPEAK: &str = "[Console]::InputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Speech; $s=New-Object System.Speech.Synthesis.SpeechSynthesizer; if($env:SWM_VOICE){$s.SelectVoice($env:SWM_VOICE)}; $s.SetOutputToWaveFile($env:SWM_OUT); $s.Speak([Console]::In.ReadToEnd()); $s.Dispose()";

    pub async fn voices() -> Result<Vec<Voice>> {
        let out = command("powershell").args(["-NoProfile", "-NonInteractive", "-Command", LIST]).output().await?;
        Ok(String::from_utf8_lossy(&out.stdout).lines().filter_map(|l| l.trim().split_once('|').map(|(n, c)| voice(n, n, c))).collect())
    }

    pub async fn speak(text: &str, voice: &str, out: &Path) -> Result<()> {
        let mut c = command("powershell");
        c.args(["-NoProfile", "-NonInteractive", "-Command", SPEAK]).env("SWM_VOICE", voice).env("SWM_OUT", out).stdin(Stdio::piped());
        super::feed(c, text).await
    }
    pub const DEFAULT: &str = "";
}

async fn feed(mut c: tokio::process::Command, text: &str) -> Result<()> {
    let fail = |e: std::io::Error| AppError::new("voice_failed", e);
    let mut child = c.stdout(Stdio::null()).spawn().map_err(|e| AppError::new("voice_missing", e))?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(text.as_bytes()).await.map_err(fail)?;
    }
    let status = tokio::time::timeout(std::time::Duration::from_secs(60), child.wait())
        .await
        .map_err(|_| AppError::new("voice_failed", "timeout"))?
        .map_err(fail)?;
    if status.success() { Ok(()) } else { Err(AppError::new("voice_failed", status)) }
}

/// Adds a WAV header when a provider returns bare 24 kHz mono samples.
fn ensure_wav(bytes: Vec<u8>) -> Vec<u8> {
    if bytes.starts_with(b"RIFF") {
        return bytes;
    }
    let (rate, len) = (24_000u32, bytes.len() as u32);
    let mut out = Vec::with_capacity(bytes.len() + 44);
    out.extend(b"RIFF");
    out.extend((36 + len).to_le_bytes());
    out.extend(b"WAVEfmt ");
    out.extend(16u32.to_le_bytes());
    out.extend(1u16.to_le_bytes());
    out.extend(1u16.to_le_bytes());
    out.extend(rate.to_le_bytes());
    out.extend((rate * 2).to_le_bytes());
    out.extend(2u16.to_le_bytes());
    out.extend(16u16.to_le_bytes());
    out.extend(b"data");
    out.extend(len.to_le_bytes());
    out.extend(bytes);
    out
}

async fn gemini(base: &str, key: &str, text: &str, voice: &str) -> Result<Vec<u8>> {
    let voice = if voice.is_empty() { "Sulafat" } else { voice };
    let body = json!({
        "contents":[{"role":"user","parts":[{"text":text,"speech_metadata":{"style":"warm, patient, unhurried"}}]}],
        "generationConfig":{"responseModalities":["AUDIO"],"speechConfig":{"voiceConfig":{"voice":voice}}}
    });
    let res = http()?.post(format!("{base}/v1beta/models/gemini-3.8-flash-tts:generateContent")).header("x-goog-api-key", key).json(&body).send().await.map_err(network_error)?;
    let status = res.status();
    let text = res.text().await.map_err(network_error)?;
    if !status.is_success() {
        return Err(classify(status.as_u16(), &text));
    }
    let v: Value = serde_json::from_str(&text).map_err(|e| AppError::new("voice_failed", e))?;
    let data = v["candidates"][0]["content"]["parts"].as_array().into_iter().flatten().find_map(|p| p["inlineData"]["data"].as_str());
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(data.ok_or_else(|| AppError::new("voice_failed", "no audio"))?)
        .map_err(|e| AppError::new("voice_failed", e))?;
    Ok(ensure_wav(bytes))
}

async fn elevenlabs(base: &str, key: &str, text: &str, voice: &str) -> Result<Vec<u8>> {
    if voice.is_empty() || !voice.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err(AppError::new("voice_choose", ""));
    }
    let res = http()?
        .post(format!("{base}/v1/text-to-speech/{voice}"))
        .header("xi-api-key", key)
        .json(&json!({"text":text,"model_id":"eleven_multilingual_v2"}))
        .send()
        .await
        .map_err(network_error)?;
    let status = res.status();
    if !status.is_success() {
        return Err(classify(status.as_u16(), &res.text().await.unwrap_or_default()));
    }
    Ok(res.bytes().await.map_err(network_error)?.to_vec())
}

const GEMINI: &str = "https://generativelanguage.googleapis.com";
const ELEVEN: &str = "https://api.elevenlabs.io";

fn key_for(secrets: &Secrets, p: VoiceProvider) -> Result<String> {
    let name = if p == VoiceProvider::Gemini { "gemini" } else { "elevenlabs" };
    secrets.get(name).ok_or_else(|| AppError::new("voice_key_missing", name))
}

#[tauri::command]
pub async fn voice_list(secrets: State<'_, Secrets>, provider: VoiceProvider) -> Result<Vec<Voice>> {
    match provider {
        VoiceProvider::System => system::voices().await,
        VoiceProvider::Gemini => Ok([
            ("Sulafat", "Warm"), ("Achird", "Friendly"), ("Vindemiatrix", "Gentle"), ("Kore", "Firm"), ("Puck", "Upbeat"),
            ("Charon", "Informative"), ("Aoede", "Breezy"), ("Leda", "Youthful"), ("Iapetus", "Clear"), ("Achernar", "Soft"),
        ]
        .iter()
        .map(|(n, d)| voice(n, &format!("{n} ({d})"), "any"))
        .collect()),
        VoiceProvider::ElevenLabs => {
            let key = key_for(&secrets, provider)?;
            let res = http()?.get(format!("{ELEVEN}/v1/voices")).header("xi-api-key", key).send().await.map_err(network_error)?;
            let status = res.status();
            let body = res.text().await.map_err(network_error)?;
            if !status.is_success() {
                return Err(classify(status.as_u16(), &body));
            }
            let v: Value = serde_json::from_str(&body).map_err(|e| AppError::new("voice_failed", e))?;
            Ok(v["voices"].as_array().into_iter().flatten().filter_map(|x| Some(voice(x["voice_id"].as_str()?, x["name"].as_str()?, "any"))).collect())
        }
    }
}

fn prune(dir: &Path) {
    let mut files: Vec<_> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| e.metadata().ok().map(|m| (m.modified().ok(), m.len(), e.path())))
        .collect();
    let mut total: u64 = files.iter().map(|f| f.1).sum();
    files.sort();
    for (_, len, path) in files {
        if total <= CACHE_LIMIT { break; }
        if std::fs::remove_file(path).is_ok() { total -= len; }
    }
}

#[tauri::command]
pub async fn voice_speak(store: State<'_, Store>, secrets: State<'_, Secrets>, provider: VoiceProvider, voice: String, text: String) -> Result<Response> {
    let text = text.trim();
    if text.is_empty() || text.len() > 5000 {
        return Err(AppError::new("bad_request", "text length"));
    }
    if voice.starts_with('-') || voice.len() > 120 {
        return Err(AppError::new("bad_request", "voice"));
    }
    let dir = store.root.join("voice-cache");
    std::fs::create_dir_all(&dir)?;
    let name = format!("{:x}", Sha256::digest(format!("{provider:?}|{voice}|{text}")));
    let cached = dir.join(name);
    if let Ok(b) = tokio::fs::read(&cached).await {
        return Ok(Response::new(b));
    }
    let bytes = match provider {
        VoiceProvider::System => {
            let tmp = tempfile::Builder::new().suffix(".wav").tempfile()?.into_temp_path();
            let v = if voice.is_empty() { system::DEFAULT } else { &voice };
            system::speak(text, v, &tmp).await?;
            tokio::fs::read(&tmp).await?
        }
        VoiceProvider::Gemini => gemini(GEMINI, &key_for(&secrets, provider)?, text, &voice).await?,
        VoiceProvider::ElevenLabs => elevenlabs(ELEVEN, &key_for(&secrets, provider)?, text, &voice).await?,
    };
    if bytes.len() < 100 {
        return Err(AppError::new("voice_failed", "empty audio"));
    }
    if tokio::fs::write(&cached, &bytes).await.is_ok() {
        prune(&dir);
    }
    Ok(Response::new(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wraps_bare_samples_only() {
        let wav = ensure_wav(vec![0; 480]);
        assert!(wav.starts_with(b"RIFF") && wav.len() == 524);
        assert_eq!(ensure_wav(wav.clone()), wav);
    }
}
