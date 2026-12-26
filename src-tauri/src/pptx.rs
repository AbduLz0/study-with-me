//! Looks inside a .pptx for things a static rendering cannot carry over, so the
//! app can say so plainly instead of dropping them silently.
use serde_json::{json, Value};
use std::collections::BTreeSet;
use std::io::Read;
use std::path::Path;

const MAX_PART: u64 = 16 * 1024 * 1024;

pub fn inspect(path: &Path) -> Vec<Value> {
    let Ok(file) = std::fs::File::open(path) else { return vec![] };
    let Ok(mut zip) = zip::ZipArchive::new(file) else { return vec![] };
    let (mut animated, mut hidden, mut media, mut embedded) = (0, 0, 0, 0);
    let mut fonts = BTreeSet::new();
    for i in 0..zip.len() {
        let Ok(part) = zip.by_index(i) else { continue };
        let name = part.name().to_string();
        let lower = name.to_lowercase();
        if lower.starts_with("ppt/media/") && [".mp4", ".mov", ".avi", ".wmv", ".m4v", ".mp3", ".wav", ".m4a", ".wma"].iter().any(|e| lower.ends_with(e)) {
            media += 1;
        }
        if lower.starts_with("ppt/embeddings/") && lower.ends_with(".bin") {
            embedded += 1;
        }
        let is_slide = lower.starts_with("ppt/slides/slide") && lower.ends_with(".xml");
        if !is_slide && !(lower.starts_with("ppt/theme/") && lower.ends_with(".xml")) {
            continue;
        }
        let mut xml = String::new();
        if part.take(MAX_PART).read_to_string(&mut xml).is_err() {
            continue;
        }
        if is_slide {
            if ["<p:anim", "<p:set>", "<p:animEffect"].iter().any(|t| xml.contains(t)) {
                animated += 1;
            }
            if xml.split('>').find(|t| t.contains("<p:sld ")).is_some_and(|t| t.contains("show=\"0\"")) {
                hidden += 1;
            }
            collect_fonts(&xml, &mut fonts);
        } else if lower.ends_with("theme1.xml") {
            // Only the two main theme fonts; the rest are per-script fallbacks.
            for t in xml.split('<').filter(|t| t.starts_with("a:latin ")).take(2) {
                collect_fonts(t, &mut fonts);
            }
        }
    }
    let mut out = vec![];
    if animated > 0 { out.push(json!({"kind": "animations", "count": animated})); }
    if media > 0 { out.push(json!({"kind": "media", "count": media})); }
    if hidden > 0 { out.push(json!({"kind": "hidden", "count": hidden})); }
    if embedded > 0 { out.push(json!({"kind": "embedded", "count": embedded})); }
    let missing = missing_fonts(&fonts);
    if !missing.is_empty() { out.push(json!({"kind": "fonts", "count": missing.len(), "names": missing})); }
    out
}

fn collect_fonts(xml: &str, fonts: &mut BTreeSet<String>) {
    for chunk in xml.split("typeface=\"").skip(1) {
        let name = chunk.split('"').next().unwrap_or("");
        if !name.is_empty() && !name.starts_with('+') && name.len() < 80 {
            fonts.insert(name.replace("&amp;", "&"));
        }
    }
}

#[cfg(target_os = "linux")]
fn missing_fonts(fonts: &BTreeSet<String>) -> Vec<String> {
    // Metric-compatible stand-ins keep the layout, so those are not reported.
    const EQUIVALENT: &[(&str, &str)] = &[
        ("calibri", "carlito"), ("cambria", "caladea"), ("arial", "liberation sans"),
        ("times new roman", "liberation serif"), ("courier new", "liberation mono"), ("helvetica", "liberation sans"),
    ];
    let Ok(out) = std::process::Command::new("fc-list").args([":", "family"]).output() else { return vec![] };
    let installed = String::from_utf8_lossy(&out.stdout).to_lowercase();
    let has = |f: &str| installed.lines().any(|l| l.split(',').any(|x| x.trim() == f));
    if installed.is_empty() { return vec![]; }
    fonts
        .iter()
        .filter(|f| {
            let f = f.to_lowercase();
            !has(&f) && !EQUIVALENT.iter().any(|(a, b)| *a == f && has(b))
        })
        .take(8)
        .cloned()
        .collect()
}

#[cfg(not(target_os = "linux"))]
fn missing_fonts(_: &BTreeSet<String>) -> Vec<String> {
    vec![]
}
