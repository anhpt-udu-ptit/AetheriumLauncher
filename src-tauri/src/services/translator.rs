use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs::File;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use chrono::Local;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::error::{AppError, AppResult};
use crate::services::downloader::shared_http_client;

const DEFAULT_PACK_NAME: &str = "Auto_Vietnamese_Mods.zip";
const BING_AUTH_URL: &str = "https://edge.microsoft.com/translate/auth";
const BING_TRANSLATE_URL: &str =
    "https://api-edge.cognitive.microsofttranslator.com/translate?from=en&to=vi&api-version=3.0";
const GOOGLE_GTX_URL: &str =
    "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=";
const LINGVA_MIRRORS: [&str; 2] = ["https://lingva.ml", "https://lingva.lunar.icu"];
const EDGE_USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";
const GLOSSARY_TERMS: [&str; 13] = [
    "Redstone",
    "Netherite",
    "Nether",
    "Enderman",
    "Creeper",
    "Chunk",
    "Minecraft",
    "JEI",
    "REI",
    "EMI",
    "FPS",
    "TPS",
    "NBT",
];

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
pub enum TranslateEngineMode {
    #[default]
    AutoFreePool,
    BingEdgeOnly,
    GoogleGtxOnly,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct TranslateInstanceOptions {
    pub engine: TranslateEngineMode,
    pub include_kubejs: bool,
    pub include_ftb_quests: bool,
    pub overwrite_existing_vi: bool,
    pub auto_enable_pack: bool,
    pub set_game_lang_vi: bool,
    pub pack_name: String,
}

impl Default for TranslateInstanceOptions {
    fn default() -> Self {
        Self {
            engine: TranslateEngineMode::AutoFreePool,
            include_kubejs: true,
            include_ftb_quests: true,
            overwrite_existing_vi: false,
            auto_enable_pack: true,
            set_game_lang_vi: true,
            pack_name: DEFAULT_PACK_NAME.to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TranslateScanSummary {
    pub mods_scanned: usize,
    pub namespaces_found: usize,
    pub total_en_keys: usize,
    pub already_vi_keys: usize,
    pub cached_keys: usize,
    pub missing_unique_strings: usize,
    pub kubejs_keys: usize,
    pub ftb_quest_files: usize,
    pub ftb_quest_strings: usize,
    pub existing_pack_present: bool,
    pub existing_pack_path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TranslateProgressPayload {
    pub instance_id: String,
    pub stage: String,
    pub provider: String,
    pub completed: usize,
    pub total: usize,
    pub percent: f32,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TranslateInstanceResult {
    pub pack_path: String,
    pub pack_file_name: String,
    pub pack_format: u32,
    pub mods_processed: usize,
    pub namespaces_written: usize,
    pub keys_translated: usize,
    pub keys_from_cache: usize,
    pub keys_fetched_online: usize,
    pub keys_skipped_existing_vi: usize,
    pub ftb_quest_files_updated: usize,
    pub ftb_quest_strings_translated: usize,
    pub ftb_backup_path: Option<String>,
    pub options_updated: bool,
    pub provider_usage: BTreeMap<String, usize>,
    pub warnings: Vec<String>,
}

pub fn sanitize_pack_file_name(raw: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .filter(|&c| {
            !c.is_control()
                && !matches!(
                    c,
                    '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|'
                )
        })
        .collect();
    let cleaned = cleaned.replace("..", "").trim().trim_matches('.').to_string();
    if cleaned.is_empty() {
        return DEFAULT_PACK_NAME.to_string();
    }
    if cleaned.to_ascii_lowercase().ends_with(".zip") {
        cleaned
    } else {
        format!("{}.zip", cleaned)
    }
}

pub fn pack_format_for_mc_version(mc_version: &str) -> u32 {
    let clean = mc_version
        .trim()
        .split(['-', '+', ' '])
        .next()
        .unwrap_or("")
        .trim();
    let mut parts = clean.split('.');
    let major = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(1);
    let minor = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(21);
    let patch = parts.next().and_then(|s| s.parse::<u32>().ok()).unwrap_or(0);

    if major > 1 {
        return 55;
    }
    if major == 0 {
        return 2;
    }
    match minor {
        22.. => 55,
        21 => match patch {
            5.. => 55,
            4 => 46,
            2 | 3 => 42,
            _ => 34,
        },
        20 => match patch {
            5.. => 32,
            3 | 4 => 22,
            2 => 18,
            _ => 15,
        },
        19 => match patch {
            4.. => 13,
            3 => 12,
            _ => 9,
        },
        18 => 8,
        17 => 7,
        16 => {
            if patch >= 2 {
                6
            } else {
                5
            }
        }
        15 => 5,
        13 | 14 => 4,
        11 | 12 => 3,
        0..=10 => 2,
    }
}

pub fn parse_legacy_lang(content: &str) -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    for raw_line in content.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') || line.starts_with("//") {
            continue;
        }
        if let Some((k, v)) = line.split_once('=') {
            let key = k.trim();
            if !key.is_empty() {
                map.insert(key.to_string(), v.to_string());
            }
        }
    }
    map
}

fn format_legacy_lang(entries: &BTreeMap<String, String>) -> String {
    let mut out = String::from("# Auto-generated Vietnamese translation by Aetherium Launcher\n");
    for (k, v) in entries {
        let clean_v = v.replace('\r', "").replace('\n', "\\n");
        out.push_str(k);
        out.push('=');
        out.push_str(&clean_v);
        out.push('\n');
    }
    out
}

pub fn percent_encode(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 2);
    for byte in s.as_bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*byte as char);
            }
            _ => {
                out.push('%');
                out.push_str(&format!("{:02X}", byte));
            }
        }
    }
    out
}

fn is_word_boundary_char(ch: Option<char>) -> bool {
    match ch {
        None => true,
        Some(c) => !c.is_ascii_alphanumeric() && c != '_',
    }
}

fn match_printf_placeholder(s: &str, start: usize) -> Option<usize> {
    let bytes = s.as_bytes();
    if bytes.get(start) != Some(&b'%') {
        return None;
    }
    if bytes.get(start + 1) == Some(&b'%') {
        return Some(start + 2);
    }
    let mut i = start + 1;
    // Optional positional index e.g. 1$
    let pos_start = i;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i > pos_start && bytes.get(i) == Some(&b'$') {
        i += 1;
    } else {
        i = pos_start;
    }
    // Flags
    while i < bytes.len() && matches!(bytes[i], b'-' | b'+' | b' ' | b'0' | b'#' | b',') {
        i += 1;
    }
    // Width
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    // Precision
    if bytes.get(i) == Some(&b'.') {
        i += 1;
        while i < bytes.len() && bytes[i].is_ascii_digit() {
            i += 1;
        }
    }
    if let Some(&spec) = bytes.get(i) {
        if matches!(
            spec,
            b's' | b'S'
                | b'd'
                | b'D'
                | b'f'
                | b'F'
                | b'g'
                | b'G'
                | b'c'
                | b'C'
                | b'x'
                | b'X'
                | b'o'
                | b'O'
                | b'b'
                | b'B'
                | b'a'
                | b'A'
                | b'e'
                | b'E'
                | b'h'
                | b'H'
                | b'n'
        ) {
            return Some(i + 1);
        }
    }
    None
}

fn match_braced_token(s: &str, start: usize) -> Option<usize> {
    let rest = &s[start..];
    if rest.starts_with("{{") {
        if let Some(end_rel) = rest[2..].find("}}") {
            let inner = &rest[2..2 + end_rel];
            if !inner.is_empty() && inner.len() <= 48 && !inner.contains('\n') {
                return Some(start + 2 + end_rel + 2);
            }
        }
    } else if rest.starts_with('{') {
        if let Some(end_rel) = rest[1..].find('}') {
            let inner = &rest[1..1 + end_rel];
            if !inner.is_empty()
                && inner.len() <= 48
                && !inner.contains('{')
                && !inner.contains('\n')
            {
                return Some(start + 1 + end_rel + 1);
            }
        }
    }
    None
}

fn match_angle_tag(s: &str, start: usize) -> Option<usize> {
    let rest = &s[start..];
    if !rest.starts_with('<') {
        return None;
    }
    let after = &rest[1..];
    let first = after.chars().next()?;
    if !(first == '/' || first.is_ascii_alphabetic()) {
        return None;
    }
    let end_rel = after.find('>')?;
    let inner = &after[..end_rel];
    if inner.is_empty()
        || inner.len() > 48
        || inner.contains('<')
        || inner.contains('\n')
    {
        return None;
    }
    Some(start + 1 + end_rel + 1)
}

pub fn mask_placeholders(input: &str) -> (String, Vec<String>) {
    let mut out = String::with_capacity(input.len() + 16);
    let mut tokens = Vec::new();
    let mut i = 0;
    let mut prev_was_color_code = false;

    while i < input.len() {
        let rest = &input[i..];

        // 1. Minecraft formatting/color codes: §x
        if rest.starts_with('§') {
            let mut chars = rest.chars();
            let section = chars.next().unwrap();
            if let Some(code) = chars.next() {
                let len = section.len_utf8() + code.len_utf8();
                let tok = &rest[..len];
                let idx = tokens.len();
                tokens.push(tok.to_string());
                out.push_str(&format!("[[{}]]", idx));
                i += len;
                prev_was_color_code = true;
                continue;
            }
        }

        // 1b. FTB Quests / legacy ampersand hex (&#RRGGBB) & formatting (&x)
        if rest.starts_with("&#") && rest.len() >= 8 && rest.is_char_boundary(8) {
            if rest[2..8].bytes().all(|b| b.is_ascii_hexdigit()) {
                let tok = &rest[..8];
                let idx = tokens.len();
                tokens.push(tok.to_string());
                out.push_str(&format!("[[{}]]", idx));
                i += 8;
                prev_was_color_code = true;
                continue;
            }
        }
        if rest.starts_with('&') {
            let prev_char = input[..i].chars().next_back();
            let prev_is_alnum =
                !prev_was_color_code && prev_char.is_some_and(|c| c.is_ascii_alphanumeric());
            if !prev_is_alnum {
                let mut chars = rest.chars();
                let amp = chars.next().unwrap();
                if let Some(code) = chars.next() {
                    if matches!(
                        code,
                        '0'..='9' | 'a'..='f' | 'A'..='F' | 'k'..='o' | 'K'..='O' | 'r' | 'R'
                    ) {
                        let len = amp.len_utf8() + code.len_utf8();
                        let tok = &rest[..len];
                        let idx = tokens.len();
                        tokens.push(tok.to_string());
                        out.push_str(&format!("[[{}]]", idx));
                        i += len;
                        prev_was_color_code = true;
                        continue;
                    }
                }
            }
        }
        prev_was_color_code = false;

        // 2. Escaped & literal newlines
        if rest.starts_with("\\n") {
            let idx = tokens.len();
            tokens.push("\\n".to_string());
            out.push_str(&format!("[[{}]]", idx));
            i += 2;
            continue;
        }
        if rest.starts_with('\n') {
            let idx = tokens.len();
            tokens.push("\n".to_string());
            out.push_str(&format!("[[{}]]", idx));
            i += 1;
            continue;
        }

        // 3. Printf format specifiers (%s, %1$s, %.2f, %d, %%)
        if rest.starts_with('%') {
            if let Some(end) = match_printf_placeholder(input, i) {
                let idx = tokens.len();
                tokens.push(input[i..end].to_string());
                out.push_str(&format!("[[{}]]", idx));
                i = end;
                continue;
            }
        }

        // 4. {var} / {{var}}
        if rest.starts_with('{') {
            if let Some(end) = match_braced_token(input, i) {
                let idx = tokens.len();
                tokens.push(input[i..end].to_string());
                out.push_str(&format!("[[{}]]", idx));
                i = end;
                continue;
            }
        }

        // 5. <tag> / </tag>
        if rest.starts_with('<') {
            if let Some(end) = match_angle_tag(input, i) {
                let idx = tokens.len();
                tokens.push(input[i..end].to_string());
                out.push_str(&format!("[[{}]]", idx));
                i = end;
                continue;
            }
        }

        // 6. Core Minecraft VN glossary terms (whole-word case-insensitive match)
        let prev_char = input[..i].chars().next_back();
        if is_word_boundary_char(prev_char) {
            let mut matched_term: Option<usize> = None;
            for term in GLOSSARY_TERMS {
                if rest.len() >= term.len()
                    && rest.is_char_boundary(term.len())
                    && rest[..term.len()].eq_ignore_ascii_case(term)
                {
                    let next_char = rest[term.len()..].chars().next();
                    if is_word_boundary_char(next_char) {
                        matched_term = Some(term.len());
                        break;
                    }
                }
            }
            if let Some(len) = matched_term {
                let idx = tokens.len();
                tokens.push(rest[..len].to_string());
                out.push_str(&format!("[[{}]]", idx));
                i += len;
                continue;
            }
        }

        let ch = rest.chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }

    (out, tokens)
}

pub fn unmask_placeholders(translated: &str, tokens: &[String]) -> String {
    if tokens.is_empty() {
        return translated.to_string();
    }
    let mut out = String::with_capacity(translated.len() + 16);
    let mut i = 0;

    while i < translated.len() {
        let rest = &translated[i..];
        if rest.starts_with("[[") {
            let mut j = 2;
            let bytes = rest.as_bytes();
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            let num_start = j;
            while j < bytes.len() && bytes[j].is_ascii_digit() {
                j += 1;
            }
            let num_end = j;
            while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                j += 1;
            }
            if num_end > num_start && j + 1 < bytes.len() && &bytes[j..j + 2] == b"]]" {
                if let Ok(idx) = rest[num_start..num_end].parse::<usize>() {
                    if let Some(orig) = tokens.get(idx) {
                        out.push_str(orig);
                        i += j + 2;
                        continue;
                    }
                }
            }
        }
        let ch = rest.chars().next().unwrap();
        out.push(ch);
        i += ch.len_utf8();
    }

    out
}

pub fn translation_cache_path(data_root: &Path) -> PathBuf {
    data_root.join("shared").join("cache").join("i18n_vi.json")
}

pub fn load_translation_cache(data_root: &Path) -> BTreeMap<String, String> {
    let path = translation_cache_path(data_root);
    let Ok(raw) = std::fs::read_to_string(&path) else {
        return BTreeMap::new();
    };
    serde_json::from_str::<BTreeMap<String, String>>(&raw).unwrap_or_default()
}

pub fn save_translation_cache(
    data_root: &Path,
    cache: &BTreeMap<String, String>,
) -> AppResult<()> {
    let path = translation_cache_path(data_root);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_string_pretty(cache)?;
    std::fs::write(&tmp, json)?;
    if path.exists() {
        let _ = std::fs::remove_file(&path);
    }
    std::fs::rename(&tmp, &path)?;
    Ok(())
}

pub fn clear_translation_cache(data_root: &Path) -> AppResult<usize> {
    let path = translation_cache_path(data_root);
    if !path.exists() {
        return Ok(0);
    }
    let count = load_translation_cache(data_root).len();
    std::fs::remove_file(&path)?;
    Ok(count)
}

fn is_translatable_en_text(s: &str) -> bool {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        return false;
    }
    trimmed.chars().any(|c| c.is_ascii_alphabetic())
}

fn parse_lang_json(raw: &str) -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    let Ok(Value::Object(obj)) = serde_json::from_str::<Value>(raw) else {
        return map;
    };
    for (k, v) in obj {
        if k.starts_with("//") || k.starts_with("_comment") {
            continue;
        }
        if let Some(text) = v.as_str() {
            map.insert(k, text.to_string());
        }
    }
    map
}

#[derive(Default)]
struct NamespaceLangData {
    en_entries: BTreeMap<String, String>,
    vi_entries: BTreeMap<String, String>,
}

#[derive(Clone, PartialEq, Eq)]
enum FtbSnbtKind {
    QuestInline,
    LangEnUs { vi_output_path: PathBuf },
}

struct FtbQuestStringHit {
    line_index: usize,
    start_byte: usize,
    end_byte: usize,
    raw_value: String,
}

struct FtbQuestFileData {
    abs_path: PathBuf,
    kind: FtbSnbtKind,
    lines: Vec<String>,
    hits: Vec<FtbQuestStringHit>,
}

struct ExtractedInstanceData {
    mods_scanned: usize,
    kubejs_keys: usize,
    namespaces: BTreeMap<String, NamespaceLangData>,
    ftb_files: Vec<FtbQuestFileData>,
}

fn parse_jar_lang_entry_path(entry_name: &str) -> Option<(String, bool, bool)> {
    // Expected: assets/<namespace>/lang/<en_us|vi_vn>.<json|lang>
    let normalized = entry_name.replace('\\', "/");
    let mut parts = normalized.split('/');
    let first = parts.next()?;
    if first != "assets" {
        return None;
    }
    let ns = parts.next()?.trim();
    if ns.is_empty() {
        return None;
    }
    let third = parts.next()?;
    if third != "lang" {
        return None;
    }
    let file_name = parts.next()?;
    if parts.next().is_some() {
        return None;
    }
    let lower = file_name.to_ascii_lowercase();
    match lower.as_str() {
        "en_us.json" => Some((ns.to_string(), true, true)),
        "en_us.lang" => Some((ns.to_string(), true, false)),
        "vi_vn.json" => Some((ns.to_string(), false, true)),
        "vi_vn.lang" => Some((ns.to_string(), false, false)),
        _ => None,
    }
}

fn scan_kubejs_lang(
    mc_dir: &Path,
    namespaces: &mut BTreeMap<String, NamespaceLangData>,
) -> usize {
    let assets_dir = mc_dir.join("kubejs").join("assets");
    if !assets_dir.is_dir() {
        return 0;
    }
    let mut added_en = 0usize;
    let Ok(entries) = std::fs::read_dir(&assets_dir) else {
        return 0;
    };
    for entry in entries.flatten() {
        let ns_path = entry.path();
        if !ns_path.is_dir() {
            continue;
        }
        let Some(ns_name) = ns_path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        let lang_dir = ns_path.join("lang");
        if !lang_dir.is_dir() {
            continue;
        }
        let ns_data = namespaces.entry(ns_name.to_string()).or_default();
        for fname in ["en_us.json", "en_us.lang"] {
            let p = lang_dir.join(fname);
            if p.is_file() {
                if let Ok(raw) = std::fs::read_to_string(&p) {
                    let parsed = if fname.ends_with(".json") {
                        parse_lang_json(&raw)
                    } else {
                        parse_legacy_lang(&raw)
                    };
                    added_en += parsed.len();
                    ns_data.en_entries.extend(parsed);
                }
            }
        }
        for fname in ["vi_vn.json", "vi_vn.lang"] {
            let p = lang_dir.join(fname);
            if p.is_file() {
                if let Ok(raw) = std::fs::read_to_string(&p) {
                    let parsed = if fname.ends_with(".json") {
                        parse_lang_json(&raw)
                    } else {
                        parse_legacy_lang(&raw)
                    };
                    ns_data.vi_entries.extend(parsed);
                }
            }
        }
    }
    added_en
}

fn unescape_snbt_string(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut chars = raw.chars();
    while let Some(c) = chars.next() {
        if c == '\\' {
            match chars.next() {
                Some('"') => out.push('"'),
                Some('\\') => out.push('\\'),
                Some('n') => out.push('\n'),
                Some('t') => out.push('\t'),
                Some(other) => {
                    out.push('\\');
                    out.push(other);
                }
                None => out.push('\\'),
            }
        } else {
            out.push(c);
        }
    }
    out
}

fn escape_snbt_string(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 8);
    for c in s.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            '"' => out.push_str("\\\""),
            '\n' => out.push_str("\\n"),
            '\r' => {}
            _ => out.push(c),
        }
    }
    out
}

fn is_translatable_ftb_text(s: &str) -> bool {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        return false;
    }
    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        return false;
    }
    // Pure localization key or FTB directive token like {ftbquests.foo}, {image:...}, {@pagebreak}
    if trimmed.starts_with('{') && trimmed.ends_with('}') {
        if !trimmed.contains(char::is_whitespace)
            || trimmed.starts_with("{image:")
            || trimmed.starts_with("{@")
        {
            return false;
        }
    }
    // Pure Minecraft resource/tag ID like minecraft:diamond or #forge:ingots/iron
    if !trimmed.contains(char::is_whitespace) && trimmed.contains(':') {
        if trimmed
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '_' | '.' | ':' | '/' | '#' | '-'))
        {
            return false;
        }
    }
    is_translatable_en_text(trimmed)
}

fn find_snbt_quoted_spans(s: &str, base_offset: usize) -> Vec<(usize, usize, String)> {
    let mut spans = Vec::new();
    let bytes = s.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        // Stop at unquoted line comment
        if bytes[i] == b'#' || (bytes[i] == b'/' && bytes.get(i + 1) == Some(&b'/')) {
            break;
        }
        if bytes[i] == b'"' || bytes[i] == b'\'' {
            let quote = bytes[i];
            let span_start = base_offset + i;
            let content_start = i + 1;
            i += 1;
            let mut escaped = false;
            while i < bytes.len() {
                let b = bytes[i];
                if escaped {
                    escaped = false;
                    i += 1;
                } else if b == b'\\' {
                    escaped = true;
                    i += 1;
                } else if b == quote {
                    let raw_inner = &s[content_start..i];
                    let span_end = base_offset + i + 1;
                    spans.push((span_start, span_end, unescape_snbt_string(raw_inner)));
                    i += 1;
                    break;
                } else {
                    i += 1;
                }
            }
        } else {
            let ch = s[i..].chars().next().unwrap();
            i += ch.len_utf8();
        }
    }
    spans
}

fn split_snbt_key_value(line: &str) -> Option<(&str, &str, usize)> {
    let bytes = line.as_bytes();
    let mut i = 0;
    let mut in_quote: Option<u8> = None;
    let mut escaped = false;

    while i < bytes.len() {
        let b = bytes[i];
        if let Some(q) = in_quote {
            if escaped {
                escaped = false;
            } else if b == b'\\' {
                escaped = true;
            } else if b == q {
                in_quote = None;
            }
        } else {
            if b == b'#' || (b == b'/' && bytes.get(i + 1) == Some(&b'/')) {
                return None;
            }
            if b == b'"' || b == b'\'' {
                in_quote = Some(b);
            } else if b == b':' {
                let key_part = line[..i].trim();
                let after = &line[i + 1..];
                let leading_ws = after.len() - after.trim_start().len();
                let val_part = &after[leading_ws..];
                let val_offset = i + 1 + leading_ws;
                return Some((key_part, val_part, val_offset));
            }
        }
        let ch = line[i..].chars().next().unwrap();
        i += ch.len_utf8();
    }
    None
}

fn has_unquoted_close_bracket(s: &str) -> bool {
    let bytes = s.as_bytes();
    let mut i = 0;
    let mut in_quote: Option<u8> = None;
    let mut escaped = false;

    while i < bytes.len() {
        let b = bytes[i];
        if let Some(q) = in_quote {
            if escaped {
                escaped = false;
            } else if b == b'\\' {
                escaped = true;
            } else if b == q {
                in_quote = None;
            }
        } else {
            if b == b'#' || (b == b'/' && bytes.get(i + 1) == Some(&b'/')) {
                return false;
            }
            if b == b'"' || b == b'\'' {
                in_quote = Some(b);
            } else if b == b']' {
                return true;
            }
        }
        let ch = s[i..].chars().next().unwrap();
        i += ch.len_utf8();
    }
    false
}

fn parse_ftb_snbt_lines(lines: &[String], is_lang_file: bool) -> Vec<FtbQuestStringHit> {
    const INLINE_QUEST_KEYS: [&str; 7] = [
        "title",
        "subtitle",
        "quest_subtitle",
        "description",
        "quest_desc",
        "text",
        "hover",
    ];
    let mut hits = Vec::new();
    let mut in_translatable_array = false;

    for (idx, line) in lines.iter().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with("//") {
            continue;
        }

        if in_translatable_array {
            for (start_byte, end_byte, raw_value) in find_snbt_quoted_spans(line, 0) {
                if is_translatable_ftb_text(&raw_value) {
                    hits.push(FtbQuestStringHit {
                        line_index: idx,
                        start_byte,
                        end_byte,
                        raw_value,
                    });
                }
            }
            if has_unquoted_close_bracket(line) {
                in_translatable_array = false;
            }
            continue;
        }

        let Some((raw_key, val_str, val_offset)) = split_snbt_key_value(line) else {
            continue;
        };
        let key_clean = raw_key
            .trim()
            .trim_matches('"')
            .trim_matches('\'')
            .trim();
        if key_clean.is_empty() || key_clean.starts_with("//") || key_clean.starts_with('#') {
            continue;
        }

        let eligible = if is_lang_file {
            true
        } else {
            INLINE_QUEST_KEYS.contains(&key_clean)
        };
        if !eligible {
            continue;
        }

        if val_str.starts_with('[') {
            for (start_byte, end_byte, raw_value) in find_snbt_quoted_spans(val_str, val_offset) {
                if is_translatable_ftb_text(&raw_value) {
                    hits.push(FtbQuestStringHit {
                        line_index: idx,
                        start_byte,
                        end_byte,
                        raw_value,
                    });
                }
            }
            if !has_unquoted_close_bracket(val_str) {
                in_translatable_array = true;
            }
        } else if val_str.starts_with('"') || val_str.starts_with('\'') {
            if let Some((start_byte, end_byte, raw_value)) =
                find_snbt_quoted_spans(val_str, val_offset).into_iter().next()
            {
                if is_translatable_ftb_text(&raw_value) {
                    hits.push(FtbQuestStringHit {
                        line_index: idx,
                        start_byte,
                        end_byte,
                        raw_value,
                    });
                }
            }
        }
    }

    hits
}

fn apply_ftb_hits_to_lines(
    lines: &[String],
    hits: &[FtbQuestStringHit],
    cache: &BTreeMap<String, String>,
) -> (Vec<String>, usize) {
    let mut new_lines = lines.to_vec();
    let mut by_line: BTreeMap<usize, Vec<&FtbQuestStringHit>> = BTreeMap::new();
    for hit in hits {
        by_line.entry(hit.line_index).or_default().push(hit);
    }

    let mut translated_count = 0usize;
    for (line_idx, mut line_hits) in by_line {
        line_hits.sort_by(|a, b| b.start_byte.cmp(&a.start_byte));
        let line = &mut new_lines[line_idx];
        for hit in line_hits {
            if let Some(vi_text) = cache.get(&hit.raw_value) {
                if hit.end_byte <= line.len()
                    && line.is_char_boundary(hit.start_byte)
                    && line.is_char_boundary(hit.end_byte)
                {
                    let replacement = format!("\"{}\"", escape_snbt_string(vi_text));
                    line.replace_range(hit.start_byte..hit.end_byte, &replacement);
                    translated_count += 1;
                }
            }
        }
    }

    (new_lines, translated_count)
}

fn collect_snbt_files_recursive(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_snbt_files_recursive(&path, out);
        } else if path
            .extension()
            .and_then(|s| s.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case("snbt"))
        {
            out.push(path);
        }
    }
}

fn classify_ftb_snbt_file(root: &Path, path: &Path) -> Option<FtbSnbtKind> {
    let rel = path
        .strip_prefix(root)
        .ok()?
        .to_string_lossy()
        .replace('\\', "/");
    let lower = rel.to_ascii_lowercase();
    if lower == "lang/en_us.snbt" {
        return Some(FtbSnbtKind::LangEnUs {
            vi_output_path: root.join("lang").join("vi_vn.snbt"),
        });
    }
    if lower.starts_with("lang/en_us/") {
        let suffix = &rel["lang/en_us/".len()..];
        let mut vi_path = root.join("lang").join("vi_vn");
        for seg in suffix.split('/') {
            if !seg.is_empty() {
                vi_path.push(seg);
            }
        }
        return Some(FtbSnbtKind::LangEnUs {
            vi_output_path: vi_path,
        });
    }
    if lower.starts_with("lang/") {
        // Ignore existing non-en_us translation files (e.g. vi_vn.snbt, zh_cn.snbt)
        return None;
    }
    Some(FtbSnbtKind::QuestInline)
}

fn scan_ftb_quests(mc_dir: &Path) -> Vec<FtbQuestFileData> {
    let roots = [
        mc_dir.join("config").join("ftbquests").join("quests"),
        mc_dir.join("defaultconfigs").join("ftbquests").join("quests"),
    ];

    let mut result = Vec::new();
    for quests_dir in roots {
        if !quests_dir.is_dir() {
            continue;
        }
        let mut paths = Vec::new();
        collect_snbt_files_recursive(&quests_dir, &mut paths);
        paths.sort();

        for path in paths {
            let Some(kind) = classify_ftb_snbt_file(&quests_dir, &path) else {
                continue;
            };
            let Ok(raw) = std::fs::read_to_string(&path) else {
                continue;
            };
            let lines: Vec<String> = raw.lines().map(|l| l.to_string()).collect();
            let is_lang_file = matches!(kind, FtbSnbtKind::LangEnUs { .. });
            let hits = parse_ftb_snbt_lines(&lines, is_lang_file);
            if !hits.is_empty() {
                result.push(FtbQuestFileData {
                    abs_path: path,
                    kind,
                    lines,
                    hits,
                });
            }
        }
    }
    result
}

fn extract_instance_translatables(
    instance_dir: &Path,
    options: &TranslateInstanceOptions,
) -> ExtractedInstanceData {
    let mc_dir = instance_dir.join(".minecraft");
    let mods_dir = mc_dir.join("mods");
    let mut namespaces: BTreeMap<String, NamespaceLangData> = BTreeMap::new();
    let mut mods_scanned = 0usize;

    if mods_dir.is_dir() {
        if let Ok(entries) = std::fs::read_dir(&mods_dir) {
            let mut jar_paths: Vec<PathBuf> = entries
                .flatten()
                .map(|e| e.path())
                .filter(|p| {
                    p.is_file()
                        && p.file_name()
                            .and_then(|s| s.to_str())
                            .is_some_and(|n| {
                                let lower = n.to_ascii_lowercase();
                                lower.ends_with(".jar") && !lower.ends_with(".disabled")
                            })
                })
                .collect();
            jar_paths.sort();

            for jar_path in jar_paths {
                mods_scanned += 1;
                let Ok(file) = File::open(&jar_path) else {
                    continue;
                };
                let Ok(mut archive) = ZipArchive::new(file) else {
                    continue;
                };
                for idx in 0..archive.len() {
                    let Ok(mut entry) = archive.by_index(idx) else {
                        continue;
                    };
                    if entry.is_dir() {
                        continue;
                    }
                    let Some((ns, is_en, is_json)) = parse_jar_lang_entry_path(entry.name()) else {
                        continue;
                    };
                    let mut buf = String::new();
                    if entry.read_to_string(&mut buf).is_err() {
                        continue;
                    }
                    let parsed = if is_json {
                        parse_lang_json(&buf)
                    } else {
                        parse_legacy_lang(&buf)
                    };
                    let ns_data = namespaces.entry(ns).or_default();
                    if is_en {
                        ns_data.en_entries.extend(parsed);
                    } else {
                        ns_data.vi_entries.extend(parsed);
                    }
                }
            }
        }
    }

    let kubejs_keys = if options.include_kubejs {
        scan_kubejs_lang(&mc_dir, &mut namespaces)
    } else {
        0
    };

    let ftb_files = scan_ftb_quests(&mc_dir);

    ExtractedInstanceData {
        mods_scanned,
        kubejs_keys,
        namespaces,
        ftb_files,
    }
}

fn compute_scan_counts(
    extracted: &ExtractedInstanceData,
    cache: &BTreeMap<String, String>,
    options: &TranslateInstanceOptions,
) -> (usize, usize, usize, BTreeSet<String>) {
    let mut total_en_keys = 0usize;
    let mut already_vi_keys = 0usize;
    let mut cached_keys = 0usize;
    let mut missing_unique = BTreeSet::new();

    for ns_data in extracted.namespaces.values() {
        for (key, en_val) in &ns_data.en_entries {
            if !is_translatable_en_text(en_val) {
                continue;
            }
            total_en_keys += 1;
            if !options.overwrite_existing_vi && ns_data.vi_entries.contains_key(key) {
                already_vi_keys += 1;
                continue;
            }
            if cache.contains_key(en_val) {
                cached_keys += 1;
            } else {
                missing_unique.insert(en_val.clone());
            }
        }
    }

    if options.include_ftb_quests {
        for f in &extracted.ftb_files {
            for hit in &f.hits {
                if cache.contains_key(&hit.raw_value) {
                    cached_keys += 1;
                } else {
                    missing_unique.insert(hit.raw_value.clone());
                }
            }
        }
    }

    (total_en_keys, already_vi_keys, cached_keys, missing_unique)
}

pub fn scan_instance_translatables(
    instance_dir: &Path,
    data_root: &Path,
    options: &TranslateInstanceOptions,
) -> AppResult<TranslateScanSummary> {
    let extracted = extract_instance_translatables(instance_dir, options);
    let cache = load_translation_cache(data_root);
    let (total_en_keys, already_vi_keys, cached_keys, missing_unique) =
        compute_scan_counts(&extracted, &cache, options);

    let pack_file_name = sanitize_pack_file_name(&options.pack_name);
    let pack_path = instance_dir
        .join(".minecraft")
        .join("resourcepacks")
        .join(&pack_file_name);
    let ftb_quest_strings: usize = extracted.ftb_files.iter().map(|f| f.hits.len()).sum();

    Ok(TranslateScanSummary {
        mods_scanned: extracted.mods_scanned,
        namespaces_found: extracted.namespaces.len(),
        total_en_keys,
        already_vi_keys,
        cached_keys,
        missing_unique_strings: missing_unique.len(),
        kubejs_keys: extracted.kubejs_keys,
        ftb_quest_files: extracted.ftb_files.len(),
        ftb_quest_strings,
        existing_pack_present: pack_path.is_file(),
        existing_pack_path: pack_path.to_string_lossy().to_string(),
    })
}

struct BingTokenCache {
    token: Option<String>,
    fetched_at: Option<Instant>,
}

impl BingTokenCache {
    fn new() -> Self {
        Self {
            token: None,
            fetched_at: None,
        }
    }

    async fn get_token(&mut self, client: &reqwest::Client) -> Result<String, String> {
        if let (Some(tok), Some(at)) = (&self.token, self.fetched_at) {
            if at.elapsed() < Duration::from_secs(420) {
                return Ok(tok.clone());
            }
        }
        let resp = client
            .get(BING_AUTH_URL)
            .header("User-Agent", EDGE_USER_AGENT)
            .timeout(Duration::from_secs(15))
            .send()
            .await
            .map_err(|e| format!("Bing auth request failed: {}", e))?;
        if !resp.status().is_success() {
            return Err(format!("Bing auth returned HTTP {}", resp.status()));
        }
        let tok = resp
            .text()
            .await
            .map_err(|e| format!("Failed reading Bing auth token: {}", e))?
            .trim()
            .to_string();
        if tok.is_empty() {
            return Err("Bing auth returned empty token".to_string());
        }
        self.token = Some(tok.clone());
        self.fetched_at = Some(Instant::now());
        Ok(tok)
    }
}

async fn translate_batch_bing_edge(
    client: &reqwest::Client,
    token_cache: &mut BingTokenCache,
    texts: &[String],
) -> Result<Vec<String>, String> {
    if texts.is_empty() {
        return Ok(Vec::new());
    }
    let token = token_cache.get_token(client).await?;
    let body: Vec<Value> = texts
        .iter()
        .map(|t| serde_json::json!({ "Text": t }))
        .collect();

    let resp = client
        .post(BING_TRANSLATE_URL)
        .header("User-Agent", EDGE_USER_AGENT)
        .header("Authorization", format!("Bearer {}", token))
        .header("Content-Type", "application/json")
        .timeout(Duration::from_secs(25))
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Bing translate request failed: {}", e))?;

    if resp.status().as_u16() == 401 || resp.status().as_u16() == 403 {
        token_cache.token = None;
        token_cache.fetched_at = None;
        return Err(format!("Bing token rejected (HTTP {})", resp.status()));
    }
    if !resp.status().is_success() {
        return Err(format!("Bing translate returned HTTP {}", resp.status()));
    }

    let parsed: Vec<Value> = resp
        .json()
        .await
        .map_err(|e| format!("Bing response JSON parse error: {}", e))?;
    if parsed.len() != texts.len() {
        return Err(format!(
            "Bing batch size mismatch: expected {}, got {}",
            texts.len(),
            parsed.len()
        ));
    }

    let mut out = Vec::with_capacity(texts.len());
    for item in parsed {
        let text = item
            .get("translations")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|t| t.get("text"))
            .and_then(|s| s.as_str())
            .ok_or_else(|| "Bing response missing translation text".to_string())?;
        out.push(text.to_string());
    }
    Ok(out)
}

async fn translate_single_google_gtx(
    client: &reqwest::Client,
    text: &str,
) -> Result<String, String> {
    let url = format!("{}{}", GOOGLE_GTX_URL, percent_encode(text));
    let resp = client
        .get(&url)
        .header("User-Agent", EDGE_USER_AGENT)
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| format!("Google GTX failed: {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("Google GTX returned HTTP {}", resp.status()));
    }
    let val: Value = resp
        .json()
        .await
        .map_err(|e| format!("Google GTX JSON parse error: {}", e))?;
    let segments = val
        .get(0)
        .and_then(|v| v.as_array())
        .ok_or_else(|| "Google GTX invalid response shape".to_string())?;
    let mut joined = String::new();
    for seg in segments {
        if let Some(piece) = seg.get(0).and_then(|s| s.as_str()) {
            joined.push_str(piece);
        }
    }
    Ok(joined)
}

async fn translate_batch_google_gtx(
    client: &reqwest::Client,
    texts: &[String],
) -> Result<Vec<String>, String> {
    if texts.is_empty() {
        return Ok(Vec::new());
    }
    const DELIM: &str = "\n<<<MCSEP>>>\n";
    let mut results = Vec::with_capacity(texts.len());
    let mut chunk_start = 0usize;

    while chunk_start < texts.len() {
        let mut chunk_end = chunk_start;
        let mut joined = String::new();
        while chunk_end < texts.len() {
            let candidate = if chunk_end == chunk_start {
                texts[chunk_end].clone()
            } else {
                format!("{}{}{}", joined, DELIM, texts[chunk_end])
            };
            if chunk_end > chunk_start && percent_encode(&candidate).len() > 3400 {
                break;
            }
            joined = candidate;
            chunk_end += 1;
        }

        let chunk_slice = &texts[chunk_start..chunk_end];
        let translated_joined = translate_single_google_gtx(client, &joined).await?;
        let parts: Vec<String> = translated_joined
            .split("<<<MCSEP>>>")
            .map(|p| p.trim().to_string())
            .collect();

        if parts.len() == chunk_slice.len() {
            results.extend(parts);
        } else {
            // Count mismatch fallback: translate chunk items individually
            for item in chunk_slice {
                let single = translate_single_google_gtx(client, item).await?;
                results.push(single);
            }
        }
        chunk_start = chunk_end;
    }

    Ok(results)
}

async fn translate_batch_lingva(
    client: &reqwest::Client,
    texts: &[String],
    mirror_cursor: &mut usize,
) -> Result<Vec<String>, String> {
    let mut out = Vec::with_capacity(texts.len());
    for text in texts {
        let encoded = percent_encode(text);
        let mut translated: Option<String> = None;
        let mut last_err = String::new();

        for attempt in 0..LINGVA_MIRRORS.len() {
            let mirror = LINGVA_MIRRORS[(*mirror_cursor + attempt) % LINGVA_MIRRORS.len()];
            let url = format!("{}/api/v1/en/vi/{}", mirror, encoded);
            match client
                .get(&url)
                .header("User-Agent", EDGE_USER_AGENT)
                .timeout(Duration::from_secs(15))
                .send()
                .await
            {
                Ok(resp) if resp.status().is_success() => {
                    if let Ok(val) = resp.json::<Value>().await {
                        if let Some(tr) = val.get("translation").and_then(|s| s.as_str()) {
                            *mirror_cursor = (*mirror_cursor + attempt + 1) % LINGVA_MIRRORS.len();
                            translated = Some(tr.to_string());
                            break;
                        }
                    }
                    last_err = format!("Lingva {} invalid JSON", mirror);
                }
                Ok(resp) => {
                    last_err = format!("Lingva {} returned HTTP {}", mirror, resp.status());
                }
                Err(e) => {
                    last_err = format!("Lingva {} error: {}", mirror, e);
                }
            }
        }

        match translated {
            Some(tr) => out.push(tr),
            None => return Err(last_err),
        }
    }
    Ok(out)
}

fn build_batches(items: &[String], max_items: usize, max_chars: usize) -> Vec<(usize, usize)> {
    let mut ranges = Vec::new();
    let mut start = 0usize;
    while start < items.len() {
        let mut end = start;
        let mut chars = 0usize;
        while end < items.len() && (end - start) < max_items {
            let len = items[end].len();
            if end > start && chars + len > max_chars {
                break;
            }
            chars += len;
            end += 1;
        }
        ranges.push((start, end));
        start = end;
    }
    ranges
}

fn emit_progress(
    app: &AppHandle,
    instance_id: &str,
    stage: &str,
    provider: &str,
    completed: usize,
    total: usize,
    message: String,
) {
    let percent = if total == 0 {
        100.0
    } else {
        ((completed as f32 / total as f32) * 100.0).min(100.0)
    };
    let _ = app.emit(
        "translate-progress",
        TranslateProgressPayload {
            instance_id: instance_id.to_string(),
            stage: stage.to_string(),
            provider: provider.to_string(),
            completed,
            total,
            percent,
            message,
        },
    );
}

fn create_ftb_quests_backup(
    instance_dir: &Path,
    mc_dir: &Path,
    files: &[&FtbQuestFileData],
) -> AppResult<String> {
    let backups_dir = instance_dir.join("backups");
    std::fs::create_dir_all(&backups_dir)?;
    let stamp = Local::now().format("%Y%m%d_%H%M%S");
    let backup_path = backups_dir.join(format!("ftbquests_backup_{}.zip", stamp));
    let file = File::create(&backup_path)?;
    let mut writer = ZipWriter::new(file);
    let zip_opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    for qf in files {
        let entry_name = qf
            .abs_path
            .strip_prefix(mc_dir)
            .unwrap_or(&qf.abs_path)
            .to_string_lossy()
            .replace('\\', "/");
        writer.start_file(&entry_name, zip_opts)?;
        let content = std::fs::read(&qf.abs_path)?;
        writer.write_all(&content)?;
    }
    writer.finish()?;
    Ok(backup_path.to_string_lossy().to_string())
}

pub fn update_options_for_translation_pack(
    options_path: &Path,
    pack_file_name: &str,
    auto_enable_pack: bool,
    set_lang_vi: bool,
) -> AppResult<bool> {
    if !auto_enable_pack && !set_lang_vi {
        return Ok(false);
    }
    if let Some(parent) = options_path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let raw = if options_path.is_file() {
        std::fs::read_to_string(options_path)?
    } else {
        String::new()
    };

    let mut lines: Vec<String> = raw.lines().map(|l| l.to_string()).collect();
    let mut changed = false;

    if auto_enable_pack {
        let pack_token = format!("\"file/{}\"", pack_file_name);
        if let Some(rp_line) = lines.iter_mut().find(|l| l.starts_with("resourcePacks:")) {
            if !rp_line.contains(&pack_token) {
                if let Some(close_idx) = rp_line.rfind(']') {
                    let prefix = rp_line[..close_idx].trim_end();
                    let sep = if prefix.ends_with('[') { "" } else { "," };
                    *rp_line = format!("{}{}{}]", prefix, sep, pack_token);
                } else {
                    *rp_line = format!("resourcePacks:[\"vanilla\",{}]", pack_token);
                }
                changed = true;
            }
        } else {
            lines.push(format!("resourcePacks:[\"vanilla\",{}]", pack_token));
            changed = true;
        }
    }

    if set_lang_vi {
        if let Some(lang_line) = lines.iter_mut().find(|l| l.starts_with("lang:")) {
            if lang_line.trim() != "lang:vi_vn" {
                *lang_line = "lang:vi_vn".to_string();
                changed = true;
            }
        } else {
            lines.push("lang:vi_vn".to_string());
            changed = true;
        }
    }

    if changed || !options_path.is_file() {
        let mut out = lines.join("\n");
        if !out.is_empty() && !out.ends_with('\n') {
            out.push('\n');
        }
        let tmp = options_path.with_extension("txt.tmp");
        std::fs::write(&tmp, out)?;
        if options_path.exists() {
            let _ = std::fs::remove_file(options_path);
        }
        std::fs::rename(&tmp, options_path)?;
        return Ok(true);
    }

    Ok(false)
}

pub async fn translate_instance_mods(
    app: &AppHandle,
    instance_id: &str,
    instance_dir: &Path,
    data_root: &Path,
    mc_version: &str,
    options: &TranslateInstanceOptions,
) -> AppResult<TranslateInstanceResult> {
    emit_progress(
        app,
        instance_id,
        "scanning",
        "none",
        0,
        1,
        "Đang quét các mod JAR, KubeJS và tệp ngôn ngữ gốc...".to_string(),
    );

    let extracted = extract_instance_translatables(instance_dir, options);
    let mut cache = load_translation_cache(data_root);
    let (_total_en, _already_vi, _cached_hits, missing_set) =
        compute_scan_counts(&extracted, &cache, options);

    let missing_list: Vec<String> = missing_set.into_iter().collect();
    let total_missing = missing_list.len();
    let mut provider_usage: BTreeMap<String, usize> = BTreeMap::new();
    let mut warnings: Vec<String> = Vec::new();
    let mut keys_fetched_online = 0usize;

    if total_missing > 0 {
        let client = shared_http_client();
        let mut bing_token = BingTokenCache::new();
        let mut lingva_cursor = 0usize;
        let batches = build_batches(&missing_list, 35, 3200);
        let mut completed = 0usize;

        for (batch_idx, (start, end)) in batches.iter().enumerate() {
            let slice = &missing_list[*start..*end];
            let mut masked_inputs = Vec::with_capacity(slice.len());
            let mut token_lists = Vec::with_capacity(slice.len());

            for orig in slice {
                let (masked, tokens) = mask_placeholders(orig);
                masked_inputs.push(masked);
                token_lists.push(tokens);
            }

            let (provider_name, translated_masked) = match options.engine {
                TranslateEngineMode::BingEdgeOnly => {
                    match translate_batch_bing_edge(client, &mut bing_token, &masked_inputs).await {
                        Ok(res) => ("bing_edge", res),
                        Err(e) => {
                            warnings.push(format!(
                                "Batch {} Bing/Edge lỗi ({}); giữ nguyên tiếng Anh.",
                                batch_idx + 1,
                                e
                            ));
                            ("none", masked_inputs.clone())
                        }
                    }
                }
                TranslateEngineMode::GoogleGtxOnly => {
                    match translate_batch_google_gtx(client, &masked_inputs).await {
                        Ok(res) => ("google_gtx", res),
                        Err(e) => {
                            warnings.push(format!(
                                "Batch {} Google GTX lỗi ({}); giữ nguyên tiếng Anh.",
                                batch_idx + 1,
                                e
                            ));
                            ("none", masked_inputs.clone())
                        }
                    }
                }
                TranslateEngineMode::AutoFreePool => {
                    match translate_batch_bing_edge(client, &mut bing_token, &masked_inputs).await {
                        Ok(res) => ("bing_edge", res),
                        Err(bing_err) => {
                            match translate_batch_google_gtx(client, &masked_inputs).await {
                                Ok(res) => ("google_gtx", res),
                                Err(gtx_err) => {
                                    match translate_batch_lingva(
                                        client,
                                        &masked_inputs,
                                        &mut lingva_cursor,
                                    )
                                    .await
                                    {
                                        Ok(res) => ("lingva", res),
                                        Err(lingva_err) => {
                                            warnings.push(format!(
                                                "Batch {} tất cả provider lỗi (Bing: {}; GTX: {}; Lingva: {}).",
                                                batch_idx + 1,
                                                bing_err,
                                                gtx_err,
                                                lingva_err
                                            ));
                                            ("none", masked_inputs.clone())
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            };

            if provider_name != "none" {
                *provider_usage
                    .entry(provider_name.to_string())
                    .or_insert(0) += slice.len();
                for ((orig, raw_tr), tokens) in slice
                    .iter()
                    .zip(translated_masked.into_iter())
                    .zip(token_lists.iter())
                {
                    let final_vi = unmask_placeholders(&raw_tr, tokens);
                    if !final_vi.trim().is_empty() {
                        cache.insert(orig.clone(), final_vi);
                        keys_fetched_online += 1;
                    }
                }
            }

            completed += slice.len();
            if (batch_idx + 1) % 5 == 0 {
                let _ = save_translation_cache(data_root, &cache);
            }
            emit_progress(
                app,
                instance_id,
                "translating",
                provider_name,
                completed,
                total_missing,
                format!(
                    "Đã dịch {}/{} chuỗi mới ({})",
                    completed, total_missing, provider_name
                ),
            );
        }

        if let Err(e) = save_translation_cache(data_root, &cache) {
            warnings.push(format!("Không thể lưu cache dịch: {}", e));
        }
    }

    // Build Resource Pack ZIP
    emit_progress(
        app,
        instance_id,
        "packaging",
        "cache",
        0,
        1,
        "Đang đóng gói Resource Pack tiếng Việt...".to_string(),
    );

    let pack_file_name = sanitize_pack_file_name(&options.pack_name);
    let rp_dir = instance_dir.join(".minecraft").join("resourcepacks");
    std::fs::create_dir_all(&rp_dir)?;
    let pack_path = rp_dir.join(&pack_file_name);
    let pack_format = pack_format_for_mc_version(mc_version);

    let mut keys_translated = 0usize;
    let mut keys_from_cache = 0usize;
    let mut keys_skipped_existing_vi = 0usize;
    let mut namespaces_written = 0usize;

    let mut per_namespace_vi: BTreeMap<String, BTreeMap<String, String>> = BTreeMap::new();
    let online_set: HashMap<&String, ()> = missing_list.iter().map(|s| (s, ())).collect();

    for (ns, ns_data) in &extracted.namespaces {
        let mut out_map: BTreeMap<String, String> = BTreeMap::new();
        for (key, en_val) in &ns_data.en_entries {
            if !is_translatable_en_text(en_val) {
                continue;
            }
            if !options.overwrite_existing_vi {
                if let Some(existing_vi) = ns_data.vi_entries.get(key) {
                    out_map.insert(key.clone(), existing_vi.clone());
                    keys_skipped_existing_vi += 1;
                    continue;
                }
            }
            if let Some(vi_text) = cache.get(en_val) {
                out_map.insert(key.clone(), vi_text.clone());
                keys_translated += 1;
                if !online_set.contains_key(en_val) {
                    keys_from_cache += 1;
                }
            }
        }
        if !out_map.is_empty() {
            namespaces_written += 1;
            per_namespace_vi.insert(ns.clone(), out_map);
        }
    }

    if keys_from_cache > 0 {
        *provider_usage.entry("cache".to_string()).or_insert(0) += keys_from_cache;
    }

    {
        let file = File::create(&pack_path)?;
        let mut writer = ZipWriter::new(file);
        let zip_opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

        let mcmeta = if pack_format >= 15 {
            serde_json::json!({
                "pack": {
                    "pack_format": pack_format,
                    "supported_formats": {
                        "min_inclusive": 15,
                        "max_inclusive": 99
                    },
                    "description": "Auto Vietnamese Mods (vi_vn) - Aetherium Launcher"
                }
            })
        } else {
            serde_json::json!({
                "pack": {
                    "pack_format": pack_format,
                    "description": "Auto Vietnamese Mods (vi_vn) - Aetherium Launcher"
                }
            })
        };

        writer.start_file("pack.mcmeta", zip_opts)?;
        writer.write_all(serde_json::to_string_pretty(&mcmeta)?.as_bytes())?;

        for (ns, entries) in &per_namespace_vi {
            let json_path = format!("assets/{}/lang/vi_vn.json", ns);
            writer.start_file(&json_path, zip_opts)?;
            writer.write_all(serde_json::to_string_pretty(entries)?.as_bytes())?;

            if pack_format <= 3 {
                let lang_path = format!("assets/{}/lang/vi_vn.lang", ns);
                writer.start_file(&lang_path, zip_opts)?;
                writer.write_all(format_legacy_lang(entries).as_bytes())?;
            }
        }
        writer.finish()?;
    }

    // Optional FTB Quests translation + backup
    let mut ftb_quest_files_updated = 0usize;
    let mut ftb_quest_strings_translated = 0usize;
    let mut ftb_backup_path: Option<String> = None;

    if options.include_ftb_quests && !extracted.ftb_files.is_empty() {
        emit_progress(
            app,
            instance_id,
            "ftb_quests",
            "cache",
            0,
            extracted.ftb_files.len(),
            "Đang sao lưu và Việt hóa FTB Quests (.snbt)...".to_string(),
        );
        let mc_dir = instance_dir.join(".minecraft");
        let inline_files: Vec<&FtbQuestFileData> = extracted
            .ftb_files
            .iter()
            .filter(|f| matches!(f.kind, FtbSnbtKind::QuestInline))
            .collect();

        if !inline_files.is_empty() {
            match create_ftb_quests_backup(instance_dir, &mc_dir, &inline_files) {
                Ok(bpath) => ftb_backup_path = Some(bpath),
                Err(e) => {
                    return Err(AppError::from(format!(
                        "Không thể sao lưu FTB Quests trước khi sửa: {}",
                        e
                    )));
                }
            }
        }

        for qf in &extracted.ftb_files {
            let (new_lines, hit_count) = apply_ftb_hits_to_lines(&qf.lines, &qf.hits, &cache);
            if hit_count == 0 {
                continue;
            }
            let mut out = new_lines.join("\n");
            out.push('\n');

            match &qf.kind {
                FtbSnbtKind::QuestInline => {
                    std::fs::write(&qf.abs_path, out)?;
                    ftb_quest_strings_translated += hit_count;
                    ftb_quest_files_updated += 1;
                }
                FtbSnbtKind::LangEnUs { vi_output_path } => {
                    if let Some(parent) = vi_output_path.parent() {
                        std::fs::create_dir_all(parent)?;
                    }
                    std::fs::write(vi_output_path, out)?;
                    ftb_quest_strings_translated += hit_count;
                    ftb_quest_files_updated += 1;
                }
            }
        }
    }

    let options_path = instance_dir.join(".minecraft").join("options.txt");
    let options_updated = update_options_for_translation_pack(
        &options_path,
        &pack_file_name,
        options.auto_enable_pack,
        options.set_game_lang_vi,
    )?;

    emit_progress(
        app,
        instance_id,
        "done",
        "cache",
        1,
        1,
        format!(
            "Hoàn tất Việt hóa {} key trong {} namespace!",
            keys_translated, namespaces_written
        ),
    );

    Ok(TranslateInstanceResult {
        pack_path: pack_path.to_string_lossy().to_string(),
        pack_file_name,
        pack_format,
        mods_processed: extracted.mods_scanned,
        namespaces_written,
        keys_translated,
        keys_from_cache,
        keys_fetched_online,
        keys_skipped_existing_vi,
        ftb_quest_files_updated,
        ftb_quest_strings_translated,
        ftb_backup_path,
        options_updated,
        provider_usage,
        warnings,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("aetherium_translate_test_{}_{}", label, nanos));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn test_mask_and_unmask_placeholders_and_glossary() {
        let original = "§aDeals %1$s damage in %s using Redstone\nCost: {cost} <aqua>NBT</aqua> 100%%";
        let (masked, tokens) = mask_placeholders(original);

        assert!(!masked.contains("§a"));
        assert!(!masked.contains("%1$s"));
        assert!(!masked.contains("%s"));
        assert!(!masked.contains("Redstone"));
        assert!(!masked.contains("{cost}"));
        assert!(!masked.contains("<aqua>"));
        assert!(!masked.contains("NBT"));
        assert!(!masked.contains("100%%") || !masked.contains("%%"));

        // Simulate translator adding whitespace inside token brackets
        let mutated = masked.replace("[[0]]", "[[ 0 ]]");
        let restored = unmask_placeholders(&mutated, &tokens);
        assert_eq!(restored, original);
    }

    #[test]
    fn test_pack_format_mapping_and_legacy_lang_parser() {
        assert_eq!(pack_format_for_mc_version("1.21.4"), 46);
        assert_eq!(pack_format_for_mc_version("1.21.1"), 34);
        assert_eq!(pack_format_for_mc_version("1.20.1"), 15);
        assert_eq!(pack_format_for_mc_version("1.19.2"), 9);
        assert_eq!(pack_format_for_mc_version("1.18.2"), 8);
        assert_eq!(pack_format_for_mc_version("1.16.5"), 6);
        assert_eq!(pack_format_for_mc_version("1.12.2"), 3);

        let lang_raw = "\n# comment line\nitem.demo.sword.name=Demo Sword\n// another\ntile.demo.ore.name=Demo Ore=Extra\n";
        let parsed = parse_legacy_lang(lang_raw);
        assert_eq!(parsed.get("item.demo.sword.name").map(String::as_str), Some("Demo Sword"));
        assert_eq!(parsed.get("tile.demo.ore.name").map(String::as_str), Some("Demo Ore=Extra"));
        assert_eq!(parsed.len(), 2);
    }

    #[test]
    fn test_update_options_txt_enables_pack_and_lang() {
        let dir = unique_temp_dir("options");
        let options_path = dir.join("options.txt");
        std::fs::write(
            &options_path,
            "fov:0.5\nresourcePacks:[\"vanilla\",\"mod_resources\"]\nlang:en_us\n",
        )
        .unwrap();

        let changed = update_options_for_translation_pack(
            &options_path,
            "Auto_Vietnamese_Mods.zip",
            true,
            true,
        )
        .unwrap();
        assert!(changed);

        let updated = std::fs::read_to_string(&options_path).unwrap();
        assert!(updated.contains("resourcePacks:[\"vanilla\",\"mod_resources\",\"file/Auto_Vietnamese_Mods.zip\"]"));
        assert!(updated.contains("lang:vi_vn"));

        // Second invocation should be idempotent
        let changed_again = update_options_for_translation_pack(
            &options_path,
            "Auto_Vietnamese_Mods.zip",
            true,
            true,
        )
        .unwrap();
        assert!(!changed_again);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_scan_synthetic_jar_skips_existing_vi() {
        let dir = unique_temp_dir("jar_scan");
        let inst_dir = dir.join("instance");
        let data_root = dir.join("data");
        let mods_dir = inst_dir.join(".minecraft").join("mods");
        std::fs::create_dir_all(&mods_dir).unwrap();
        std::fs::create_dir_all(&data_root).unwrap();

        let jar_path = mods_dir.join("test_mod.jar");
        {
            let file = File::create(&jar_path).unwrap();
            let mut writer = ZipWriter::new(file);
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            writer.start_file("assets/testmod/lang/en_us.json", opts).unwrap();
            writer
                .write_all(
                    br#"{"item.testmod.a":"Alpha Sword","item.testmod.b":"Beta Shield","item.testmod.c":"123"}"#,
                )
                .unwrap();
            writer.start_file("assets/testmod/lang/vi_vn.json", opts).unwrap();
            writer
                .write_all(br#"{"item.testmod.a":"Kiem Alpha"}"#)
                .unwrap();
            writer.finish().unwrap();
        }

        let opts = TranslateInstanceOptions::default();
        let summary = scan_instance_translatables(&inst_dir, &data_root, &opts).unwrap();
        assert_eq!(summary.mods_scanned, 1);
        assert_eq!(summary.namespaces_found, 1);
        assert_eq!(summary.total_en_keys, 2); // "123" ignored as non-alphabetic
        assert_eq!(summary.already_vi_keys, 1);
        assert_eq!(summary.missing_unique_strings, 1);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_mask_ftb_ampersand_color_codes() {
        let input = "&6&lGetting Started&#FFAA00 Today! R&D is fine, D&D too.";
        let (masked, tokens) = mask_placeholders(input);

        assert!(!masked.contains("&6"));
        assert!(!masked.contains("&l"));
        assert!(!masked.contains("&#FFAA00"));
        assert!(masked.contains("R&D"));
        assert!(masked.contains("D&D"));
        assert_eq!(unmask_placeholders(&masked, &tokens), input);
    }

    #[test]
    fn test_ftb_quests_inline_multiline_description_and_single_quotes() {
        let dir = unique_temp_dir("ftb_inline");
        let inst_dir = dir.join("instance");
        let data_root = dir.join("data");
        let chap_dir = inst_dir
            .join(".minecraft")
            .join("config")
            .join("ftbquests")
            .join("quests")
            .join("chapters");
        std::fs::create_dir_all(&chap_dir).unwrap();
        std::fs::create_dir_all(&data_root).unwrap();

        let chapter_snbt = chap_dir.join("intro.snbt");
        let content = concat!(
            "{\n",
            "  title: \"&aChapter One\"\n",
            "  subtitle: ['Single quote subtitle']\n",
            "  description: [\n",
            "    \"Welcome to the pack!\"\n",
            "    \"{image:kubejs:textures/banner.png width:100 height:50}\"\n",
            "    \"{@pagebreak}\"\n",
            "    \"minecraft:diamond\"\n",
            "    \"Craft your first wooden pickaxe.\"\n",
            "  ]\n",
            "  tasks: [{\n",
            "    title: \"Collect Logs\"\n",
            "    item: \"minecraft:oak_log\"\n",
            "  }]\n",
            "}\n"
        );
        std::fs::write(&chapter_snbt, content).unwrap();

        let opts = TranslateInstanceOptions::default();
        let summary = scan_instance_translatables(&inst_dir, &data_root, &opts).unwrap();
        assert_eq!(summary.ftb_quest_files, 1);
        assert_eq!(summary.ftb_quest_strings, 5);

        let ftb_files = scan_ftb_quests(&inst_dir.join(".minecraft"));
        let mut cache = BTreeMap::new();
        cache.insert("&aChapter One".to_string(), "&aChương Một".to_string());
        cache.insert(
            "Single quote subtitle".to_string(),
            "Phụ đề ngoặc đơn".to_string(),
        );
        cache.insert(
            "Welcome to the pack!".to_string(),
            "Chào mừng đến gói mod!".to_string(),
        );
        cache.insert(
            "Craft your first wooden pickaxe.".to_string(),
            "Chế tạo cuốc gỗ đầu tiên.".to_string(),
        );
        cache.insert("Collect Logs".to_string(), "Thu thập Gỗ".to_string());

        let (updated_lines, count) =
            apply_ftb_hits_to_lines(&ftb_files[0].lines, &ftb_files[0].hits, &cache);
        assert_eq!(count, 5);
        let joined = updated_lines.join("\n");
        assert!(joined.contains("title: \"&aChương Một\""));
        assert!(joined.contains("subtitle: [\"Phụ đề ngoặc đơn\"]"));
        assert!(joined.contains("\"Chào mừng đến gói mod!\""));
        assert!(joined.contains("\"{image:kubejs:textures/banner.png width:100 height:50}\""));
        assert!(joined.contains("\"Chế tạo cuốc gỗ đầu tiên.\""));
        assert!(joined.contains("title: \"Thu thập Gỗ\""));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_ftb_quests_lang_en_us_snbt_generates_vi_vn_mirror() {
        let dir = unique_temp_dir("ftb_lang");
        let inst_dir = dir.join("instance");
        let data_root = dir.join("data");
        let lang_dir = inst_dir
            .join(".minecraft")
            .join("defaultconfigs")
            .join("ftbquests")
            .join("quests")
            .join("lang");
        let sub_en = lang_dir.join("en_us");
        std::fs::create_dir_all(&sub_en).unwrap();
        std::fs::create_dir_all(&data_root).unwrap();

        std::fs::write(
            lang_dir.join("en_us.snbt"),
            concat!(
                "{\n",
                "  \"quest.1.title\": \"Begin Journey\"\n",
                "  quest.1.quest_desc: [\n",
                "    \"Mine some stone\"\n",
                "    \"\"\n",
                "    \"&eTip: Use JEI\"\n",
                "  ]\n",
                "}\n"
            ),
        )
        .unwrap();
        std::fs::write(
            lang_dir.join("zh_cn.snbt"),
            "{\n  \"quest.1.title\": \"Should Be Ignored\"\n}\n",
        )
        .unwrap();
        std::fs::write(
            sub_en.join("chapter_1.snbt"),
            "{\n  chapter.1.title: \"Mining Age\"\n}\n",
        )
        .unwrap();

        let opts = TranslateInstanceOptions::default();
        let summary = scan_instance_translatables(&inst_dir, &data_root, &opts).unwrap();
        // Only en_us.snbt (3 strings) + en_us/chapter_1.snbt (1 string); zh_cn.snbt ignored
        assert_eq!(summary.ftb_quest_files, 2);
        assert_eq!(summary.ftb_quest_strings, 4);

        let ftb_files = scan_ftb_quests(&inst_dir.join(".minecraft"));
        let mut cache = BTreeMap::new();
        cache.insert("Begin Journey".to_string(), "Bắt đầu Hành trình".to_string());
        cache.insert("Mine some stone".to_string(), "Đào một ít đá".to_string());
        cache.insert("&eTip: Use JEI".to_string(), "&eMẹo: Dùng JEI".to_string());
        cache.insert("Mining Age".to_string(), "Thời đại Khai khoáng".to_string());

        for qf in &ftb_files {
            if let FtbSnbtKind::LangEnUs { vi_output_path } = &qf.kind {
                let (new_lines, hit_count) =
                    apply_ftb_hits_to_lines(&qf.lines, &qf.hits, &cache);
                assert!(hit_count > 0);
                if let Some(parent) = vi_output_path.parent() {
                    std::fs::create_dir_all(parent).unwrap();
                }
                std::fs::write(vi_output_path, new_lines.join("\n")).unwrap();
            }
        }

        let vi_root = std::fs::read_to_string(lang_dir.join("vi_vn.snbt")).unwrap();
        assert!(vi_root.contains("\"quest.1.title\": \"Bắt đầu Hành trình\""));
        assert!(vi_root.contains("\"Đào một ít đá\""));
        assert!(vi_root.contains("\"&eMẹo: Dùng JEI\""));

        let vi_sub = std::fs::read_to_string(lang_dir.join("vi_vn").join("chapter_1.snbt")).unwrap();
        assert!(vi_sub.contains("chapter.1.title: \"Thời đại Khai khoáng\""));

        let _ = std::fs::remove_dir_all(&dir);
    }
}
