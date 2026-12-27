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
const BING_TRANSLATOR_PAGE_URL: &str = "https://www.bing.com/translator";
const BING_WEB_TRANSLATE_URL: &str = "https://www.bing.com/ttranslatev3";
const GOOGLE_GTX_URL: &str =
    "https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=";
const GOOGLE_CLIENTS5_URL: &str =
    "https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=en&tl=vi&q=";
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
    pub patchouli_files: usize,
    pub patchouli_strings: usize,
    pub advancement_files: usize,
    pub advancement_strings: usize,
    pub detected_quest_systems: Vec<String>,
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
    pub patchouli_files_written: usize,
    pub advancement_files_written: usize,
    pub advancement_datapacks_written: usize,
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
        9 | 10 => 2,
        0..=8 => 1,
    }
}

pub fn data_pack_format_for_mc_version(mc_version: &str) -> u32 {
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
        return 61;
    }
    if major == 0 {
        return 4;
    }
    match minor {
        22.. => 61,
        21 => match patch {
            4.. => 61,
            2 | 3 => 57,
            _ => 48,
        },
        20 => match patch {
            5.. => 41,
            3 | 4 => 26,
            2 => 18,
            _ => 15,
        },
        19 => match patch {
            4.. => 12,
            _ => 10,
        },
        18 => match patch {
            2.. => 9,
            _ => 8,
        },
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
        _ => 4,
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
            let max_len = if inner.starts_with("image:") || inner.starts_with('@') {
                512
            } else {
                48
            };
            if !inner.is_empty()
                && inner.len() <= max_len
                && !inner.contains('{')
                && !inner.contains('\n')
            {
                return Some(start + 1 + end_rel + 1);
            }
        }
    }
    None
}

fn match_patchouli_macro(s: &str, start: usize) -> Option<usize> {
    let rest = &s[start..];
    if !rest.starts_with("$(") {
        return None;
    }
    let end_rel = rest[2..].find(')')?;
    let inner = &rest[2..2 + end_rel];
    if inner.len() <= 96 && !inner.contains('\n') {
        return Some(start + 2 + end_rel + 1);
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

        // 1c. Patchouli formatting macros: $(...) e.g. $(item), $(l), $()
        if rest.starts_with("$(") {
            if let Some(end) = match_patchouli_macro(input, i) {
                let idx = tokens.len();
                tokens.push(input[i..end].to_string());
                out.push_str(&format!("[[{}]]", idx));
                i = end;
                continue;
            }
        }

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

#[derive(Clone, Copy, PartialEq, Eq)]
enum JsonQuestSystem {
    BetterQuesting,
    Heracles,
    Hqm,
    Bountiful,
}

struct FtbQuestStringHit {
    line_index: usize,
    start_byte: usize,
    end_byte: usize,
    raw_value: String,
    component_texts: Vec<String>,
}

struct FtbQuestFileData {
    abs_path: PathBuf,
    kind: FtbSnbtKind,
    lines: Vec<String>,
    hits: Vec<FtbQuestStringHit>,
}

enum QuestFileData {
    FtbSnbt(FtbQuestFileData),
    JsonFile {
        abs_path: PathBuf,
        system: JsonQuestSystem,
        strings: Vec<String>,
    },
}

impl QuestFileData {
    fn abs_path(&self) -> &Path {
        match self {
            Self::FtbSnbt(f) => &f.abs_path,
            Self::JsonFile { abs_path, .. } => abs_path,
        }
    }

    fn string_count(&self) -> usize {
        match self {
            Self::FtbSnbt(f) => f
                .hits
                .iter()
                .map(|h| {
                    if h.component_texts.is_empty() {
                        1
                    } else {
                        h.component_texts.len()
                    }
                })
                .sum(),
            Self::JsonFile { strings, .. } => strings.len(),
        }
    }

    fn is_in_place_editable(&self) -> bool {
        match self {
            Self::FtbSnbt(f) => matches!(f.kind, FtbSnbtKind::QuestInline),
            Self::JsonFile { .. } => true,
        }
    }

    fn collect_strings_into(
        &self,
        cached_keys: &mut usize,
        missing_unique: &mut BTreeSet<String>,
        cache: &BTreeMap<String, String>,
    ) {
        match self {
            Self::FtbSnbt(f) => {
                for hit in &f.hits {
                    if hit.component_texts.is_empty() {
                        if cache.contains_key(&hit.raw_value) {
                            *cached_keys += 1;
                        } else {
                            missing_unique.insert(hit.raw_value.clone());
                        }
                    } else {
                        for s in &hit.component_texts {
                            if cache.contains_key(s) {
                                *cached_keys += 1;
                            } else {
                                missing_unique.insert(s.clone());
                            }
                        }
                    }
                }
            }
            Self::JsonFile { strings, .. } => {
                for s in strings {
                    if cache.contains_key(s) {
                        *cached_keys += 1;
                    } else {
                        missing_unique.insert(s.clone());
                    }
                }
            }
        }
    }
}

struct PatchouliEntryData {
    output_zip_path: String,
    raw_json: Value,
    strings: Vec<String>,
}

struct AdvancementEntryData {
    data_zip_path: String,
    raw_json: Value,
    strings: Vec<String>,
}

struct ExtractedInstanceData {
    mods_scanned: usize,
    kubejs_keys: usize,
    namespaces: BTreeMap<String, NamespaceLangData>,
    quest_files: Vec<QuestFileData>,
    patchouli_entries: Vec<PatchouliEntryData>,
    advancement_entries: Vec<AdvancementEntryData>,
    detected_quest_systems: Vec<String>,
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

fn scan_lang_dir_into(
    lang_dir: &Path,
    ns_name: &str,
    namespaces: &mut BTreeMap<String, NamespaceLangData>,
) -> usize {
    if !lang_dir.is_dir() {
        return 0;
    }
    let Ok(entries) = std::fs::read_dir(lang_dir) else {
        return 0;
    };
    let mut added_en = 0usize;
    let ns_data = namespaces.entry(ns_name.to_string()).or_default();
    for entry in entries.flatten() {
        let p = entry.path();
        if !p.is_file() {
            continue;
        }
        let Some(fname) = p.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        let lower = fname.to_ascii_lowercase();
        let (is_en, is_json) = match lower.as_str() {
            "en_us.json" => (true, true),
            "en_us.lang" => (true, false),
            "vi_vn.json" => (false, true),
            "vi_vn.lang" => (false, false),
            _ => continue,
        };
        if let Ok(raw) = std::fs::read_to_string(&p) {
            let parsed = if is_json {
                parse_lang_json(&raw)
            } else {
                parse_legacy_lang(&raw)
            };
            if is_en {
                added_en += parsed.len();
                ns_data.en_entries.extend(parsed);
            } else {
                ns_data.vi_entries.extend(parsed);
            }
        }
    }
    added_en
}

fn scan_assets_root_into(
    assets_dir: &Path,
    namespaces: &mut BTreeMap<String, NamespaceLangData>,
) -> usize {
    if !assets_dir.is_dir() {
        return 0;
    }
    let Ok(entries) = std::fs::read_dir(assets_dir) else {
        return 0;
    };
    let mut added_en = 0usize;
    for entry in entries.flatten() {
        let ns_path = entry.path();
        if !ns_path.is_dir() {
            continue;
        }
        let Some(ns_name) = ns_path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        added_en += scan_lang_dir_into(&ns_path.join("lang"), ns_name, namespaces);
    }
    added_en
}

fn scan_zip_lang_into(
    zip_path: &Path,
    namespaces: &mut BTreeMap<String, NamespaceLangData>,
) -> usize {
    let Ok(file) = File::open(zip_path) else {
        return 0;
    };
    let Ok(mut archive) = ZipArchive::new(file) else {
        return 0;
    };
    let mut added_en = 0usize;
    for idx in 0..archive.len() {
        let Ok(entry) = archive.by_index(idx) else {
            continue;
        };
        if entry.is_dir() {
            continue;
        }
        let Ok(entry_name) = entry.name() else {
            continue;
        };
        let Some((ns, is_en, is_json)) = parse_jar_lang_entry_path(&entry_name) else {
            continue;
        };
        let mut buf = String::new();
        const MAX_LANG_ENTRY_BYTES: u64 = 16 * 1024 * 1024;
        if entry.size() > MAX_LANG_ENTRY_BYTES
            || entry
                .take(MAX_LANG_ENTRY_BYTES + 1)
                .read_to_string(&mut buf)
                .is_err()
            || (buf.len() as u64) > MAX_LANG_ENTRY_BYTES
        {
            continue;
        }
        let parsed = if is_json {
            parse_lang_json(&buf)
        } else {
            parse_legacy_lang(&buf)
        };
        let ns_data = namespaces.entry(ns).or_default();
        if is_en {
            added_en += parsed.len();
            ns_data.en_entries.extend(parsed);
        } else {
            ns_data.vi_entries.extend(parsed);
        }
    }
    added_en
}

fn scan_kubejs_lang(
    mc_dir: &Path,
    namespaces: &mut BTreeMap<String, NamespaceLangData>,
) -> usize {
    scan_assets_root_into(&mc_dir.join("kubejs").join("assets"), namespaces)
}

fn scan_external_lang_sources(
    mc_dir: &Path,
    namespaces: &mut BTreeMap<String, NamespaceLangData>,
) -> usize {
    let mut added_en = 0usize;
    // Direct namespace roots: resources/<ns>/lang/ and config/txloader/load/<ns>/lang/
    added_en += scan_assets_root_into(&mc_dir.join("resources"), namespaces);
    added_en += scan_assets_root_into(
        &mc_dir.join("config").join("txloader").join("load"),
        namespaces,
    );

    // Pack loader roots containing pack folders (assets/<ns>/lang) or .zip packs
    let pack_roots = [
        mc_dir.join("config").join("openloader").join("resources"),
        mc_dir.join("global_packs").join("required_resources"),
        mc_dir.join("config").join("paxi").join("resourcepacks"),
    ];
    for root in pack_roots {
        if !root.is_dir() {
            continue;
        }
        let Ok(entries) = std::fs::read_dir(&root) else {
            continue;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                added_en += scan_assets_root_into(&p.join("assets"), namespaces);
            } else if p
                .extension()
                .and_then(|s| s.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("zip"))
            {
                added_en += scan_zip_lang_into(&p, namespaces);
            }
        }
    }
    added_en
}

fn process_json_string_field(
    obj: &mut serde_json::Map<String, Value>,
    key: &str,
    cache: Option<&BTreeMap<String, String>>,
    collected: &mut Vec<String>,
    applied_count: &mut usize,
) {
    if let Some(Value::String(s)) = obj.get_mut(key) {
        if is_translatable_ftb_text(s) {
            if let Some(c) = cache {
                if let Some(vi) = c.get(s.as_str()) {
                    *s = vi.clone();
                    *applied_count += 1;
                }
            } else {
                collected.push(s.clone());
            }
        }
    }
}

fn parse_patchouli_entry_path(entry_name: &str) -> Option<(String, String, String, bool)> {
    // Matches (assets|data)/<ns>/patchouli_books/<book>/(en_us|vi_vn)/<rest>.json
    let normalized = entry_name.replace('\\', "/");
    let trimmed = normalized.trim_start_matches('/');
    let parts: Vec<&str> = trimmed.split('/').filter(|s| !s.is_empty()).collect();
    if parts.len() < 6 {
        return None;
    }
    if !matches!(parts[0], "assets" | "data") || parts[2] != "patchouli_books" {
        return None;
    }
    let ns = parts[1].trim();
    let book = parts[3].trim();
    if ns.is_empty() || book.is_empty() {
        return None;
    }
    let is_en = match parts[4].to_ascii_lowercase().as_str() {
        "en_us" => true,
        "vi_vn" => false,
        _ => return None,
    };
    let rest = parts[5..].join("/");
    if !rest.to_ascii_lowercase().ends_with(".json") {
        return None;
    }
    Some((ns.to_string(), book.to_string(), rest, is_en))
}

fn process_patchouli_json(
    val: &mut Value,
    cache: Option<&BTreeMap<String, String>>,
) -> (Vec<String>, usize) {
    let mut collected = Vec::new();
    let mut applied_count = 0usize;
    let Some(root) = val.as_object_mut() else {
        return (collected, applied_count);
    };

    for key in ["name", "description", "landing_text"] {
        process_json_string_field(root, key, cache, &mut collected, &mut applied_count);
    }

    if let Some(Value::Array(pages)) = root.get_mut("pages") {
        for page in pages.iter_mut() {
            if let Some(pobj) = page.as_object_mut() {
                for key in [
                    "title",
                    "text",
                    "text2",
                    "header",
                    "heading",
                    "subtitle",
                    "link_text",
                ] {
                    process_json_string_field(
                        pobj,
                        key,
                        cache,
                        &mut collected,
                        &mut applied_count,
                    );
                }
            }
        }
    }

    (collected, applied_count)
}

fn parse_advancement_entry_path(entry_name: &str) -> Option<String> {
    // Matches data/<ns>/(advancements|advancement)/<rest>.json (skips recipes)
    let normalized = entry_name.replace('\\', "/");
    let trimmed = normalized.trim_start_matches('/');
    let lower = trimmed.to_ascii_lowercase();
    if lower.contains("/recipes/") || lower.contains("/recipe/") {
        return None;
    }
    let parts: Vec<&str> = trimmed.split('/').filter(|s| !s.is_empty()).collect();
    if parts.len() < 4 || parts[0] != "data" {
        return None;
    }
    if parts[1].trim().is_empty() || !matches!(parts[2], "advancements" | "advancement") {
        return None;
    }
    if !lower.ends_with(".json") {
        return None;
    }
    Some(parts.join("/"))
}

fn walk_mc_text_component(
    val: &mut Value,
    cache: Option<&BTreeMap<String, String>>,
    collected: &mut Vec<String>,
    applied: &mut usize,
) {
    match val {
        Value::String(s) => {
            if is_translatable_ftb_text(s) {
                if let Some(c) = cache {
                    if let Some(vi) = c.get(s.as_str()) {
                        *s = vi.clone();
                        *applied += 1;
                    }
                } else {
                    collected.push(s.clone());
                }
            }
        }
        Value::Object(map) => {
            // Never overwrite "translate" localization keys; only translate inline "text"
            if let Some(Value::String(s)) = map.get_mut("text") {
                if is_translatable_ftb_text(s) {
                    if let Some(c) = cache {
                        if let Some(vi) = c.get(s.as_str()) {
                            *s = vi.clone();
                            *applied += 1;
                        }
                    } else {
                        collected.push(s.clone());
                    }
                }
            }
            if let Some(Value::Array(extra)) = map.get_mut("extra") {
                for item in extra.iter_mut() {
                    walk_mc_text_component(item, cache, collected, applied);
                }
            }
        }
        Value::Array(arr) => {
            for item in arr.iter_mut() {
                walk_mc_text_component(item, cache, collected, applied);
            }
        }
        _ => {}
    }
}

fn process_advancement_json(
    val: &mut Value,
    cache: Option<&BTreeMap<String, String>>,
) -> (Vec<String>, usize) {
    let mut collected = Vec::new();
    let mut applied = 0usize;
    let Some(root) = val.as_object_mut() else {
        return (collected, applied);
    };
    let Some(Value::Object(display)) = root.get_mut("display") else {
        return (collected, applied);
    };
    if let Some(title) = display.get_mut("title") {
        walk_mc_text_component(title, cache, &mut collected, &mut applied);
    }
    if let Some(desc) = display.get_mut("description") {
        walk_mc_text_component(desc, cache, &mut collected, &mut applied);
    }
    (collected, applied)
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
            '\'' => out.push_str("\\'"),
            '\t' => out.push_str("\\t"),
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

const INLINE_FTB_QUEST_KEYS: [&str; 7] = [
    "title",
    "subtitle",
    "quest_subtitle",
    "description",
    "quest_desc",
    "text",
    "hover",
];

fn build_ftb_hit(
    line_index: usize,
    start_byte: usize,
    end_byte: usize,
    raw_value: String,
) -> Option<FtbQuestStringHit> {
    let trimmed = raw_value.trim();
    if trimmed.starts_with('{') || trimmed.starts_with('[') {
        if let Ok(mut json_val) = serde_json::from_str::<Value>(trimmed) {
            let mut comp_texts = Vec::new();
            let mut dummy = 0usize;
            walk_mc_text_component(&mut json_val, None, &mut comp_texts, &mut dummy);
            if !comp_texts.is_empty() {
                return Some(FtbQuestStringHit {
                    line_index,
                    start_byte,
                    end_byte,
                    raw_value,
                    component_texts: comp_texts,
                });
            }
            // JSON object/array with no translatable inline text (e.g. {"translate":"..."})
            return None;
        }
    }
    if is_translatable_ftb_text(&raw_value) {
        Some(FtbQuestStringHit {
            line_index,
            start_byte,
            end_byte,
            raw_value,
            component_texts: Vec::new(),
        })
    } else {
        None
    }
}

fn read_one_snbt_quoted_span(line: &str, quote_pos: usize) -> Option<(usize, usize, String)> {
    let bytes = line.as_bytes();
    let quote = *bytes.get(quote_pos)?;
    if quote != b'"' && quote != b'\'' {
        return None;
    }
    let content_start = quote_pos + 1;
    let mut i = content_start;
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
            let raw_inner = &line[content_start..i];
            let span_end = i + 1;
            return Some((quote_pos, span_end, unescape_snbt_string(raw_inner)));
        } else {
            i += 1;
        }
    }
    None
}

fn extract_snbt_key_before_colon(line: &str, colon_pos: usize) -> &str {
    let before = line[..colon_pos].trim_end();
    if before.is_empty() {
        return "";
    }
    let bytes = before.as_bytes();
    let last = bytes[bytes.len() - 1];
    if last == b'"' || last == b'\'' {
        let mut idx = bytes.len() - 1;
        while idx > 0 {
            idx -= 1;
            if bytes[idx] == last && (idx == 0 || bytes[idx - 1] != b'\\') {
                return before[idx + 1..bytes.len() - 1].trim();
            }
        }
        return "";
    }
    let mut start = bytes.len();
    while start > 0 {
        let b = bytes[start - 1];
        if b.is_ascii_alphanumeric() || matches!(b, b'_' | b'.' | b'-') {
            start -= 1;
        } else {
            break;
        }
    }
    &before[start..]
}

fn scan_inline_snbt_keys_on_line(
    line: &str,
    line_idx: usize,
    hits: &mut Vec<FtbQuestStringHit>,
) -> bool {
    let bytes = line.as_bytes();
    let mut i = 0usize;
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
            let ch = line[i..].chars().next().unwrap();
            i += ch.len_utf8();
            continue;
        }

        if b == b'#' || (b == b'/' && bytes.get(i + 1) == Some(&b'/')) {
            break;
        }
        if b == b'"' || b == b'\'' {
            in_quote = Some(b);
            i += 1;
            continue;
        }
        if b == b':' {
            let key = extract_snbt_key_before_colon(line, i);
            if INLINE_FTB_QUEST_KEYS.contains(&key) {
                let mut val_start = i + 1;
                while val_start < bytes.len() && bytes[val_start].is_ascii_whitespace() {
                    val_start += 1;
                }
                if val_start < bytes.len() {
                    let vb = bytes[val_start];
                    if vb == b'"' || vb == b'\'' {
                        if let Some((sb, eb, raw_val)) =
                            read_one_snbt_quoted_span(line, val_start)
                        {
                            if let Some(hit) = build_ftb_hit(line_idx, sb, eb, raw_val) {
                                hits.push(hit);
                            }
                            i = eb;
                            continue;
                        }
                    } else if vb == b'[' {
                        let mut j = val_start + 1;
                        let mut closed = false;
                        while j < bytes.len() {
                            let jb = bytes[j];
                            if jb == b'#' || (jb == b'/' && bytes.get(j + 1) == Some(&b'/')) {
                                break;
                            }
                            if jb == b'"' || jb == b'\'' {
                                if let Some((sb, eb, raw_val)) = read_one_snbt_quoted_span(line, j)
                                {
                                    if let Some(hit) = build_ftb_hit(line_idx, sb, eb, raw_val) {
                                        hits.push(hit);
                                    }
                                    j = eb;
                                    continue;
                                } else {
                                    break;
                                }
                            } else if jb == b']' {
                                closed = true;
                                j += 1;
                                break;
                            }
                            let ch = line[j..].chars().next().unwrap();
                            j += ch.len_utf8();
                        }
                        if !closed {
                            return true;
                        }
                        i = j;
                        continue;
                    }
                }
            }
        }
        let ch = line[i..].chars().next().unwrap();
        i += ch.len_utf8();
    }

    false
}

fn parse_ftb_snbt_lines(lines: &[String], is_lang_file: bool) -> Vec<FtbQuestStringHit> {
    let mut hits = Vec::new();
    let mut in_translatable_array = false;

    for (idx, line) in lines.iter().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') || trimmed.starts_with("//") {
            continue;
        }

        if in_translatable_array {
            for (start_byte, end_byte, raw_value) in find_snbt_quoted_spans(line, 0) {
                if let Some(hit) = build_ftb_hit(idx, start_byte, end_byte, raw_value) {
                    hits.push(hit);
                }
            }
            if has_unquoted_close_bracket(line) {
                in_translatable_array = false;
            }
            continue;
        }

        if !is_lang_file {
            if scan_inline_snbt_keys_on_line(line, idx, &mut hits) {
                in_translatable_array = true;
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

        if val_str.starts_with('[') {
            for (start_byte, end_byte, raw_value) in find_snbt_quoted_spans(val_str, val_offset) {
                if let Some(hit) = build_ftb_hit(idx, start_byte, end_byte, raw_value) {
                    hits.push(hit);
                }
            }
            if !has_unquoted_close_bracket(val_str) {
                in_translatable_array = true;
            }
        } else if val_str.starts_with('"') || val_str.starts_with('\'') {
            if let Some((start_byte, end_byte, raw_value)) =
                find_snbt_quoted_spans(val_str, val_offset).into_iter().next()
            {
                if let Some(hit) = build_ftb_hit(idx, start_byte, end_byte, raw_value) {
                    hits.push(hit);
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
            if hit.end_byte > line.len()
                || !line.is_char_boundary(hit.start_byte)
                || !line.is_char_boundary(hit.end_byte)
            {
                continue;
            }
            if hit.component_texts.is_empty() {
                if let Some(vi_text) = cache.get(&hit.raw_value) {
                    let replacement = format!("\"{}\"", escape_snbt_string(vi_text));
                    line.replace_range(hit.start_byte..hit.end_byte, &replacement);
                    translated_count += 1;
                }
            } else if let Ok(mut json_val) = serde_json::from_str::<Value>(hit.raw_value.trim()) {
                let mut dummy = Vec::new();
                let mut applied = 0usize;
                walk_mc_text_component(&mut json_val, Some(cache), &mut dummy, &mut applied);
                if applied > 0 {
                    if let Ok(serialized) = serde_json::to_string(&json_val) {
                        let replacement = format!("\"{}\"", escape_snbt_string(&serialized));
                        line.replace_range(hit.start_byte..hit.end_byte, &replacement);
                        translated_count += applied;
                    }
                }
            }
        }
    }

    (new_lines, translated_count)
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
        mc_dir.join("config").join("ftbquests").join("normal"),
        mc_dir.join("defaultconfigs").join("ftbquests").join("normal"),
    ];

    let mut result = Vec::new();
    for quests_dir in roots {
        if !quests_dir.is_dir() {
            continue;
        }
        let mut paths = Vec::new();
        collect_files_by_ext_recursive(&quests_dir, "snbt", &mut paths);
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

fn collect_files_by_ext_recursive(dir: &Path, ext: &str, out: &mut Vec<PathBuf>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_files_by_ext_recursive(&path, ext, out);
        } else if path
            .extension()
            .and_then(|s| s.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case(ext))
        {
            out.push(path);
        }
    }
}

fn walk_betterquesting_value(
    val: &mut Value,
    in_bq_props: bool,
    cache: Option<&BTreeMap<String, String>>,
    collected: &mut Vec<String>,
    applied_count: &mut usize,
) {
    match val {
        Value::Object(map) => {
            if in_bq_props {
                for key in [
                    "name:8",
                    "desc:8",
                    "notification_title:8",
                    "notification_subtitle:8",
                ] {
                    if let Some(Value::String(s)) = map.get_mut(key) {
                        if is_translatable_ftb_text(s) {
                            if let Some(c) = cache {
                                if let Some(vi) = c.get(s.as_str()) {
                                    *s = vi.clone();
                                    *applied_count += 1;
                                }
                            } else {
                                collected.push(s.clone());
                            }
                        }
                    }
                }
            }

            for (k, child) in map.iter_mut() {
                if matches!(
                    k.as_str(),
                    "icon:10"
                        | "confetti_icon:10"
                        | "tag:10"
                        | "requiredItems:9"
                        | "rewards:9"
                        | "preRequisites:9"
                ) {
                    continue;
                }
                let child_in_props = k == "betterquesting:10";
                walk_betterquesting_value(child, child_in_props, cache, collected, applied_count);
            }
        }
        Value::Array(arr) => {
            for item in arr.iter_mut() {
                walk_betterquesting_value(item, false, cache, collected, applied_count);
            }
        }
        _ => {}
    }
}

fn is_heracles_tag_only_line(s: &str) -> bool {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        return true;
    }
    let lower = trimmed.to_ascii_lowercase();
    for prefix in [
        "<hr", "<br", "<img", "<item", "<entity", "<task", "<reward", "<columns", "</columns",
        "<column", "</column", "<grid", "</grid", "<carousel", "</carousel", "<button", "</button",
    ] {
        if lower.starts_with(prefix) && trimmed.ends_with('>') {
            return true;
        }
    }
    false
}

fn process_heracles_string(
    s: &mut String,
    cache: Option<&BTreeMap<String, String>>,
    collected: &mut Vec<String>,
    applied_count: &mut usize,
    is_description: bool,
) {
    if is_description && is_heracles_tag_only_line(s) {
        return;
    }
    if !is_translatable_ftb_text(s) {
        return;
    }
    if let Some(c) = cache {
        if let Some(vi) = c.get(s.as_str()) {
            *s = vi.clone();
            *applied_count += 1;
        }
    } else {
        collected.push(s.clone());
    }
}

fn walk_heracles_json(
    val: &mut Value,
    cache: Option<&BTreeMap<String, String>>,
    collected: &mut Vec<String>,
    applied_count: &mut usize,
) {
    let Some(root) = val.as_object_mut() else {
        return;
    };
    if let Some(Value::Object(display)) = root.get_mut("display") {
        if let Some(Value::String(title)) = display.get_mut("title") {
            process_heracles_string(title, cache, collected, applied_count, false);
        }
        if let Some(Value::Object(sub)) = display.get_mut("subtitle") {
            if let Some(Value::String(text)) = sub.get_mut("text") {
                process_heracles_string(text, cache, collected, applied_count, false);
            }
        } else if let Some(Value::String(sub)) = display.get_mut("subtitle") {
            process_heracles_string(sub, cache, collected, applied_count, false);
        }
        if let Some(Value::Array(desc_lines)) = display.get_mut("description") {
            for item in desc_lines.iter_mut() {
                if let Value::String(line) = item {
                    process_heracles_string(line, cache, collected, applied_count, true);
                }
            }
        }
    }

    for section_key in ["tasks", "rewards"] {
        if let Some(Value::Object(section)) = root.get_mut(section_key) {
            for (_entry_id, entry_val) in section.iter_mut() {
                if let Some(entry_obj) = entry_val.as_object_mut() {
                    if let Some(Value::String(title)) = entry_obj.get_mut("title") {
                        process_heracles_string(title, cache, collected, applied_count, false);
                    }
                }
            }
        }
    }
}

fn walk_hqm_json(
    val: &mut Value,
    cache: Option<&BTreeMap<String, String>>,
    collected: &mut Vec<String>,
    applied_count: &mut usize,
) {
    match val {
        Value::Object(root) => {
            process_json_string_field(root, "name", cache, collected, applied_count);
            process_json_string_field(root, "description", cache, collected, applied_count);

            if let Some(Value::Array(quests)) = root.get_mut("quests") {
                for q in quests.iter_mut() {
                    if let Some(qobj) = q.as_object_mut() {
                        process_json_string_field(qobj, "name", cache, collected, applied_count);
                        process_json_string_field(
                            qobj,
                            "description",
                            cache,
                            collected,
                            applied_count,
                        );
                        if let Some(Value::Array(tasks)) = qobj.get_mut("tasks") {
                            for t in tasks.iter_mut() {
                                if let Some(tobj) = t.as_object_mut() {
                                    process_json_string_field(
                                        tobj,
                                        "description",
                                        cache,
                                        collected,
                                        applied_count,
                                    );
                                    process_json_string_field(
                                        tobj,
                                        "longDescription",
                                        cache,
                                        collected,
                                        applied_count,
                                    );
                                }
                            }
                        }
                    }
                }
            }
            if let Some(Value::Array(markers)) = root.get_mut("markers") {
                for m in markers.iter_mut() {
                    if let Some(mobj) = m.as_object_mut() {
                        process_json_string_field(mobj, "name", cache, collected, applied_count);
                    }
                }
            }
        }
        Value::Array(items) => {
            for item in items.iter_mut() {
                walk_hqm_json(item, cache, collected, applied_count);
            }
        }
        _ => {}
    }
}

fn walk_bountiful_json(
    val: &mut Value,
    cache: Option<&BTreeMap<String, String>>,
    collected: &mut Vec<String>,
    applied_count: &mut usize,
) {
    match val {
        Value::Object(map) => {
            process_json_string_field(map, "name", cache, collected, applied_count);
            process_json_string_field(map, "description", cache, collected, applied_count);
            for child in map.values_mut() {
                walk_bountiful_json(child, cache, collected, applied_count);
            }
        }
        Value::Array(arr) => {
            for item in arr.iter_mut() {
                walk_bountiful_json(item, cache, collected, applied_count);
            }
        }
        _ => {}
    }
}

fn process_json_quest_value(
    system: JsonQuestSystem,
    val: &mut Value,
    cache: Option<&BTreeMap<String, String>>,
) -> (Vec<String>, usize) {
    let mut collected = Vec::new();
    let mut applied_count = 0usize;
    match system {
        JsonQuestSystem::BetterQuesting => {
            walk_betterquesting_value(val, false, cache, &mut collected, &mut applied_count);
        }
        JsonQuestSystem::Heracles => {
            walk_heracles_json(val, cache, &mut collected, &mut applied_count);
        }
        JsonQuestSystem::Hqm => {
            walk_hqm_json(val, cache, &mut collected, &mut applied_count);
        }
        JsonQuestSystem::Bountiful => {
            walk_bountiful_json(val, cache, &mut collected, &mut applied_count);
        }
    }
    (collected, applied_count)
}

fn load_json_quest_files(paths: Vec<PathBuf>, system: JsonQuestSystem) -> Vec<QuestFileData> {
    let mut out = Vec::new();
    for path in paths {
        let Ok(raw) = std::fs::read_to_string(&path) else {
            continue;
        };
        let Ok(mut val) = serde_json::from_str::<Value>(&raw) else {
            continue;
        };
        let (strings, _) = process_json_quest_value(system, &mut val, None);
        if !strings.is_empty() {
            out.push(QuestFileData::JsonFile {
                abs_path: path,
                system,
                strings,
            });
        }
    }
    out
}

fn scan_betterquesting_quests(mc_dir: &Path) -> Vec<QuestFileData> {
    let bq_dir = mc_dir.join("config").join("betterquesting");
    let mut candidate_paths = Vec::new();

    let default_quests_dir = bq_dir.join("DefaultQuests");
    if default_quests_dir.is_dir() {
        collect_files_by_ext_recursive(&default_quests_dir, "json", &mut candidate_paths);
    }
    for single in ["DefaultQuests.json", "QuestDatabase.json"] {
        let p = bq_dir.join(single);
        if p.is_file() {
            candidate_paths.push(p);
        }
    }

    let saves_dir = mc_dir.join("saves");
    if saves_dir.is_dir() {
        if let Ok(worlds) = std::fs::read_dir(&saves_dir) {
            for entry in worlds.flatten() {
                let bq_save = entry.path().join("betterquesting");
                if bq_save.is_dir() {
                    for name in ["QuestDatabase.json", "DefaultQuests.json"] {
                        let p = bq_save.join(name);
                        if p.is_file() {
                            candidate_paths.push(p);
                        }
                    }
                }
            }
        }
    }

    candidate_paths.sort();
    candidate_paths.dedup();
    candidate_paths.retain(|path| {
        let fname_lower = path
            .file_name()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_default();
        !matches!(fname_lower.as_str(), "questsettings.json" | "questloot.json")
    });

    load_json_quest_files(candidate_paths, JsonQuestSystem::BetterQuesting)
}

fn scan_heracles_quests(mc_dir: &Path) -> Vec<QuestFileData> {
    let roots = [
        mc_dir.join("config").join("heracles").join("quests"),
        mc_dir.join("defaultconfigs").join("heracles").join("quests"),
    ];
    let mut candidate_paths = Vec::new();
    for r in roots {
        if r.is_dir() {
            collect_files_by_ext_recursive(&r, "json", &mut candidate_paths);
        }
    }
    candidate_paths.sort();
    candidate_paths.dedup();
    load_json_quest_files(candidate_paths, JsonQuestSystem::Heracles)
}

fn scan_hqm_quests(mc_dir: &Path) -> Vec<QuestFileData> {
    let hqm_dir = mc_dir.join("config").join("hqm");
    let roots = [
        hqm_dir.join("default").join("sets"),
        hqm_dir.join("quests"),
    ];
    let mut candidate_paths = Vec::new();
    for r in roots {
        if r.is_dir() {
            collect_files_by_ext_recursive(&r, "json", &mut candidate_paths);
        }
    }
    for single in [
        hqm_dir.join("quests.json"),
        hqm_dir.join("default").join("bags.json"),
        hqm_dir.join("default").join("reputations.json"),
    ] {
        if single.is_file() {
            candidate_paths.push(single);
        }
    }
    candidate_paths.sort();
    candidate_paths.dedup();
    load_json_quest_files(candidate_paths, JsonQuestSystem::Hqm)
}

fn scan_bountiful_quests(mc_dir: &Path) -> Vec<QuestFileData> {
    let roots = [
        mc_dir.join("config").join("bountiful").join("bounty_pools"),
        mc_dir.join("config").join("bountiful").join("bounty_decrees"),
    ];
    let mut candidate_paths = Vec::new();
    for r in roots {
        if r.is_dir() {
            collect_files_by_ext_recursive(&r, "json", &mut candidate_paths);
        }
    }
    candidate_paths.sort();
    candidate_paths.dedup();
    load_json_quest_files(candidate_paths, JsonQuestSystem::Bountiful)
}

fn scan_all_quests(mc_dir: &Path) -> (Vec<QuestFileData>, Vec<String>) {
    let mut quest_files = Vec::new();
    let mut systems = Vec::new();

    let ftb = scan_ftb_quests(mc_dir);
    if !ftb.is_empty() {
        systems.push("FTB Quests".to_string());
        for f in ftb {
            quest_files.push(QuestFileData::FtbSnbt(f));
        }
    }

    let bq = scan_betterquesting_quests(mc_dir);
    if !bq.is_empty() {
        systems.push("BetterQuesting".to_string());
        quest_files.extend(bq);
    }

    let heracles = scan_heracles_quests(mc_dir);
    if !heracles.is_empty() {
        systems.push("Heracles".to_string());
        quest_files.extend(heracles);
    }

    let hqm = scan_hqm_quests(mc_dir);
    if !hqm.is_empty() {
        systems.push("HQM".to_string());
        quest_files.extend(hqm);
    }

    let bountiful = scan_bountiful_quests(mc_dir);
    if !bountiful.is_empty() {
        systems.push("Bountiful".to_string());
        quest_files.extend(bountiful);
    }

    (quest_files, systems)
}

fn record_patchouli_json(
    key: (String, String, String),
    output_zip_path: String,
    is_en: bool,
    raw: &str,
    en_map: &mut BTreeMap<(String, String, String), PatchouliEntryData>,
    vi_keys: &mut std::collections::HashSet<(String, String, String)>,
) {
    if !is_en {
        vi_keys.insert(key);
        return;
    }
    let Ok(mut val) = serde_json::from_str::<Value>(raw) else {
        return;
    };
    let (strings, _) = process_patchouli_json(&mut val, None);
    if !strings.is_empty() {
        en_map.insert(
            key,
            PatchouliEntryData {
                output_zip_path,
                raw_json: val,
                strings,
            },
        );
    }
}

fn record_advancement_json(
    data_zip_path: String,
    raw: &str,
    adv_map: &mut BTreeMap<String, AdvancementEntryData>,
) {
    let Ok(mut val) = serde_json::from_str::<Value>(raw) else {
        return;
    };
    let (strings, _) = process_advancement_json(&mut val, None);
    if !strings.is_empty() {
        adv_map.insert(
            data_zip_path.clone(),
            AdvancementEntryData {
                data_zip_path,
                raw_json: val,
                strings,
            },
        );
    }
}

fn scan_zip_patchouli_entries(
    zip_path: &Path,
    en_map: &mut BTreeMap<(String, String, String), PatchouliEntryData>,
    vi_keys: &mut std::collections::HashSet<(String, String, String)>,
) {
    let Ok(file) = File::open(zip_path) else {
        return;
    };
    let Ok(mut archive) = ZipArchive::new(file) else {
        return;
    };
    for idx in 0..archive.len() {
        let Ok(entry) = archive.by_index(idx) else {
            continue;
        };
        if entry.is_dir() {
            continue;
        }
        let Ok(entry_name) = entry.name() else {
            continue;
        };
        let Some((ns, book, rest, is_en)) = parse_patchouli_entry_path(&entry_name) else {
            continue;
        };
        let mut buf = String::new();
        const MAX_LANG_ENTRY_BYTES: u64 = 16 * 1024 * 1024;
        if entry.size() > MAX_LANG_ENTRY_BYTES
            || entry
                .take(MAX_LANG_ENTRY_BYTES + 1)
                .read_to_string(&mut buf)
                .is_err()
            || (buf.len() as u64) > MAX_LANG_ENTRY_BYTES
        {
            continue;
        }
        let key = (
            ns.to_ascii_lowercase(),
            book.to_ascii_lowercase(),
            rest.to_ascii_lowercase(),
        );
        let out_path = format!("assets/{}/patchouli_books/{}/vi_vn/{}", ns, book, rest);
        record_patchouli_json(key, out_path, is_en, &buf, en_map, vi_keys);
    }
}

fn scan_zip_advancement_entries(
    zip_path: &Path,
    adv_map: &mut BTreeMap<String, AdvancementEntryData>,
) {
    let Ok(file) = File::open(zip_path) else {
        return;
    };
    let Ok(mut archive) = ZipArchive::new(file) else {
        return;
    };
    for idx in 0..archive.len() {
        let Ok(entry) = archive.by_index(idx) else {
            continue;
        };
        if entry.is_dir() {
            continue;
        }
        let Ok(entry_name) = entry.name() else {
            continue;
        };
        let Some(data_zip_path) = parse_advancement_entry_path(&entry_name) else {
            continue;
        };
        let mut buf = String::new();
        const MAX_LANG_ENTRY_BYTES: u64 = 16 * 1024 * 1024;
        if entry.size() > MAX_LANG_ENTRY_BYTES
            || entry
                .take(MAX_LANG_ENTRY_BYTES + 1)
                .read_to_string(&mut buf)
                .is_err()
            || (buf.len() as u64) > MAX_LANG_ENTRY_BYTES
        {
            continue;
        }
        record_advancement_json(data_zip_path, &buf, adv_map);
    }
}

fn scan_external_patchouli_and_advancements(
    mc_dir: &Path,
    en_map: &mut BTreeMap<(String, String, String), PatchouliEntryData>,
    vi_keys: &mut std::collections::HashSet<(String, String, String)>,
    adv_map: &mut BTreeMap<String, AdvancementEntryData>,
) {
    // 1. Standalone Patchouli folder: .minecraft/patchouli_books/<book>/(en_us|vi_vn)/<rest>.json
    let standalone_books = mc_dir.join("patchouli_books");
    if standalone_books.is_dir() {
        let mut json_paths = Vec::new();
        collect_files_by_ext_recursive(&standalone_books, "json", &mut json_paths);
        json_paths.sort();
        for path in json_paths {
            let Ok(rel) = path.strip_prefix(&standalone_books) else {
                continue;
            };
            let rel_str = rel.to_string_lossy().replace('\\', "/");
            let parts: Vec<&str> = rel_str.split('/').filter(|s| !s.is_empty()).collect();
            if parts.len() >= 3 {
                let book = parts[0];
                let lang = parts[1].to_ascii_lowercase();
                if matches!(lang.as_str(), "en_us" | "vi_vn") {
                    let is_en = lang == "en_us";
                    let rest = parts[2..].join("/");
                    if let Ok(raw) = std::fs::read_to_string(&path) {
                        let key = (
                            "patchouli".to_string(),
                            book.to_ascii_lowercase(),
                            rest.to_ascii_lowercase(),
                        );
                        let out_path = format!(
                            "assets/patchouli/patchouli_books/{}/vi_vn/{}",
                            book, rest
                        );
                        record_patchouli_json(key, out_path, is_en, &raw, en_map, vi_keys);
                    }
                }
            }
        }
    }

    // 2. kubejs/assets Patchouli books
    let kubejs_dir = mc_dir.join("kubejs");
    let kubejs_assets = kubejs_dir.join("assets");
    if kubejs_assets.is_dir() {
        let mut json_paths = Vec::new();
        collect_files_by_ext_recursive(&kubejs_assets, "json", &mut json_paths);
        json_paths.sort();
        for path in json_paths {
            let Ok(rel) = path.strip_prefix(&kubejs_dir) else {
                continue;
            };
            let rel_str = rel.to_string_lossy().replace('\\', "/");
            if let Some((ns, book, rest, is_en)) = parse_patchouli_entry_path(&rel_str) {
                if let Ok(raw) = std::fs::read_to_string(&path) {
                    let key = (
                        ns.to_ascii_lowercase(),
                        book.to_ascii_lowercase(),
                        rest.to_ascii_lowercase(),
                    );
                    let out_path = format!("assets/{}/patchouli_books/{}/vi_vn/{}", ns, book, rest);
                    record_patchouli_json(key, out_path, is_en, &raw, en_map, vi_keys);
                }
            }
        }
    }

    // 3. Resource pack loader roots for Patchouli books
    let rp_roots = [
        mc_dir.join("config").join("openloader").join("resources"),
        mc_dir.join("global_packs").join("required_resources"),
        mc_dir.join("config").join("paxi").join("resourcepacks"),
    ];
    for root in rp_roots {
        if !root.is_dir() {
            continue;
        }
        let Ok(entries) = std::fs::read_dir(&root) else {
            continue;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                let mut json_paths = Vec::new();
                collect_files_by_ext_recursive(&p, "json", &mut json_paths);
                json_paths.sort();
                for jp in json_paths {
                    let Ok(rel) = jp.strip_prefix(&p) else {
                        continue;
                    };
                    let rel_str = rel.to_string_lossy().replace('\\', "/");
                    if let Some((ns, book, rest, is_en)) = parse_patchouli_entry_path(&rel_str) {
                        if let Ok(raw) = std::fs::read_to_string(&jp) {
                            let key = (
                                ns.to_ascii_lowercase(),
                                book.to_ascii_lowercase(),
                                rest.to_ascii_lowercase(),
                            );
                            let out_path =
                                format!("assets/{}/patchouli_books/{}/vi_vn/{}", ns, book, rest);
                            record_patchouli_json(key, out_path, is_en, &raw, en_map, vi_keys);
                        }
                    }
                }
            } else if p
                .extension()
                .and_then(|s| s.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("zip"))
            {
                scan_zip_patchouli_entries(&p, en_map, vi_keys);
            }
        }
    }

    // 4. kubejs/data Advancements
    let kubejs_data = kubejs_dir.join("data");
    if kubejs_data.is_dir() {
        let mut json_paths = Vec::new();
        collect_files_by_ext_recursive(&kubejs_data, "json", &mut json_paths);
        json_paths.sort();
        for path in json_paths {
            let Ok(rel) = path.strip_prefix(&kubejs_dir) else {
                continue;
            };
            let rel_str = rel.to_string_lossy().replace('\\', "/");
            if let Some(data_zip_path) = parse_advancement_entry_path(&rel_str) {
                if let Ok(raw) = std::fs::read_to_string(&path) {
                    record_advancement_json(data_zip_path, &raw, adv_map);
                }
            }
        }
    }

    // 5. Datapack loader roots for Advancements
    let dp_roots = [
        mc_dir.join("config").join("openloader").join("data"),
        mc_dir.join("global_packs").join("required_data"),
        mc_dir.join("config").join("paxi").join("datapacks"),
    ];
    for root in dp_roots {
        if !root.is_dir() {
            continue;
        }
        let Ok(entries) = std::fs::read_dir(&root) else {
            continue;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                let mut json_paths = Vec::new();
                collect_files_by_ext_recursive(&p, "json", &mut json_paths);
                json_paths.sort();
                for jp in json_paths {
                    let Ok(rel) = jp.strip_prefix(&p) else {
                        continue;
                    };
                    let rel_str = rel.to_string_lossy().replace('\\', "/");
                    if let Some(data_zip_path) = parse_advancement_entry_path(&rel_str) {
                        if let Ok(raw) = std::fs::read_to_string(&jp) {
                            record_advancement_json(data_zip_path, &raw, adv_map);
                        }
                    }
                }
            } else if p
                .extension()
                .and_then(|s| s.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("zip"))
            {
                let is_self_output = p
                    .file_name()
                    .and_then(|s| s.to_str())
                    .is_some_and(|n| n.eq_ignore_ascii_case("Auto_Vietnamese_Advancements.zip"));
                if !is_self_output {
                    scan_zip_advancement_entries(&p, adv_map);
                }
            }
        }
    }
}

fn extract_instance_translatables(
    instance_dir: &Path,
    options: &TranslateInstanceOptions,
) -> ExtractedInstanceData {
    let mc_dir = instance_dir.join(".minecraft");
    let mods_dir = mc_dir.join("mods");
    let mut namespaces: BTreeMap<String, NamespaceLangData> = BTreeMap::new();
    let mut mods_scanned = 0usize;
    let mut patchouli_en_map: BTreeMap<(String, String, String), PatchouliEntryData> =
        BTreeMap::new();
    let mut patchouli_vi_keys: std::collections::HashSet<(String, String, String)> =
        std::collections::HashSet::new();
    let mut advancement_map: BTreeMap<String, AdvancementEntryData> = BTreeMap::new();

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
                    let Ok(entry_name_cow) = entry.name() else {
                        continue;
                    };
                    let entry_name = entry_name_cow.to_string();
                    if let Some((ns, is_en, is_json)) = parse_jar_lang_entry_path(&entry_name) {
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
                    } else if let Some((ns, book, rest, is_en)) =
                        parse_patchouli_entry_path(&entry_name)
                    {
                        let mut buf = String::new();
                        if entry.read_to_string(&mut buf).is_err() {
                            continue;
                        }
                        let key = (
                            ns.to_ascii_lowercase(),
                            book.to_ascii_lowercase(),
                            rest.to_ascii_lowercase(),
                        );
                        let out_path =
                            format!("assets/{}/patchouli_books/{}/vi_vn/{}", ns, book, rest);
                        record_patchouli_json(
                            key,
                            out_path,
                            is_en,
                            &buf,
                            &mut patchouli_en_map,
                            &mut patchouli_vi_keys,
                        );
                    } else if let Some(data_zip_path) = parse_advancement_entry_path(&entry_name) {
                        let mut buf = String::new();
                        if entry.read_to_string(&mut buf).is_err() {
                            continue;
                        }
                        record_advancement_json(data_zip_path, &buf, &mut advancement_map);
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
    let _external_lang_keys = scan_external_lang_sources(&mc_dir, &mut namespaces);

    scan_external_patchouli_and_advancements(
        &mc_dir,
        &mut patchouli_en_map,
        &mut patchouli_vi_keys,
        &mut advancement_map,
    );

    if !options.overwrite_existing_vi {
        patchouli_en_map.retain(|k, _| !patchouli_vi_keys.contains(k));
    }

    let patchouli_entries: Vec<PatchouliEntryData> = patchouli_en_map.into_values().collect();
    let advancement_entries: Vec<AdvancementEntryData> = advancement_map.into_values().collect();

    let (quest_files, mut detected_quest_systems) = scan_all_quests(&mc_dir);
    if !patchouli_entries.is_empty() {
        detected_quest_systems.push("Patchouli Books".to_string());
    }
    if !advancement_entries.is_empty() {
        detected_quest_systems.push("Advancements".to_string());
    }

    ExtractedInstanceData {
        mods_scanned,
        kubejs_keys,
        namespaces,
        quest_files,
        patchouli_entries,
        advancement_entries,
        detected_quest_systems,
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
        for qf in &extracted.quest_files {
            qf.collect_strings_into(&mut cached_keys, &mut missing_unique, cache);
        }
        for pe in &extracted.patchouli_entries {
            for s in &pe.strings {
                if cache.contains_key(s) {
                    cached_keys += 1;
                } else {
                    missing_unique.insert(s.clone());
                }
            }
        }
        for ae in &extracted.advancement_entries {
            for s in &ae.strings {
                if cache.contains_key(s) {
                    cached_keys += 1;
                } else {
                    missing_unique.insert(s.clone());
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
    let ftb_quest_strings: usize = extracted.quest_files.iter().map(|f| f.string_count()).sum();
    let patchouli_strings: usize = extracted
        .patchouli_entries
        .iter()
        .map(|e| e.strings.len())
        .sum();
    let advancement_strings: usize = extracted
        .advancement_entries
        .iter()
        .map(|e| e.strings.len())
        .sum();

    Ok(TranslateScanSummary {
        mods_scanned: extracted.mods_scanned,
        namespaces_found: extracted.namespaces.len(),
        total_en_keys,
        already_vi_keys,
        cached_keys,
        missing_unique_strings: missing_unique.len(),
        kubejs_keys: extracted.kubejs_keys,
        ftb_quest_files: extracted.quest_files.len(),
        ftb_quest_strings,
        patchouli_files: extracted.patchouli_entries.len(),
        patchouli_strings,
        advancement_files: extracted.advancement_entries.len(),
        advancement_strings,
        detected_quest_systems: extracted.detected_quest_systems,
        existing_pack_present: pack_path.is_file(),
        existing_pack_path: pack_path.to_string_lossy().to_string(),
    })
}

struct BingWebSession {
    ig: String,
    iid_base: String,
    key: String,
    token: String,
    cookie_header: Option<String>,
    request_counter: u32,
    fetched_at: Instant,
}

struct BingTokenCache {
    session: Option<BingWebSession>,
}

fn parse_bing_web_session(html: &str) -> Result<(String, String, String, String), String> {
    let ig = html
        .find("IG:\"")
        .and_then(|pos| {
            let rest = &html[pos + 4..];
            let end = rest.find('"')?;
            let val = &rest[..end];
            if !val.is_empty() && val.chars().all(|c| c.is_ascii_alphanumeric()) {
                Some(val.to_string())
            } else {
                None
            }
        })
        .ok_or_else(|| "Bing Translator page missing IG session token".to_string())?;

    let iid_base = html
        .find("data-iid=\"")
        .and_then(|pos| {
            let rest = &html[pos + 10..];
            let end = rest.find('"')?;
            let val = rest[..end].trim();
            (!val.is_empty()).then(|| val.to_string())
        })
        .unwrap_or_else(|| "translator.5023".to_string());

    let (key, token) = html
        .find("params_AbusePreventionHelper")
        .and_then(|pos| {
            let after_name = html[pos + "params_AbusePreventionHelper".len()..].trim_start();
            let after_eq = after_name.strip_prefix('=')?.trim_start();
            let after_bracket = after_eq.strip_prefix('[')?.trim_start();
            let comma_pos = after_bracket.find(',')?;
            let raw_key = after_bracket[..comma_pos].trim();
            if raw_key.is_empty() || !raw_key.chars().all(|c| c.is_ascii_digit()) {
                return None;
            }
            let after_comma = after_bracket[comma_pos + 1..].trim_start();
            let after_quote = after_comma.strip_prefix('"')?;
            let end_quote = after_quote.find('"')?;
            let raw_token = &after_quote[..end_quote];
            if raw_token.is_empty() {
                return None;
            }
            Some((raw_key.to_string(), raw_token.to_string()))
        })
        .ok_or_else(|| "Bing Translator page missing AbusePreventionHelper credentials".to_string())?;

    Ok((ig, iid_base, key, token))
}

impl BingTokenCache {
    fn new() -> Self {
        Self { session: None }
    }

    fn invalidate(&mut self) {
        self.session = None;
    }

    async fn next_session_params(
        &mut self,
        client: &reqwest::Client,
    ) -> Result<(String, String, String, String, Option<String>, u32), String> {
        let expired = self
            .session
            .as_ref()
            .map(|s| s.fetched_at.elapsed() >= Duration::from_secs(600))
            .unwrap_or(true);

        if expired {
            let resp = client
                .get(BING_TRANSLATOR_PAGE_URL)
                .header("User-Agent", EDGE_USER_AGENT)
                .header("Accept-Language", "en-US,en;q=0.9")
                .timeout(Duration::from_secs(15))
                .send()
                .await
                .map_err(|e| format!("Bing translator page request failed: {}", e))?;
            if !resp.status().is_success() {
                return Err(format!("Bing translator page returned HTTP {}", resp.status()));
            }
            let cookies: Vec<String> = resp
                .headers()
                .get_all(reqwest::header::SET_COOKIE)
                .iter()
                .filter_map(|v| v.to_str().ok())
                .filter_map(|raw| raw.split(';').next().map(str::trim))
                .filter(|kv| !kv.is_empty())
                .map(str::to_string)
                .collect();
            let cookie_header = (!cookies.is_empty()).then(|| cookies.join("; "));
            let html = resp
                .text()
                .await
                .map_err(|e| format!("Failed reading Bing translator page: {}", e))?;
            let (ig, iid_base, key, token) = parse_bing_web_session(&html)?;
            self.session = Some(BingWebSession {
                ig,
                iid_base,
                key,
                token,
                cookie_header,
                request_counter: 0,
                fetched_at: Instant::now(),
            });
        }

        let sess = self.session.as_mut().expect("session populated");
        sess.request_counter = sess.request_counter.saturating_add(1);
        Ok((
            sess.ig.clone(),
            sess.iid_base.clone(),
            sess.key.clone(),
            sess.token.clone(),
            sess.cookie_header.clone(),
            sess.request_counter,
        ))
    }
}

fn parse_bing_web_response(val: &Value) -> Result<String, (bool, String)> {
    if let Some(code) = val.get("statusCode").and_then(|v| v.as_i64()) {
        return Err((true, format!("Bing Web returned statusCode {}", code)));
    }
    val.as_array()
        .and_then(|arr| arr.first())
        .and_then(|item| item.get("translations"))
        .and_then(|v| v.as_array())
        .and_then(|arr| arr.first())
        .and_then(|t| t.get("text"))
        .and_then(|s| s.as_str())
        .map(str::to_string)
        .ok_or_else(|| (false, "Bing Web response missing translation text".to_string()))
}

async fn translate_single_bing_web(
    client: &reqwest::Client,
    session_cache: &mut BingTokenCache,
    text: &str,
) -> Result<String, String> {
    for attempt in 0..2 {
        let (ig, iid_base, key, token, cookie_header, counter) =
            session_cache.next_session_params(client).await?;
        let url = format!(
            "{}?isVertical=1&&IG={}&IID={}.{}",
            BING_WEB_TRANSLATE_URL, ig, iid_base, counter
        );
        let body = format!(
            "fromLang=en&to=vi&text={}&token={}&key={}",
            percent_encode(text),
            percent_encode(&token),
            percent_encode(&key)
        );

        let mut req = client
            .post(&url)
            .header("User-Agent", EDGE_USER_AGENT)
            .header("Content-Type", "application/x-www-form-urlencoded")
            .header("Origin", "https://www.bing.com")
            .header("Referer", BING_TRANSLATOR_PAGE_URL)
            .timeout(Duration::from_secs(25))
            .body(body);

        if let Some(ref cookie) = cookie_header {
            req = req.header(reqwest::header::COOKIE, cookie);
        }

        let resp = req
            .send()
            .await
            .map_err(|e| format!("Bing Web translate request failed: {}", e))?;
        let status = resp.status();
        if matches!(status.as_u16(), 401 | 403 | 429) {
            session_cache.invalidate();
            if attempt == 0 {
                continue;
            }
            return Err(format!("Bing Web session rejected (HTTP {})", status));
        }
        if !status.is_success() {
            return Err(format!("Bing Web translate returned HTTP {}", status));
        }

        let val: Value = resp
            .json()
            .await
            .map_err(|e| format!("Bing Web response JSON parse error: {}", e))?;
        match parse_bing_web_response(&val) {
            Ok(tr) => return Ok(tr),
            Err((retryable, msg)) => {
                if retryable {
                    session_cache.invalidate();
                    if attempt == 0 {
                        continue;
                    }
                }
                return Err(msg);
            }
        }
    }
    Err("Bing Web translate failed after session refresh".to_string())
}

async fn translate_batch_bing_edge(
    client: &reqwest::Client,
    token_cache: &mut BingTokenCache,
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
            if chunk_end > chunk_start && candidate.len() > 900 {
                break;
            }
            joined = candidate;
            chunk_end += 1;
        }

        let chunk_slice = &texts[chunk_start..chunk_end];
        let translated_joined = translate_single_bing_web(client, token_cache, &joined).await?;
        let parts: Vec<String> = translated_joined
            .split("<<<MCSEP>>>")
            .map(|p| p.trim().to_string())
            .collect();

        if parts.len() == chunk_slice.len() {
            results.extend(parts);
        } else {
            for item in chunk_slice {
                let single = translate_single_bing_web(client, token_cache, item).await?;
                results.push(single);
            }
        }
        chunk_start = chunk_end;
    }

    Ok(results)
}

fn parse_google_clients5_response(val: &Value) -> Result<String, String> {
    if let Some(s) = val
        .as_array()
        .and_then(|arr| arr.first())
        .and_then(|v| v.as_str())
    {
        return Ok(s.to_string());
    }
    if let Some(s) = val
        .as_array()
        .and_then(|arr| arr.first())
        .and_then(|v| v.as_array())
        .and_then(|inner| inner.first())
        .and_then(|v| v.as_str())
    {
        return Ok(s.to_string());
    }
    Err("Google Clients5 invalid response shape".to_string())
}

async fn translate_single_google_clients5(
    client: &reqwest::Client,
    text: &str,
) -> Result<String, String> {
    let url = format!("{}{}", GOOGLE_CLIENTS5_URL, percent_encode(text));
    let resp = client
        .get(&url)
        .header("User-Agent", EDGE_USER_AGENT)
        .timeout(Duration::from_secs(20))
        .send()
        .await
        .map_err(|e| format!("Google Clients5 failed: {}", e))?;
    if !resp.status().is_success() {
        return Err(format!("Google Clients5 returned HTTP {}", resp.status()));
    }
    let val: Value = resp
        .json()
        .await
        .map_err(|e| format!("Google Clients5 JSON parse error: {}", e))?;
    parse_google_clients5_response(&val)
}

async fn translate_batch_google_clients5(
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
        let translated_joined = translate_single_google_clients5(client, &joined).await?;
        let parts: Vec<String> = translated_joined
            .split("<<<MCSEP>>>")
            .map(|p| p.trim().to_string())
            .collect();

        if parts.len() == chunk_slice.len() {
            results.extend(parts);
        } else {
            for item in chunk_slice {
                let single = translate_single_google_clients5(client, item).await?;
                results.push(single);
            }
        }
        chunk_start = chunk_end;
    }

    Ok(results)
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

fn create_quests_backup(
    instance_dir: &Path,
    mc_dir: &Path,
    files: &[&QuestFileData],
) -> AppResult<String> {
    let backups_dir = instance_dir.join("backups");
    std::fs::create_dir_all(&backups_dir)?;
    let stamp = Local::now().format("%Y%m%d_%H%M%S");
    let backup_path = backups_dir.join(format!("quests_backup_{}.zip", stamp));
    let file = File::create(&backup_path)?;
    let mut writer = ZipWriter::new(file);
    let zip_opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

    for qf in files {
        let abs = qf.abs_path();
        let entry_name = abs
            .strip_prefix(mc_dir)
            .unwrap_or(abs)
            .to_string_lossy()
            .replace('\\', "/");
        writer.start_file(&entry_name, zip_opts)?;
        let content = std::fs::read(abs)?;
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
    legacy_vi_case: bool,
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
        let target_lang = if legacy_vi_case {
            "lang:vi_VN"
        } else {
            "lang:vi_vn"
        };
        if let Some(lang_line) = lines.iter_mut().find(|l| l.starts_with("lang:")) {
            if lang_line.trim() != target_lang {
                *lang_line = target_lang.to_string();
                changed = true;
            }
        } else {
            lines.push(target_lang.to_string());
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

fn build_advancements_datapack_bytes(
    entries: &[AdvancementEntryData],
    cache: &BTreeMap<String, String>,
    mc_version: &str,
) -> AppResult<(Vec<u8>, usize)> {
    let mut rendered_entries: Vec<(String, Vec<u8>)> = Vec::new();
    for ae in entries {
        let mut cloned = ae.raw_json.clone();
        let (_, applied) = process_advancement_json(&mut cloned, Some(cache));
        if applied > 0 {
            let bytes = serde_json::to_vec_pretty(&cloned)?;
            rendered_entries.push((ae.data_zip_path.clone(), bytes));
        }
    }
    if rendered_entries.is_empty() {
        return Ok((Vec::new(), 0));
    }

    let dp_format = data_pack_format_for_mc_version(mc_version);
    let mcmeta = serde_json::json!({
        "pack": {
            "pack_format": dp_format,
            "description": "Auto Vietnamese Mod Advancements (vi_vn) - Aetherium Launcher"
        }
    });

    let mut cursor = std::io::Cursor::new(Vec::new());
    {
        let mut writer = ZipWriter::new(&mut cursor);
        let zip_opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        writer.start_file("pack.mcmeta", zip_opts)?;
        writer.write_all(serde_json::to_string_pretty(&mcmeta)?.as_bytes())?;
        for (path, bytes) in &rendered_entries {
            writer.start_file(path, zip_opts)?;
            writer.write_all(bytes)?;
        }
        writer.finish()?;
    }

    Ok((cursor.into_inner(), rendered_entries.len()))
}

fn deploy_advancements_datapack(mc_dir: &Path, zip_bytes: &[u8]) -> AppResult<usize> {
    if zip_bytes.is_empty() {
        return Ok(0);
    }
    let dp_name = "Auto_Vietnamese_Advancements.zip";
    let mut written = 0usize;

    // 1. Existing saves/<world>/datapacks/
    let saves_dir = mc_dir.join("saves");
    if saves_dir.is_dir() {
        if let Ok(worlds) = std::fs::read_dir(&saves_dir) {
            for entry in worlds.flatten() {
                let world_dir = entry.path();
                if world_dir.is_dir() {
                    let dp_dir = world_dir.join("datapacks");
                    std::fs::create_dir_all(&dp_dir)?;
                    std::fs::write(dp_dir.join(dp_name), zip_bytes)?;
                    written += 1;
                }
            }
        }
    }

    // 2. Existing global datapack loader directories
    for loader_dir in [
        mc_dir.join("config").join("openloader").join("data"),
        mc_dir.join("global_packs").join("required_data"),
        mc_dir.join("config").join("paxi").join("datapacks"),
    ] {
        if loader_dir.is_dir() {
            std::fs::write(loader_dir.join(dp_name), zip_bytes)?;
            written += 1;
        }
    }

    // 3. Reference copy in .minecraft/datapacks/ for future worlds
    let ref_dp_dir = mc_dir.join("datapacks");
    std::fs::create_dir_all(&ref_dp_dir)?;
    std::fs::write(ref_dp_dir.join(dp_name), zip_bytes)?;
    written += 1;

    Ok(written)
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
                                    match translate_batch_google_clients5(client, &masked_inputs)
                                        .await
                                    {
                                        Ok(res) => ("google_c5", res),
                                        Err(c5_err) => {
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
                                                        "Batch {} tất cả provider lỗi (Bing: {}; GTX: {}; Clients5: {}; Lingva: {}).",
                                                        batch_idx + 1,
                                                        bing_err,
                                                        gtx_err,
                                                        c5_err,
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

    let mut patchouli_files_written = 0usize;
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
                let formatted_lang = format_legacy_lang(entries);
                let lang_lower = format!("assets/{}/lang/vi_vn.lang", ns);
                writer.start_file(&lang_lower, zip_opts)?;
                writer.write_all(formatted_lang.as_bytes())?;

                // MC 1.7.10 - 1.10 expects mixed-case vi_VN.lang
                let lang_mixed = format!("assets/{}/lang/vi_VN.lang", ns);
                writer.start_file(&lang_mixed, zip_opts)?;
                writer.write_all(formatted_lang.as_bytes())?;
            }
        }

        if options.include_ftb_quests {
            for pe in &extracted.patchouli_entries {
                let mut cloned = pe.raw_json.clone();
                let (_, applied) = process_patchouli_json(&mut cloned, Some(&cache));
                if applied > 0 {
                    writer.start_file(&pe.output_zip_path, zip_opts)?;
                    writer.write_all(serde_json::to_string_pretty(&cloned)?.as_bytes())?;
                    patchouli_files_written += 1;
                }
            }
        }
        writer.finish()?;
    }

    // Optional In-Game Quests translation + backup (FTB Quests, BetterQuesting, Heracles, HQM, Bountiful)
    let mut ftb_quest_files_updated = 0usize;
    let mut ftb_quest_strings_translated = 0usize;
    let mut ftb_backup_path: Option<String> = None;

    if options.include_ftb_quests && !extracted.quest_files.is_empty() {
        let systems_label = if extracted.detected_quest_systems.is_empty() {
            "Quests".to_string()
        } else {
            extracted.detected_quest_systems.join(", ")
        };
        emit_progress(
            app,
            instance_id,
            "ftb_quests",
            "cache",
            0,
            extracted.quest_files.len(),
            format!("Đang sao lưu và Việt hóa Quest In-game ({})...", systems_label),
        );
        let mc_dir = instance_dir.join(".minecraft");
        let in_place_files: Vec<&QuestFileData> = extracted
            .quest_files
            .iter()
            .filter(|f| f.is_in_place_editable())
            .collect();

        if !in_place_files.is_empty() {
            match create_quests_backup(instance_dir, &mc_dir, &in_place_files) {
                Ok(bpath) => ftb_backup_path = Some(bpath),
                Err(e) => {
                    return Err(AppError::from(format!(
                        "Không thể sao lưu file Quest trước khi sửa: {}",
                        e
                    )));
                }
            }
        }

        for qf in &extracted.quest_files {
            match qf {
                QuestFileData::FtbSnbt(ftb) => {
                    let (new_lines, hit_count) =
                        apply_ftb_hits_to_lines(&ftb.lines, &ftb.hits, &cache);
                    if hit_count == 0 {
                        continue;
                    }
                    let mut out = new_lines.join("\n");
                    out.push('\n');

                    match &ftb.kind {
                        FtbSnbtKind::QuestInline => {
                            std::fs::write(&ftb.abs_path, out)?;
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
                QuestFileData::JsonFile {
                    abs_path, system, ..
                } => {
                    let Ok(raw) = std::fs::read_to_string(abs_path) else {
                        continue;
                    };
                    let Ok(mut val) = serde_json::from_str::<Value>(&raw) else {
                        continue;
                    };
                    let (_, hit_count) =
                        process_json_quest_value(*system, &mut val, Some(&cache));
                    if hit_count == 0 {
                        continue;
                    }
                    let json_out = serde_json::to_string_pretty(&val)?;
                    std::fs::write(abs_path, json_out)?;
                    ftb_quest_strings_translated += hit_count;
                    ftb_quest_files_updated += 1;
                }
            }
        }
    }

    let mut advancement_files_written = 0usize;
    let mut advancement_datapacks_written = 0usize;
    if options.include_ftb_quests && !extracted.advancement_entries.is_empty() {
        let (dp_bytes, files_count) =
            build_advancements_datapack_bytes(&extracted.advancement_entries, &cache, mc_version)?;
        if files_count > 0 {
            advancement_files_written = files_count;
            advancement_datapacks_written =
                deploy_advancements_datapack(&instance_dir.join(".minecraft"), &dp_bytes)?;
        }
    }

    let options_path = instance_dir.join(".minecraft").join("options.txt");
    let options_updated = update_options_for_translation_pack(
        &options_path,
        &pack_file_name,
        options.auto_enable_pack,
        options.set_game_lang_vi,
        pack_format <= 2,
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
        patchouli_files_written,
        advancement_files_written,
        advancement_datapacks_written,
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
        assert_eq!(pack_format_for_mc_version("1.7.10"), 1);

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
            false,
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
            false,
        )
        .unwrap();
        assert!(!changed_again);

        // Legacy MC 1.7.10-1.10 case writes lang:vi_VN
        let changed_legacy = update_options_for_translation_pack(
            &options_path,
            "Auto_Vietnamese_Mods.zip",
            true,
            true,
            true,
        )
        .unwrap();
        assert!(changed_legacy);
        let legacy_updated = std::fs::read_to_string(&options_path).unwrap();
        assert!(legacy_updated.contains("lang:vi_VN"));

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

    #[test]
    fn test_betterquesting_gtnh_split_and_save_questdatabase() {
        let dir = unique_temp_dir("bq_gtnh");
        let inst_dir = dir.join("instance");
        let data_root = dir.join("data");
        let mc_dir = inst_dir.join(".minecraft");

        let ql_dir = mc_dir
            .join("config")
            .join("betterquesting")
            .join("DefaultQuests")
            .join("QuestLines")
            .join("AndSoItBegins");
        let save_bq_dir = mc_dir.join("saves").join("New").join("betterquesting");
        std::fs::create_dir_all(&ql_dir).unwrap();
        std::fs::create_dir_all(&save_bq_dir).unwrap();
        std::fs::create_dir_all(&data_root).unwrap();

        // Non-quest settings file must be skipped
        std::fs::write(
            mc_dir
                .join("config")
                .join("betterquesting")
                .join("DefaultQuests")
                .join("QuestSettings.json"),
            r#"{"betterquesting:10":{"pack_name:8":"GT-New-Horizons"}}"#,
        )
        .unwrap();

        let quest_line_path = ql_dir.join("QuestLine.json");
        std::fs::write(
            &quest_line_path,
            r#"{
              "properties:10": {
                "betterquesting:10": {
                  "name:8": "And So It Begins",
                  "desc:8": "Start your GregTech journey.",
                  "icon:10": { "id:8": "minecraft:stick", "tag:10": { "name:8": "KeepUntouched" } }
                }
              }
            }"#,
        )
        .unwrap();

        let save_db_path = save_bq_dir.join("QuestDatabase.json");
        std::fs::write(
            &save_db_path,
            r#"{
              "questDatabase:9": {
                "0:10": {
                  "properties:10": {
                    "betterquesting:10": {
                      "name:8": "Stone Tools",
                      "desc:8": "Craft flint tools first."
                    }
                  },
                  "tasks:9": {
                    "0:10": {
                      "requiredItems:9": { "0:10": { "id:8": "minecraft:flint" } }
                    }
                  }
                }
              }
            }"#,
        )
        .unwrap();

        let opts = TranslateInstanceOptions::default();
        let summary = scan_instance_translatables(&inst_dir, &data_root, &opts).unwrap();
        assert_eq!(summary.ftb_quest_files, 2);
        assert_eq!(summary.ftb_quest_strings, 4);
        assert_eq!(summary.detected_quest_systems, vec!["BetterQuesting".to_string()]);

        let mut cache = BTreeMap::new();
        cache.insert("And So It Begins".to_string(), "Mọi Thứ Bắt Đầu".to_string());
        cache.insert("Start your GregTech journey.".to_string(), "Bắt đầu hành trình GregTech.".to_string());
        cache.insert("Stone Tools".to_string(), "Công Cụ Đá".to_string());
        cache.insert("Craft flint tools first.".to_string(), "Chế tạo công cụ đá lửa trước.".to_string());

        for path in [&quest_line_path, &save_db_path] {
            let mut val: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
            let (_, count) = process_json_quest_value(JsonQuestSystem::BetterQuesting, &mut val, Some(&cache));
            assert_eq!(count, 2);
            std::fs::write(path, serde_json::to_string_pretty(&val).unwrap()).unwrap();
        }

        let ql_after = std::fs::read_to_string(&quest_line_path).unwrap();
        assert!(ql_after.contains("Mọi Thứ Bắt Đầu"));
        assert!(ql_after.contains("KeepUntouched"));

        let db_after = std::fs::read_to_string(&save_db_path).unwrap();
        assert!(db_after.contains("Công Cụ Đá"));
        assert!(db_after.contains("Chế tạo công cụ đá lửa trước."));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_heracles_and_hqm_quest_translation() {
        let dir = unique_temp_dir("heracles_hqm");
        let inst_dir = dir.join("instance");
        let data_root = dir.join("data");
        let mc_dir = inst_dir.join(".minecraft");

        let heracles_dir = mc_dir.join("config").join("heracles").join("quests").join("intro");
        let hqm_dir = mc_dir.join("config").join("hqm").join("default").join("sets");
        std::fs::create_dir_all(&heracles_dir).unwrap();
        std::fs::create_dir_all(&hqm_dir).unwrap();
        std::fs::create_dir_all(&data_root).unwrap();

        let heracles_path = heracles_dir.join("first_quest.json");
        std::fs::write(
            &heracles_path,
            r#"{
              "display": {
                "title": "First Steps",
                "subtitle": { "text": "Gather basic resources" },
                "description": [
                  "<h2>Welcome</h2>",
                  "<hr/>",
                  "<item id=\"minecraft:oak_log\"/>",
                  "Chop down a tree."
                ]
              },
              "tasks": {
                "chop_wood": { "type": "heracles:item", "title": "Oak Logs" }
              }
            }"#,
        )
        .unwrap();

        let hqm_path = hqm_dir.join("chapter1.json");
        std::fs::write(
            &hqm_path,
            r#"{
              "name": "Survival Set",
              "description": "Learn how to survive.",
              "quests": [
                {
                  "name": "Build Shelter",
                  "description": "Place walls and a door.",
                  "tasks": [
                    { "description": "Collect planks" }
                  ]
                }
              ]
            }"#,
        )
        .unwrap();

        let opts = TranslateInstanceOptions::default();
        let summary = scan_instance_translatables(&inst_dir, &data_root, &opts).unwrap();
        assert_eq!(summary.ftb_quest_files, 2);
        assert_eq!(summary.ftb_quest_strings, 10);
        assert_eq!(
            summary.detected_quest_systems,
            vec!["Heracles".to_string(), "HQM".to_string()]
        );

        let mut cache = BTreeMap::new();
        cache.insert("First Steps".to_string(), "Những Bước Đầu".to_string());
        cache.insert("Gather basic resources".to_string(), "Thu thập tài nguyên cơ bản".to_string());
        cache.insert("<h2>Welcome</h2>".to_string(), "<h2>Chào mừng</h2>".to_string());
        cache.insert("Chop down a tree.".to_string(), "Chặt một cái cây.".to_string());
        cache.insert("Oak Logs".to_string(), "Gỗ Sồi".to_string());
        cache.insert("Survival Set".to_string(), "Bộ Sinh Tồn".to_string());
        cache.insert("Learn how to survive.".to_string(), "Học cách sinh tồn.".to_string());
        cache.insert("Build Shelter".to_string(), "Xây Nơi Trú Ẩn".to_string());
        cache.insert("Place walls and a door.".to_string(), "Đặt tường và cửa.".to_string());
        cache.insert("Collect planks".to_string(), "Thu thập ván gỗ".to_string());

        let mut h_val: Value = serde_json::from_str(&std::fs::read_to_string(&heracles_path).unwrap()).unwrap();
        let (_, h_count) = process_json_quest_value(JsonQuestSystem::Heracles, &mut h_val, Some(&cache));
        assert_eq!(h_count, 5);
        assert_eq!(h_val["display"]["title"], "Những Bước Đầu");
        assert_eq!(h_val["display"]["description"][1], "<hr/>");
        assert_eq!(h_val["tasks"]["chop_wood"]["title"], "Gỗ Sồi");

        let mut q_val: Value = serde_json::from_str(&std::fs::read_to_string(&hqm_path).unwrap()).unwrap();
        let (_, q_count) = process_json_quest_value(JsonQuestSystem::Hqm, &mut q_val, Some(&cache));
        assert_eq!(q_count, 5);
        assert_eq!(q_val["quests"][0]["name"], "Xây Nơi Trú Ẩn");
        assert_eq!(q_val["quests"][0]["tasks"][0]["description"], "Thu thập ván gỗ");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_mask_patchouli_macros_and_long_ftb_image_token() {
        let long_img = "{image:custom_pack:textures/quests/very_long_folder_path_banner_example_image.png width:200 height:100 align:1}";
        let input = format!(
            "Craft $(item)Wooden Pickaxe$() with $(l:getting_started)guide$(/l) and {}",
            long_img
        );
        let (masked, tokens) = mask_placeholders(&input);

        assert!(!masked.contains("$(item)"));
        assert!(!masked.contains("$()"));
        assert!(!masked.contains("$(l:getting_started)"));
        assert!(!masked.contains("$(/l)"));
        assert!(!masked.contains("{image:"));
        assert_eq!(unmask_placeholders(&masked, &tokens), input);
    }

    #[test]
    fn test_ftb_quests_1_12_normal_and_compact_inline_snbt() {
        let dir = unique_temp_dir("ftb_112_compact");
        let inst_dir = dir.join("instance");
        let data_root = dir.join("data");
        let normal_dir = inst_dir
            .join(".minecraft")
            .join("config")
            .join("ftbquests")
            .join("normal")
            .join("chapters");
        std::fs::create_dir_all(&normal_dir).unwrap();
        std::fs::create_dir_all(&data_root).unwrap();

        let quest_snbt = normal_dir.join("chapter.snbt");
        std::fs::write(
            &quest_snbt,
            concat!(
                "{ id: \"1\", title: \"Craft Axe\", description: [\"Chop wood\", \"Make planks\"] }\n",
                "{ title: \"{\\\"text\\\":\\\"Click here\\\",\\\"color\\\":\\\"gold\\\"}\" }\n"
            ),
        )
        .unwrap();

        let opts = TranslateInstanceOptions::default();
        let summary = scan_instance_translatables(&inst_dir, &data_root, &opts).unwrap();
        assert_eq!(summary.ftb_quest_files, 1);
        assert_eq!(summary.ftb_quest_strings, 4);
        assert!(summary.detected_quest_systems.contains(&"FTB Quests".to_string()));

        let ftb_files = scan_ftb_quests(&inst_dir.join(".minecraft"));
        let mut cache = BTreeMap::new();
        cache.insert("Craft Axe".to_string(), "Chế Rìu".to_string());
        cache.insert("Chop wood".to_string(), "Chặt gỗ".to_string());
        cache.insert("Make planks".to_string(), "Làm ván gỗ".to_string());
        cache.insert("Click here".to_string(), "Nhấn vào đây".to_string());

        let (updated, count) =
            apply_ftb_hits_to_lines(&ftb_files[0].lines, &ftb_files[0].hits, &cache);
        assert_eq!(count, 4);
        let joined = updated.join("\n");
        assert!(joined.contains("title: \"Chế Rìu\""));
        assert!(joined.contains("\"Chặt gỗ\""));
        assert!(joined.contains("\"Làm ván gỗ\""));
        assert!(joined.contains("Nhấn vào đây"));
        assert!(joined.contains("gold"));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_patchouli_book_in_jar_translated_to_vi_vn() {
        let dir = unique_temp_dir("patchouli_jar");
        let inst_dir = dir.join("instance");
        let data_root = dir.join("data");
        let mods_dir = inst_dir.join(".minecraft").join("mods");
        std::fs::create_dir_all(&mods_dir).unwrap();
        std::fs::create_dir_all(&data_root).unwrap();

        let jar_path = mods_dir.join("botania_like.jar");
        {
            let file = File::create(&jar_path).unwrap();
            let mut writer = ZipWriter::new(file);
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            writer
                .start_file(
                    "data/botanialike/patchouli_books/lexicon/en_us/entries/basics/flowers.json",
                    opts,
                )
                .unwrap();
            writer
                .write_all(
                    br#"{
                      "name": "Mystical Flowers",
                      "pages": [
                        {
                          "type": "patchouli:text",
                          "title": "Gathering Petals",
                          "text": "Collect $(item)Mystical Petals$() from meadows."
                        }
                      ]
                    }"#,
                )
                .unwrap();
            writer.finish().unwrap();
        }

        let opts = TranslateInstanceOptions::default();
        let summary = scan_instance_translatables(&inst_dir, &data_root, &opts).unwrap();
        assert_eq!(summary.patchouli_files, 1);
        assert_eq!(summary.patchouli_strings, 3);
        assert!(summary
            .detected_quest_systems
            .contains(&"Patchouli Books".to_string()));

        let extracted = extract_instance_translatables(&inst_dir, &opts);
        let mut cache = BTreeMap::new();
        cache.insert("Mystical Flowers".to_string(), "Hoa Huyền Bí".to_string());
        cache.insert("Gathering Petals".to_string(), "Thu Thập Cánh Hoa".to_string());
        cache.insert(
            "Collect $(item)Mystical Petals$() from meadows.".to_string(),
            "Thu thập $(item)Cánh Hoa Huyền Bí$() từ đồng cỏ.".to_string(),
        );

        let pe = &extracted.patchouli_entries[0];
        assert_eq!(
            pe.output_zip_path,
            "assets/botanialike/patchouli_books/lexicon/vi_vn/entries/basics/flowers.json"
        );
        let mut cloned = pe.raw_json.clone();
        let (_, applied) = process_patchouli_json(&mut cloned, Some(&cache));
        assert_eq!(applied, 3);
        assert_eq!(cloned["name"], "Hoa Huyền Bí");
        assert_eq!(cloned["pages"][0]["title"], "Thu Thập Cánh Hoa");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_advancement_inline_vs_translate_key() {
        let dir = unique_temp_dir("advancement_jar");
        let inst_dir = dir.join("instance");
        let data_root = dir.join("data");
        let mc_dir = inst_dir.join(".minecraft");
        let mods_dir = mc_dir.join("mods");
        let world_dir = mc_dir.join("saves").join("MyWorld");
        std::fs::create_dir_all(&mods_dir).unwrap();
        std::fs::create_dir_all(&world_dir).unwrap();
        std::fs::create_dir_all(&data_root).unwrap();

        let jar_path = mods_dir.join("quest_adv.jar");
        {
            let file = File::create(&jar_path).unwrap();
            let mut writer = ZipWriter::new(file);
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            writer
                .start_file("data/myquestmod/advancements/root.json", opts)
                .unwrap();
            writer
                .write_all(
                    br#"{
                      "display": {
                        "title": "Age of Machines",
                        "description": { "text": "Build your first generator.", "extra": [" And power it!"] }
                      }
                    }"#,
                )
                .unwrap();
            writer
                .start_file("data/myquestmod/advancements/translated_via_lang.json", opts)
                .unwrap();
            writer
                .write_all(
                    br#"{
                      "display": {
                        "title": { "translate": "advancement.myquestmod.lang.title" },
                        "description": { "translate": "advancement.myquestmod.lang.desc" }
                      }
                    }"#,
                )
                .unwrap();
            writer.finish().unwrap();
        }

        let opts = TranslateInstanceOptions::default();
        let summary = scan_instance_translatables(&inst_dir, &data_root, &opts).unwrap();
        assert_eq!(summary.advancement_files, 1);
        assert_eq!(summary.advancement_strings, 3);
        assert!(summary
            .detected_quest_systems
            .contains(&"Advancements".to_string()));

        let extracted = extract_instance_translatables(&inst_dir, &opts);
        let mut cache = BTreeMap::new();
        cache.insert("Age of Machines".to_string(), "Kỷ Nguyên Máy Móc".to_string());
        cache.insert(
            "Build your first generator.".to_string(),
            "Chế tạo máy phát điện đầu tiên.".to_string(),
        );
        cache.insert(" And power it!".to_string(), " Và cấp nguồn cho nó!".to_string());

        let (dp_bytes, written_files) =
            build_advancements_datapack_bytes(&extracted.advancement_entries, &cache, "1.20.1")
                .unwrap();
        assert_eq!(written_files, 1);
        let dp_count = deploy_advancements_datapack(&mc_dir, &dp_bytes).unwrap();
        assert_eq!(dp_count, 2); // saves/MyWorld/datapacks + .minecraft/datapacks
        assert!(world_dir
            .join("datapacks")
            .join("Auto_Vietnamese_Advancements.zip")
            .is_file());
        assert!(mc_dir
            .join("datapacks")
            .join("Auto_Vietnamese_Advancements.zip")
            .is_file());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_external_txloader_and_resources_lang_scanned() {
        let dir = unique_temp_dir("external_lang");
        let inst_dir = dir.join("instance");
        let data_root = dir.join("data");
        let mc_dir = inst_dir.join(".minecraft");

        let res_lang = mc_dir.join("resources").join("customquests").join("lang");
        let tx_lang = mc_dir
            .join("config")
            .join("txloader")
            .join("load")
            .join("gtnh")
            .join("lang");
        std::fs::create_dir_all(&res_lang).unwrap();
        std::fs::create_dir_all(&tx_lang).unwrap();
        std::fs::create_dir_all(&data_root).unwrap();

        std::fs::write(res_lang.join("en_US.lang"), "quest.custom.title=Custom Quest Title\n")
            .unwrap();
        std::fs::write(
            tx_lang.join("en_us.json"),
            r#"{"gtnh.quest.1.desc":"Mine 64 Iron Ore"}"#,
        )
        .unwrap();

        let opts = TranslateInstanceOptions::default();
        let summary = scan_instance_translatables(&inst_dir, &data_root, &opts).unwrap();
        assert_eq!(summary.namespaces_found, 2);
        assert_eq!(summary.total_en_keys, 2);
        assert_eq!(summary.missing_unique_strings, 2);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_bountiful_quest_pool_translation() {
        let dir = unique_temp_dir("bountiful_quests");
        let inst_dir = dir.join("instance");
        let data_root = dir.join("data");
        let pools_dir = inst_dir
            .join(".minecraft")
            .join("config")
            .join("bountiful")
            .join("bounty_pools");
        std::fs::create_dir_all(&pools_dir).unwrap();
        std::fs::create_dir_all(&data_root).unwrap();

        let pool_path = pools_dir.join("farmer.json");
        std::fs::write(
            &pool_path,
            r#"{
              "content": {
                "wheat_bounty": {
                  "type": "item",
                  "content": "minecraft:wheat",
                  "name": "Harvest Fresh Wheat",
                  "unitWorth": 10
                }
              }
            }"#,
        )
        .unwrap();

        let opts = TranslateInstanceOptions::default();
        let summary = scan_instance_translatables(&inst_dir, &data_root, &opts).unwrap();
        assert_eq!(summary.ftb_quest_files, 1);
        assert_eq!(summary.ftb_quest_strings, 1);
        assert!(summary.detected_quest_systems.contains(&"Bountiful".to_string()));

        let mut cache = BTreeMap::new();
        cache.insert(
            "Harvest Fresh Wheat".to_string(),
            "Thu Hoạch Lúa Mì Tươi".to_string(),
        );
        let mut val: Value = serde_json::from_str(&std::fs::read_to_string(&pool_path).unwrap()).unwrap();
        let (_, count) = process_json_quest_value(JsonQuestSystem::Bountiful, &mut val, Some(&cache));
        assert_eq!(count, 1);
        assert_eq!(
            val["content"]["wheat_bounty"]["name"],
            "Thu Hoạch Lúa Mì Tươi"
        );
        assert_eq!(val["content"]["wheat_bounty"]["content"], "minecraft:wheat");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_parse_bing_web_session_extracts_ig_iid_key_and_token() {
        let html = r#"
            <html>
              <head><script>var _G={IG:"92C46D27568C47B7BC6AF84587AB845B"};</script></head>
              <body>
                <div data-iid="translator.5023"></div>
                <script>var params_AbusePreventionHelper = [1795995216605,"dEo7Av74kbi_abc",3600000];</script>
              </body>
            </html>
        "#;
        let (ig, iid, key, token) =
            parse_bing_web_session(html).expect("valid Bing Translator HTML should parse");
        assert_eq!(ig, "92C46D27568C47B7BC6AF84587AB845B");
        assert_eq!(iid, "translator.5023");
        assert_eq!(key, "1795995216605");
        assert_eq!(token, "dEo7Av74kbi_abc");

        assert!(parse_bing_web_session("<html>no credentials</html>").is_err());
        assert!(parse_bing_web_session(r#"IG:"ABC123""#).is_err());
    }

    #[test]
    fn test_parse_bing_and_clients5_responses() {
        let bing_ok = serde_json::json!([
            {
                "translations": [{"text": "Kiếm Sắt\n<<<MCSEP>>>\nCúp Kim Cương", "to": "vi"}],
                "detectedLanguage": {"language": "en"}
            }
        ]);
        assert_eq!(
            parse_bing_web_response(&bing_ok).unwrap(),
            "Kiếm Sắt\n<<<MCSEP>>>\nCúp Kim Cương"
        );

        let bing_err = serde_json::json!({"statusCode": 205, "errorMessage": "Invalid request"});
        let err = parse_bing_web_response(&bing_err).unwrap_err();
        assert!(err.0, "statusCode object should trigger session invalidation retry");

        let c5_flat = serde_json::json!(["Kiếm sắt"]);
        assert_eq!(parse_google_clients5_response(&c5_flat).unwrap(), "Kiếm sắt");

        let c5_nested = serde_json::json!([["Kiếm sắt", "en"]]);
        assert_eq!(parse_google_clients5_response(&c5_nested).unwrap(), "Kiếm sắt");

        assert!(parse_google_clients5_response(&serde_json::json!({})).is_err());
    }
}
