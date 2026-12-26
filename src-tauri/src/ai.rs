//! Talks to the AI provider the student chose. Keys are attached here and never
//! reach the page. Everything about *what* to ask lives in src/features/ai.
use crate::error::{AppError, Result};
use crate::secrets::Secrets;
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::State;
use tokio_util::sync::CancellationToken;

#[derive(Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Anthropic,
    OpenAI,
    Gemini,
    Groq,
    DeepSeek,
    OpenRouter,
    /// Any server that speaks the chat-completions format, such as Ollama or LM Studio.
    Custom,
}

impl Provider {
    pub fn key_name(self) -> &'static str {
        match self {
            Provider::Anthropic => "anthropic",
            Provider::OpenAI => "openai",
            Provider::Gemini => "gemini",
            Provider::Groq => "groq",
            Provider::DeepSeek => "deepseek",
            Provider::OpenRouter => "openrouter",
            Provider::Custom => "custom",
        }
    }
    fn default_base(self) -> &'static str {
        match self {
            Provider::Anthropic => "https://api.anthropic.com",
            Provider::OpenAI => "https://api.openai.com",
            Provider::Gemini => "https://generativelanguage.googleapis.com",
            Provider::Groq => "https://api.groq.com/openai",
            Provider::DeepSeek => "https://api.deepseek.com",
            Provider::OpenRouter => "https://openrouter.ai/api",
            Provider::Custom => "",
        }
    }
}

#[derive(Deserialize, Clone)]
pub struct Message {
    role: String,
    text: String,
    #[serde(default)]
    /// Base64 JPEG images, sent before the text.
    images: Vec<String>,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AiRequest {
    provider: Provider,
    model: String,
    #[serde(default)]
    base_url: Option<String>,
    system: String,
    messages: Vec<Message>,
    schema: Option<Value>,
    max_tokens: u32,
}

#[derive(Serialize, Default, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AiReply {
    text: String,
    input_tokens: u64,
    output_tokens: u64,
}

#[derive(Default)]
pub struct Running(Mutex<HashMap<String, CancellationToken>>);

pub fn http() -> Result<reqwest::Client> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(120))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| AppError::new("network", e))
}

/// Custom servers must use HTTPS unless they run on this computer.
pub fn check_base(url: &str) -> Result<String> {
    let bad = || AppError::new("bad_address", "");
    let u = reqwest::Url::parse(url.trim()).map_err(|_| bad())?;
    let local = matches!(u.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if !(u.scheme() == "https" || (u.scheme() == "http" && local)) {
        return Err(bad());
    }
    Ok(u.as_str().trim_end_matches('/').trim_end_matches("/v1").to_string())
}

fn base_for(req_base: &Option<String>, provider: Provider) -> Result<String> {
    match (provider, req_base) {
        (Provider::Custom, Some(u)) => check_base(u),
        (Provider::Custom, None) => Err(AppError::new("bad_address", "")),
        // Lets the end-to-end tests stand in for a service. Release builds do not contain this.
        #[cfg(debug_assertions)]
        _ if std::env::var_os("SWM_TEST_AI").is_some() => Ok(format!("{}/{}", std::env::var("SWM_TEST_AI").unwrap_or_default(), provider.key_name())),
        _ => Ok(provider.default_base().into()),
    }
}

fn modern_claude(model: &str) -> bool {
    ["claude-fable-5", "claude-opus-5", "claude-sonnet-5", "claude-haiku-5"].iter().any(|p| model.starts_with(p))
}

/// Models that accept server-side fallbacks, so that a false-positive safety stop on
/// ordinary course material (cryptography, biology) is retried instead of failing.
fn supports_fallback(model: &str) -> bool {
    matches!(
        model,
        "claude-fable-5-2" | "claude-fable-5-1" | "claude-opus-5-6" | "claude-opus-5-5" | "claude-opus-5" | "claude-sonnet-5-6" | "claude-sonnet-5-5"
    )
}

/// Builds the URL, headers and JSON body for one provider. `plain` leaves out optional
/// extras and is used for a single retry when a model rejects them.
fn build(req: &AiRequest, base: &str, key: Option<&str>, plain: bool) -> (String, Vec<(&'static str, String)>, Value) {
    let key = key.unwrap_or("");
    match req.provider {
        Provider::Anthropic => {
            let messages: Vec<Value> = req
                .messages
                .iter()
                .map(|m| {
                    let mut content: Vec<Value> = m
                        .images
                        .iter()
                        .map(|d| json!({"type":"image","source":{"type":"base64","media_type":"image/jpeg","data":d}}))
                        .collect();
                    content.push(json!({"type":"text","text":m.text}));
                    json!({"role":m.role,"content":content})
                })
                .collect();
            let mut body = json!({
                "model": req.model, "max_tokens": req.max_tokens, "stream": true,
                "system": req.system, "messages": messages,
            });
            let mut headers = vec![("x-api-key", key.into()), ("anthropic-version", "2026-10-21".into())];
            let mut config = serde_json::Map::new();
            if let Some(s) = &req.schema {
                config.insert("format".into(), json!({"type":"json_schema","schema":s}));
            }
            if !plain && modern_claude(&req.model) {
                // Short tutoring turns: low effort keeps the student from waiting.
                config.insert("effort".into(), "low".into());
                if supports_fallback(&req.model) {
                    body["fallbacks"] = "default".into();
                    headers.push(("anthropic-beta", "server-side-fallback-2026-07-01".into()));
                }
            }
            if !config.is_empty() {
                body["output_config"] = config.into();
            }
            (format!("{base}/v1/messages"), headers, body)
        }
        Provider::OpenAI => {
            let mut input = vec![json!({"role":"developer","content":req.system})];
            for m in &req.messages {
                let kind = if m.role == "assistant" { "output_text" } else { "input_text" };
                let mut content: Vec<Value> = m
                    .images
                    .iter()
                    .map(|d| json!({"type":"input_image","image_url":format!("data:image/jpeg;base64,{d}"),"detail":"high"}))
                    .collect();
                content.push(json!({"type":kind,"text":m.text}));
                input.push(json!({"role":m.role,"content":content}));
            }
            let mut body = json!({"model":req.model,"input":input,"stream":true,"store":false,"max_output_tokens":req.max_tokens});
            if let Some(s) = &req.schema {
                body["text"] = json!({"format":{"type":"json_schema","name":"reply","strict":true,"schema":s}});
            }
            if !plain {
                body["reasoning"] = json!({"effort":"low"});
            }
            (format!("{base}/v1/responses"), vec![("authorization", format!("Bearer {key}"))], body)
        }
        Provider::Gemini => {
            let contents: Vec<Value> = req
                .messages
                .iter()
                .map(|m| {
                    let mut parts: Vec<Value> =
                        m.images.iter().map(|d| json!({"inlineData":{"mimeType":"image/jpeg","data":d}})).collect();
                    parts.push(json!({"text":m.text}));
                    json!({"role": if m.role == "assistant" {"model"} else {"user"}, "parts":parts})
                })
                .collect();
            let mut config = json!({"maxOutputTokens":req.max_tokens});
            if let Some(s) = &req.schema {
                config["responseFormat"] = json!({"text":{"mimeType":"APPLICATION_JSON","schema":s}});
            }
            let body = json!({"systemInstruction":{"parts":[{"text":req.system}]},"contents":contents,"generationConfig":config});
            let model = req.model.trim_start_matches("models/");
            (format!("{base}/v1beta/models/{model}:streamGenerateContent?alt=sse"), vec![("x-goog-api-key", key.into())], body)
        }
        Provider::Groq | Provider::DeepSeek | Provider::OpenRouter | Provider::Custom => {
            // DeepSeek has no schema mode, and a retry goes without one, so the form is spelled out instead.
            let spell_out = matches!(req.provider, Provider::DeepSeek) || (plain && req.provider != Provider::Custom);
            let system = match &req.schema {
                Some(s) if spell_out => format!("{}\n\nReply with one JSON object only, matching this JSON Schema:\n{s}", req.system),
                _ => req.system.clone(),
            };
            let mut messages = vec![json!({"role":"system","content":system})];
            for m in &req.messages {
                if m.images.is_empty() {
                    messages.push(json!({"role":m.role,"content":m.text}));
                } else {
                    let mut content: Vec<Value> = m
                        .images
                        .iter()
                        .map(|d| json!({"type":"image_url","image_url":{"url":format!("data:image/jpeg;base64,{d}")}}))
                        .collect();
                    content.push(json!({"type":"text","text":m.text}));
                    messages.push(json!({"role":m.role,"content":content}));
                }
            }
            let mut body = json!({"model":req.model,"messages":messages,"stream":true});
            body[if req.provider == Provider::Groq { "max_completion_tokens" } else { "max_tokens" }] = req.max_tokens.into();
            if let (Some(s), false) = (&req.schema, plain) {
                body["response_format"] = match req.provider {
                    Provider::DeepSeek => json!({"type":"json_object"}),
                    _ => json!({"type":"json_schema","json_schema":{"name":"reply","strict":true,"schema":s}}),
                };
            }
            match req.provider {
                Provider::Groq => {
                    // Groq cannot stream a reply that follows a schema. It is fast enough to wait for the whole thing.
                    body["stream"] = false.into();
                    if !plain {
                        body["reasoning_effort"] = if req.model.starts_with("qwen/") { "none" } else { "low" }.into();
                    }
                }
                Provider::DeepSeek => {
                    body["stream_options"] = json!({"include_usage":true});
                    if !plain {
                        body["thinking"] = json!({"type":"disabled"});
                    }
                }
                // Only use hosts that honour the schema.
                Provider::OpenRouter if !plain => body["provider"] = json!({"require_parameters":true}),
                _ => {}
            }
            let headers = if key.is_empty() { vec![] } else { vec![("authorization", format!("Bearer {key}"))] };
            let version = if req.provider == Provider::DeepSeek { "" } else { "/v1" };
            (format!("{base}{version}/chat/completions"), headers, body)
        }
    }
}

/// Reads one streamed event. Returns new text, if any.
fn absorb(provider: Provider, ev: &Value, reply: &mut AiReply, finished: &mut bool) -> Result<Option<String>> {
    let cut = || AppError::new("reply_cut", "");
    let refused = || AppError::new("refused", "");
    let mut delta = None;
    let num = |v: &Value| v.as_u64();
    match provider {
        Provider::Anthropic => match ev["type"].as_str().unwrap_or("") {
            "message_start" => {
                let u = &ev["message"]["usage"];
                reply.input_tokens = ["input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens"].iter().filter_map(|k| num(&u[*k])).sum();
            }
            "content_block_delta" if ev["delta"]["type"] == "text_delta" => delta = ev["delta"]["text"].as_str().map(String::from),
            "message_delta" => {
                if let Some(n) = num(&ev["usage"]["output_tokens"]) { reply.output_tokens = n; }
                match ev["delta"]["stop_reason"].as_str() {
                    Some("max_tokens" | "model_context_window_exceeded") => return Err(cut()),
                    Some("refusal") => return Err(refused()),
                    Some("schema_enforcement_failed") => return Err(AppError::new("reply_invalid", "schema")),
                    _ => {}
                }
            }
            "message_stop" => *finished = true,
            "error" => return Err(classify(if ev["error"]["type"] == "overloaded_error" { 529 } else { 500 }, &ev.to_string())),
            _ => {}
        },
        Provider::OpenAI => match ev["type"].as_str().unwrap_or("") {
            "response.output_text.delta" => delta = ev["delta"].as_str().map(String::from),
            "response.refusal.delta" => return Err(refused()),
            "response.completed" => {
                let u = &ev["response"]["usage"];
                reply.input_tokens = num(&u["input_tokens"]).unwrap_or(0);
                reply.output_tokens = num(&u["output_tokens"]).unwrap_or(0);
                *finished = true;
            }
            "response.incomplete" => return Err(cut()),
            "response.failed" | "error" => return Err(classify(500, &ev.to_string())),
            _ => {}
        },
        Provider::Gemini => {
            let c = &ev["candidates"][0];
            if let Some(parts) = c["content"]["parts"].as_array() {
                let t: String = parts.iter().filter(|p| p["thought"] != true).filter_map(|p| p["text"].as_str()).collect();
                if !t.is_empty() { delta = Some(t); }
            }
            let u = &ev["usageMetadata"];
            if let Some(n) = num(&u["promptTokenCount"]) { reply.input_tokens = n; }
            if let Some(n) = num(&u["candidatesTokenCount"]) { reply.output_tokens = n + num(&u["thoughtsTokenCount"]).unwrap_or(0); }
            if ev["promptFeedback"]["blockReason"].is_string() { return Err(refused()); }
            match c["finishReason"].as_str() {
                Some("STOP") => *finished = true,
                Some("MAX_TOKENS") => return Err(cut()),
                Some(_) => return Err(refused()),
                None => {}
            }
        }
        Provider::Groq | Provider::DeepSeek | Provider::OpenRouter | Provider::Custom => {
            if ev["error"].is_object() {
                let status = num(&ev["error"]["code"]).filter(|n| (400..600).contains(n)).unwrap_or(500);
                return Err(classify(status as u16, &ev.to_string()));
            }
            let c = &ev["choices"][0];
            delta = c["delta"]["content"].as_str().filter(|s| !s.is_empty()).map(String::from);
            if let Some(n) = num(&ev["usage"]["prompt_tokens"]) { reply.input_tokens = n; }
            if let Some(n) = num(&ev["usage"]["completion_tokens"]) { reply.output_tokens = n; }
            match c["finish_reason"].as_str() {
                Some("length") => return Err(cut()),
                Some("content_filter") => return Err(refused()),
                Some("insufficient_system_resource" | "aborted" | "error") => return Err(AppError::new("provider_busy", "stopped early")),
                Some(_) => *finished = true,
                None => {}
            }
        }
    }
    if let Some(d) = &delta { reply.text.push_str(d); }
    Ok(delta)
}

/// Maps a provider failure to one of the app's error codes.
pub fn classify(status: u16, body: &str) -> AppError {
    let low = body.to_lowercase();
    let credits = ["insufficient_quota", "billing_error", "credit balance", "insufficient credits", "quota_exceeded", "insufficient balance"].iter().any(|s| low.contains(s));
    let code = match status {
        _ if credits => "no_credits",
        402 => "no_credits",
        429 | 413 if ["per day", "per-day", "(tpd)", "(rpd)"].iter().any(|s| low.contains(s)) => "daily_limit",
        413 if low.contains("per minute") => "over_allowance",
        403 if low.contains("moderation") || low.contains("guardrail") => "refused",
        401 | 403 => "key_invalid",
        400 if low.contains("api_key_invalid") || low.contains("api key not valid") => "key_invalid",
        404 => "model_missing",
        413 => "too_large",
        429 => "rate_limited",
        500.. => "provider_busy",
        _ => "provider_rejected",
    };
    // Provider text can echo request details; keep a short piece for diagnosis only.
    AppError::new(code, format!("{status} {}", body.chars().take(300).collect::<String>()))
}

pub fn network_error(e: reqwest::Error) -> AppError {
    // without_url keeps addresses out of messages.
    let code = if e.is_timeout() { "timeout" } else { "network" };
    AppError::new(code, e.without_url())
}

async fn send(client: &reqwest::Client, req: &AiRequest, base: &str, key: Option<&str>) -> Result<reqwest::Response> {
    let mut last = AppError::new("network", "");
    for plain in [false, true] {
        let (url, headers, body) = build(req, base, key, plain);
        let mut r = client.post(url).json(&body);
        for (k, v) in headers {
            r = r.header(k, v);
        }
        let res = r.send().await.map_err(network_error)?;
        let status = res.status().as_u16();
        if res.status().is_success() {
            return Ok(res);
        }
        last = classify(status, &res.text().await.unwrap_or_default());
        // OpenRouter answers 404 when no host supports every option asked for.
        let too_picky = req.provider == Provider::OpenRouter && matches!(status, 404 | 503);
        if !too_picky && !(matches!(status, 400 | 422) && last.code == "provider_rejected") {
            break;
        }
    }
    Err(last)
}

pub async fn run(req: &AiRequest, base: &str, key: Option<&str>, mut on_text: impl FnMut(String)) -> Result<AiReply> {
    let res = send(&http()?, req, base, key).await?;
    let mut buf: Vec<u8> = vec![];
    let mut reply = AiReply::default();
    let mut finished = false;
    if req.provider == Provider::Groq {
        let mut whole: Value = res.json().await.map_err(network_error)?;
        whole["choices"][0]["delta"] = whole["choices"][0]["message"].take();
        if let Some(t) = absorb(req.provider, &whole, &mut reply, &mut finished)? {
            on_text(t);
        }
        return if reply.text.trim().is_empty() { Err(AppError::new("reply_invalid", "empty")) } else { Ok(reply) };
    }
    let mut stream = res.bytes_stream();
    while let Some(chunk) = stream.next().await {
        buf.extend_from_slice(&chunk.map_err(network_error)?);
        // Split on bytes, so a multi-byte character cut between chunks stays whole.
        while let Some(end) = buf.iter().position(|b| *b == b'\n') {
            let line: Vec<u8> = buf.drain(..=end).collect();
            let line = String::from_utf8_lossy(&line);
            let Some(data) = line.trim().strip_prefix("data:") else { continue };
            let data = data.trim();
            if data == "[DONE]" { finished = true; continue; }
            let Ok(ev) = serde_json::from_str::<Value>(data) else { continue };
            if let Some(t) = absorb(req.provider, &ev, &mut reply, &mut finished)? {
                on_text(t);
            }
        }
    }
    if !finished {
        return Err(AppError::new("interrupted", "stream ended early"));
    }
    if reply.text.trim().is_empty() {
        return Err(AppError::new("reply_invalid", "empty"));
    }
    Ok(reply)
}

#[tauri::command]
pub async fn ai_stream(
    secrets: State<'_, Secrets>,
    running: State<'_, Running>,
    id: String,
    request: AiRequest,
    on_text: Channel<String>,
) -> Result<AiReply> {
    let key = secrets.get(request.provider.key_name());
    if key.is_none() && request.provider != Provider::Custom {
        return Err(AppError::new("key_missing", ""));
    }
    let base = base_for(&request.base_url, request.provider)?;
    let token = CancellationToken::new();
    running.0.lock().unwrap_or_else(|p| p.into_inner()).insert(id.clone(), token.clone());
    let result = tokio::select! {
        r = run(&request, &base, key.as_deref(), |t| { let _ = on_text.send(t); }) => r,
        _ = token.cancelled() => Err(AppError::new("cancelled", "")),
    };
    running.0.lock().unwrap_or_else(|p| p.into_inner()).remove(&id);
    result
}

#[tauri::command]
pub fn ai_cancel(running: State<Running>, id: String) {
    if let Some(t) = running.0.lock().unwrap_or_else(|p| p.into_inner()).get(&id) {
        t.cancel();
    }
}

async fn models(provider: Provider, base: &str, key: Option<&str>) -> Result<Vec<String>> {
    let key = key.unwrap_or("");
    let client = http()?;
    let r = match provider {
        Provider::Anthropic => client.get(format!("{base}/v1/models?limit=100")).header("x-api-key", key).header("anthropic-version", "2026-10-21"),
        Provider::Gemini => client.get(format!("{base}/v1beta/models?pageSize=200")).header("x-goog-api-key", key),
        Provider::DeepSeek => client.get(format!("{base}/models")).bearer_auth(key),
        Provider::OpenRouter => {
            // The model list does not prove that a key works, so ask about the key first.
            let res = client.get(format!("{base}/v1/key")).bearer_auth(key).send().await.map_err(network_error)?;
            let status = res.status();
            if !status.is_success() {
                return Err(classify(status.as_u16(), &res.text().await.unwrap_or_default()));
            }
            client.get(format!("{base}/v1/models?input_modalities=image")).bearer_auth(key)
        }
        _ => {
            let r = client.get(format!("{base}/v1/models"));
            if key.is_empty() { r } else { r.bearer_auth(key) }
        }
    };
    let res = r.send().await.map_err(network_error)?;
    let status = res.status();
    let body = res.text().await.map_err(network_error)?;
    if !status.is_success() {
        return Err(classify(status.as_u16(), &body));
    }
    let v: Value = serde_json::from_str(&body).map_err(|e| AppError::new("provider_rejected", e))?;
    let list = |field: &str, id: &str| -> Vec<String> {
        v[field].as_array().into_iter().flatten().filter_map(|m| m[id].as_str()).map(|s| s.trim_start_matches("models/").to_string()).collect()
    };
    Ok(if provider == Provider::Gemini { list("models", "name") } else { list("data", "id") })
}

/// Checks the key without spending anything and lists what it can use.
#[tauri::command]
pub async fn ai_models(secrets: State<'_, Secrets>, provider: Provider, base_url: Option<String>) -> Result<Vec<String>> {
    let key = secrets.get(provider.key_name());
    if key.is_none() && provider != Provider::Custom {
        return Err(AppError::new("key_missing", ""));
    }
    models(provider, &base_for(&base_url, provider)?, key.as_deref()).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};

    fn req(provider: Provider) -> AiRequest {
        AiRequest {
            provider,
            model: match provider { Provider::Anthropic => "claude-opus-5-6", _ => "m" }.into(),
            base_url: None,
            system: "S".into(),
            messages: vec![Message { role: "user".into(), text: "Hi".into(), images: vec!["QUJD".into()] }],
            schema: Some(json!({"type":"object"})),
            max_tokens: 100,
        }
    }

    /// Serves the given responses in order and returns the requests it received.
    async fn serve(responses: Vec<(u16, String)>) -> (String, tokio::task::JoinHandle<Vec<String>>) {
        let l = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", l.local_addr().unwrap());
        let h = tokio::spawn(async move {
            let mut seen = vec![];
            for (status, body) in responses {
                let (mut s, _) = l.accept().await.unwrap();
                let mut got = vec![];
                let mut buf = [0u8; 8192];
                loop {
                    let n = s.read(&mut buf).await.unwrap();
                    got.extend_from_slice(&buf[..n]);
                    let text = String::from_utf8_lossy(&got).to_string();
                    if let Some((head, rest)) = text.split_once("\r\n\r\n") {
                        let want = head.lines().find_map(|l| l.to_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse::<usize>().unwrap())).unwrap_or(0);
                        if rest.len() >= want { break; }
                    }
                    if n == 0 { break; }
                }
                seen.push(String::from_utf8_lossy(&got).to_string());
                let head = format!("HTTP/1.1 {status} X\r\ncontent-length: {}\r\nconnection: close\r\n\r\n", body.len());
                s.write_all(head.as_bytes()).await.unwrap();
                // Split mid-character on purpose.
                let bytes = body.as_bytes();
                let mid = body.find('é').map(|i| i + 1).unwrap_or(bytes.len() / 2);
                s.write_all(&bytes[..mid]).await.unwrap();
                s.flush().await.unwrap();
                tokio::time::sleep(Duration::from_millis(30)).await;
                s.write_all(&bytes[mid..]).await.unwrap();
            }
            seen
        });
        (base, h)
    }

    fn sse(events: &[Value]) -> String {
        events.iter().map(|e| format!("event: x\ndata: {e}\n\n")).collect()
    }

    #[tokio::test]
    async fn each_provider_streams_text_and_usage() {
        let cases = [
            (Provider::Anthropic, sse(&[
                json!({"type":"message_start","message":{"usage":{"input_tokens":7}}}),
                json!({"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"no"}}),
                json!({"type":"content_block_delta","delta":{"type":"text_delta","text":"caf"}}),
                json!({"type":"content_block_delta","delta":{"type":"text_delta","text":"é"}}),
                json!({"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":3}}),
                json!({"type":"message_stop"}),
            ])),
            (Provider::OpenAI, sse(&[
                json!({"type":"response.output_text.delta","delta":"caf"}),
                json!({"type":"response.output_text.delta","delta":"é"}),
                json!({"type":"response.completed","response":{"usage":{"input_tokens":7,"output_tokens":3}}}),
            ])),
            (Provider::Gemini, sse(&[
                json!({"candidates":[{"content":{"parts":[{"text":"hmm","thought":true},{"text":"caf"}]}}]}),
                json!({"candidates":[{"content":{"parts":[{"text":"é"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":7,"candidatesTokenCount":3}}),
            ])),
            (Provider::Custom, sse(&[
                json!({"choices":[{"delta":{"content":"caf"}}]}),
                json!({"choices":[{"delta":{"content":"é"},"finish_reason":"stop"}],"usage":{"prompt_tokens":7,"completion_tokens":3}}),
            ])),
        ];
        for (p, body) in cases {
            let (base, h) = serve(vec![(200, body)]).await;
            let mut parts = vec![];
            let r = run(&req(p), &base, Some("sk-secret"), |t| parts.push(t)).await.unwrap();
            assert_eq!(r, AiReply { text: "café".into(), input_tokens: 7, output_tokens: 3 }, "{p:?}");
            assert_eq!(parts, ["caf", "é"]);
            let seen = h.await.unwrap();
            assert!(seen[0].contains("sk-secret") && seen[0].contains("QUJD"));
            assert!(!seen[0].lines().next().unwrap().contains("sk-secret"), "key must not be in the URL");
        }
    }

    #[tokio::test]
    async fn chat_services_get_what_they_support() {
        let whole = json!({"choices":[{"message":{"content":"café"},"finish_reason":"stop"}],"usage":{"prompt_tokens":7,"completion_tokens":3}}).to_string();
        let stream = sse(&[
            json!({"choices":[{"delta":{"content":null,"reasoning_content":"no"}}]}),
            json!({"choices":[{"delta":{"content":"café"},"finish_reason":"stop"}],"usage":{"prompt_tokens":7,"completion_tokens":3}}),
        ]);
        for (p, body, path, has, lacks) in [
            (Provider::Groq, whole, "POST /v1/chat/completions", vec!["\"stream\":false", "json_schema", "max_completion_tokens"], vec!["\"max_tokens\""]),
            (Provider::DeepSeek, stream.clone(), "POST /chat/completions", vec!["json_object", "\"disabled\"", "include_usage", "matching this JSON Schema"], vec!["json_schema"]),
            (Provider::OpenRouter, stream, "POST /v1/chat/completions", vec!["json_schema", "require_parameters"], vec!["matching this JSON Schema"]),
        ] {
            let (base, h) = serve(vec![(200, body)]).await;
            let r = run(&req(p), &base, Some("sk-secret"), |_| {}).await.unwrap();
            assert_eq!(r, AiReply { text: "café".into(), input_tokens: 7, output_tokens: 3 }, "{p:?}");
            let seen = h.await.unwrap().remove(0);
            assert!(seen.starts_with(path) && seen.contains("Bearer sk-secret") && seen.contains("QUJD"), "{p:?}");
            for t in has { assert!(seen.contains(t), "{p:?} should send {t}"); }
            for t in lacks { assert!(!seen.contains(t), "{p:?} should not send {t}"); }
        }
    }

    #[tokio::test]
    async fn openrouter_retries_when_no_host_supports_the_schema() {
        let ok = sse(&[json!({"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]})]);
        let (base, h) = serve(vec![(404, r#"{"error":{"message":"No endpoints found that can handle the requested parameters."}}"#.into()), (200, ok)]).await;
        assert_eq!(run(&req(Provider::OpenRouter), &base, Some("k"), |_| {}).await.unwrap().text, "ok");
        let seen = h.await.unwrap();
        assert!(!seen[1].contains("require_parameters") && seen[1].contains("matching this JSON Schema"));
    }

    #[tokio::test]
    async fn openrouter_checks_the_key_before_listing_models() {
        let (base, _h) = serve(vec![(401, "{}".into())]).await;
        assert_eq!(models(Provider::OpenRouter, &base, Some("bad")).await.unwrap_err().code, "key_invalid");
    }

    #[tokio::test]
    async fn retries_once_without_optional_extras() {
        let ok = sse(&[json!({"type":"content_block_delta","delta":{"type":"text_delta","text":"ok"}}), json!({"type":"message_stop"})]);
        let (base, h) = serve(vec![(400, r#"{"error":{"message":"effort not supported"}}"#.into()), (200, ok)]).await;
        assert_eq!(run(&req(Provider::Anthropic), &base, Some("k"), |_| {}).await.unwrap().text, "ok");
        let seen = h.await.unwrap();
        assert!(seen[0].contains("effort") && seen[0].contains("fallbacks"));
        assert!(!seen[1].contains("effort") && !seen[1].contains("fallbacks") && seen[1].contains("json_schema"));
    }

    #[tokio::test]
    async fn failures_become_friendly_codes() {
        for (status, body, code) in [
            (401, "{}", "key_invalid"),
            (400, r#"{"error":{"details":[{"reason":"API_KEY_INVALID"}]}}"#, "key_invalid"),
            (429, "{}", "rate_limited"),
            (429, r#"{"error":{"code":"insufficient_quota"}}"#, "no_credits"),
            (404, "{}", "model_missing"),
            (402, r#"{"error":{"message":"Insufficient Balance"}}"#, "no_credits"),
            (429, r#"{"error":{"message":"Rate limit reached on requests per day (RPD): Limit 100"}}"#, "daily_limit"),
            (429, r#"{"error":{"message":"Rate limit exceeded: free-models-per-day"}}"#, "daily_limit"),
            (429, r#"{"error":{"message":"Rate limit reached on tokens per minute (TPM)"}}"#, "rate_limited"),
            (413, r#"{"error":{"message":"Request too large on tokens per minute (TPM): Limit 8000, Requested 9100"}}"#, "over_allowance"),
            (529, "{}", "provider_busy"),
        ] {
            let (base, _h) = serve(vec![(status, body.into())]).await;
            let e = run(&req(Provider::OpenAI), &base, Some("k"), |_| {}).await.unwrap_err();
            assert_eq!(e.code, code, "{status} {body}");
        }
        let e = run(&req(Provider::OpenAI), "http://127.0.0.1:1", Some("k"), |_| {}).await.unwrap_err();
        assert_eq!(e.code, "network");
    }

    #[tokio::test]
    async fn a_cut_connection_is_not_a_finished_reply() {
        let (base, _h) = serve(vec![(200, sse(&[json!({"choices":[{"delta":{"content":"half"}}]})]))]).await;
        assert_eq!(run(&req(Provider::Custom), &base, None, |_| {}).await.unwrap_err().code, "interrupted");
    }

    #[test]
    fn custom_servers_need_https_unless_local() {
        assert_eq!(check_base("http://localhost:11434/v1/").unwrap(), "http://localhost:11434");
        assert!(check_base("https://ai.example.com").is_ok());
        for bad in ["http://example.com", "file:///etc/passwd", "nonsense", "http://localhost.evil.com"] {
            assert!(check_base(bad).is_err(), "{bad}");
        }
    }
}
