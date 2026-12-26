use std::time::Duration;

use futures::future::join_all;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::OnceCell;

use crate::error::AppResult;
use crate::services::content::ContentItem;
use crate::services::downloader::shared_http_client;

const MOJANG_NEWS_URL: &str = "https://launchercontent.mojang.com/news.json";
const FTB_API_BASE: &str = "https://api.feed-the-beast.com/v1/modpacks/public";
const TECHNIC_API_BASE: &str = "https://api.technicpack.net";
const ATLAUNCHER_ALL_PACKS_URL: &str = "https://api.atlauncher.com/v1/packs/full/all";

static ATLAUNCHER_CACHE: OnceCell<Vec<ContentItem>> = OnceCell::const_new();

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewsArticleItem {
    pub id: String,
    pub title: String,
    pub category: String,
    pub date: String,
    pub text: String,
    pub image_url: Option<String>,
    pub read_more_url: Option<String>,
}

fn percent_encode_query(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 2);
    for b in s.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

pub fn parse_mojang_news_json(raw: &str, limit: usize) -> Vec<NewsArticleItem> {
    let Ok(val) = serde_json::from_str::<Value>(raw) else {
        return Vec::new();
    };
    let Some(entries) = val.get("entries").and_then(|v| v.as_array()) else {
        return Vec::new();
    };

    entries
        .iter()
        .take(limit.clamp(1, 24))
        .enumerate()
        .map(|(idx, e)| {
            let id = e
                .get("id")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| format!("news-{}", idx));
            let title = e
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("Minecraft News")
                .to_string();
            let category = e
                .get("category")
                .and_then(|v| v.as_str())
                .unwrap_or("Update")
                .to_string();
            let date = e
                .get("date")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let text = e
                .get("text")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let image_url = e
                .get("newsPageImage")
                .and_then(|img| img.get("url"))
                .and_then(|v| v.as_str())
                .map(|u| {
                    if u.starts_with("http://") || u.starts_with("https://") {
                        u.to_string()
                    } else {
                        format!(
                            "https://launchercontent.mojang.com/{}",
                            u.trim_start_matches('/')
                        )
                    }
                });
            let read_more_url = e
                .get("readMoreLink")
                .and_then(|v| v.as_str())
                .filter(|s| s.starts_with("https://") || s.starts_with("http://"))
                .map(|s| s.to_string());

            NewsArticleItem {
                id,
                title,
                category,
                date,
                text,
                image_url,
                read_more_url,
            }
        })
        .collect()
}

pub async fn fetch_minecraft_news(limit: usize) -> AppResult<Vec<NewsArticleItem>> {
    let resp = shared_http_client()
        .get(MOJANG_NEWS_URL)
        .timeout(Duration::from_secs(12))
        .send()
        .await;
    match resp {
        Ok(r) if r.status().is_success() => {
            if let Ok(raw) = r.text().await {
                let items = parse_mojang_news_json(&raw, limit);
                if !items.is_empty() {
                    return Ok(items);
                }
            }
            Ok(Vec::new())
        }
        _ => Ok(Vec::new()),
    }
}

pub async fn search_ftb_modpacks(query: &str, limit: usize) -> AppResult<Vec<ContentItem>> {
    let capped = limit.clamp(1, 20);
    let list_url = if query.trim().is_empty() {
        format!("{}/modpack/popular/installs/{}", FTB_API_BASE, capped)
    } else {
        format!(
            "{}/modpack/search/{}?term={}",
            FTB_API_BASE,
            capped,
            percent_encode_query(query.trim())
        )
    };

    let resp = shared_http_client()
        .get(&list_url)
        .timeout(Duration::from_secs(15))
        .send()
        .await?
        .error_for_status()?;
    let val: Value = resp.json().await?;
    let ids: Vec<u64> = val
        .get("packs")
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(|n| n.as_u64()).take(12).collect())
        .unwrap_or_default();

    let client = shared_http_client();
    let futs = ids.into_iter().map(|id| async move {
        let detail_url = format!("{}/modpack/{}", FTB_API_BASE, id);
        let r = client
            .get(&detail_url)
            .timeout(Duration::from_secs(10))
            .send()
            .await
            .ok()?;
        if !r.status().is_success() {
            return None;
        }
        let d = r.json::<Value>().await.ok()?;
        let name = d.get("name").and_then(|v| v.as_str())?.to_string();
        let slug = name.to_ascii_lowercase().replace(' ', "-");
        let synopsis = d
            .get("synopsis")
            .or_else(|| d.get("description"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let author = d
            .get("authors")
            .and_then(|v| v.as_array())
            .and_then(|a| a.first())
            .and_then(|x| x.get("name"))
            .and_then(|v| v.as_str())
            .unwrap_or("FTB Team")
            .to_string();
        let installs = d.get("installs").and_then(|v| v.as_u64()).unwrap_or(0);
        let icon_url = d
            .get("art")
            .and_then(|v| v.as_array())
            .and_then(|arr| {
                arr.iter()
                    .find(|a| a.get("type").and_then(|t| t.as_str()) == Some("square"))
                    .or_else(|| arr.first())
            })
            .and_then(|a| a.get("url"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        let tags: Vec<String> = d
            .get("tags")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|t| t.get("name").and_then(|n| n.as_str()).map(|s| s.to_string()))
                    .take(4)
                    .collect()
            })
            .unwrap_or_default();

        Some(ContentItem {
            id: id.to_string(),
            slug,
            title: name,
            description: synopsis,
            author,
            downloads: installs,
            follows: d.get("plays").and_then(|v| v.as_u64()).unwrap_or(0),
            updated_at: None,
            client_side: Some("required".to_string()),
            server_side: Some("optional".to_string()),
            icon_url,
            project_type: "modpack".to_string(),
            source: "FTB".to_string(),
            latest_version_id: d
                .get("versions")
                .and_then(|v| v.as_array())
                .and_then(|arr| arr.last())
                .and_then(|ver| ver.get("id"))
                .and_then(|n| n.as_u64())
                .map(|n| n.to_string()),
            categories: tags,
            game_versions: Vec::new(),
            loaders: Vec::new(),
            selected_version_id: None,
        })
    });

    Ok(join_all(futs).await.into_iter().flatten().collect())
}

pub fn parse_technic_payload(raw: &str, limit: usize) -> Vec<ContentItem> {
    let Ok(val) = serde_json::from_str::<Value>(raw) else {
        return Vec::new();
    };
    let Some(arr) = val.get("modpacks").and_then(|v| v.as_array()) else {
        return Vec::new();
    };

    arr.iter()
        .take(limit.clamp(1, 30))
        .filter_map(|item| {
            let slug = item.get("slug")?.as_str()?.to_string();
            let title = item
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or(&slug)
                .to_string();
            let url = item
                .get("url")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            Some(ContentItem {
                id: slug.clone(),
                slug,
                title,
                description: if url.is_empty() {
                    "Technic Platform Modpack".to_string()
                } else {
                    url
                },
                author: "Technic".to_string(),
                downloads: 0,
                follows: 0,
                updated_at: None,
                client_side: Some("required".to_string()),
                server_side: Some("optional".to_string()),
                icon_url: item
                    .get("iconUrl")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .map(|s| s.to_string()),
                project_type: "modpack".to_string(),
                source: "Technic".to_string(),
                latest_version_id: None,
                categories: vec!["modpack".to_string()],
                game_versions: Vec::new(),
                loaders: Vec::new(),
                selected_version_id: None,
            })
        })
        .collect()
}

pub async fn search_technic_modpacks(query: &str, limit: usize) -> AppResult<Vec<ContentItem>> {
    let url = if query.trim().is_empty() {
        format!("{}/trending?build=aetherium", TECHNIC_API_BASE)
    } else {
        format!(
            "{}/search?q={}&build=aetherium",
            TECHNIC_API_BASE,
            percent_encode_query(query.trim())
        )
    };
    let resp = shared_http_client()
        .get(&url)
        .timeout(Duration::from_secs(15))
        .send()
        .await?
        .error_for_status()?;
    let raw = resp.text().await?;
    Ok(parse_technic_payload(&raw, limit))
}

pub fn parse_atlauncher_payload(raw: &str) -> Vec<ContentItem> {
    let Ok(val) = serde_json::from_str::<Value>(raw) else {
        return Vec::new();
    };
    let Some(arr) = val.get("data").and_then(|v| v.as_array()) else {
        return Vec::new();
    };

    arr.iter()
        .filter_map(|item| {
            let id = item.get("id").and_then(|v| v.as_u64())?;
            let title = item.get("name").and_then(|v| v.as_str())?.to_string();
            let slug = item
                .get("safeName")
                .and_then(|v| v.as_str())
                .unwrap_or(&title)
                .to_ascii_lowercase();
            let description = item
                .get("description")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let versions: Vec<String> = item
                .get("versions")
                .and_then(|v| v.as_array())
                .map(|vs| {
                    vs.iter()
                        .filter_map(|ver| {
                            ver.get("minecraft")
                                .and_then(|m| m.as_str())
                                .map(|s| s.to_string())
                        })
                        .take(3)
                        .collect()
                })
                .unwrap_or_default();

            Some(ContentItem {
                id: id.to_string(),
                slug,
                title,
                description,
                author: "ATLauncher".to_string(),
                downloads: 0,
                follows: 0,
                updated_at: None,
                client_side: Some("required".to_string()),
                server_side: Some("optional".to_string()),
                icon_url: None,
                project_type: "modpack".to_string(),
                source: "ATLauncher".to_string(),
                latest_version_id: None,
                categories: vec!["modpack".to_string()],
                game_versions: versions,
                loaders: Vec::new(),
                selected_version_id: None,
            })
        })
        .collect()
}

pub async fn search_atlauncher_modpacks(query: &str, limit: usize) -> AppResult<Vec<ContentItem>> {
    let all = ATLAUNCHER_CACHE
        .get_or_init(|| async {
            let Ok(resp) = shared_http_client()
                .get(ATLAUNCHER_ALL_PACKS_URL)
                .timeout(Duration::from_secs(20))
                .send()
                .await
            else {
                return Vec::new();
            };
            if !resp.status().is_success() {
                return Vec::new();
            }
            match resp.text().await {
                Ok(raw) => parse_atlauncher_payload(&raw),
                Err(_) => Vec::new(),
            }
        })
        .await;

    let q = query.trim().to_ascii_lowercase();
    let capped = limit.clamp(1, 30);
    let filtered: Vec<ContentItem> = all
        .iter()
        .filter(|p| {
            q.is_empty()
                || p.title.to_ascii_lowercase().contains(&q)
                || p.description.to_ascii_lowercase().contains(&q)
        })
        .take(capped)
        .cloned()
        .collect();
    Ok(filtered)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_mojang_news_json() {
        let sample = r#"{
            "entries": [{
                "id": "entry-1",
                "title": "Minecraft 1.21.5 Update",
                "category": "Minecraft: Java Edition",
                "date": "2026-01-01",
                "text": "Spring to Life drop is here!",
                "newsPageImage": { "url": "/images/spring.jpg" },
                "readMoreLink": "https://www.minecraft.net/article/test"
            }]
        }"#;
        let items = parse_mojang_news_json(sample, 5);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].title, "Minecraft 1.21.5 Update");
        assert_eq!(
            items[0].image_url.as_deref(),
            Some("https://launchercontent.mojang.com/images/spring.jpg")
        );
    }

    #[test]
    fn test_parse_technic_and_atlauncher_payloads() {
        let technic_raw = r#"{
            "modpacks": [{ "slug": "tekkit-2", "name": "Tekkit 2", "url": "https://www.technicpack.net/modpack/tekkit-2" }]
        }"#;
        let t_items = parse_technic_payload(technic_raw, 10);
        assert_eq!(t_items.len(), 1);
        assert_eq!(t_items[0].source, "Technic");
        assert_eq!(t_items[0].title, "Tekkit 2");

        let atl_raw = r#"{
            "data": [{ "id": 42, "name": "SkyFactory 4", "safeName": "SkyFactory4", "description": "Skyblock", "versions": [{"minecraft": "1.12.2"}] }]
        }"#;
        let a_items = parse_atlauncher_payload(atl_raw);
        assert_eq!(a_items.len(), 1);
        assert_eq!(a_items[0].source, "ATLauncher");
        assert_eq!(a_items[0].game_versions, vec!["1.12.2".to_string()]);
    }
}
