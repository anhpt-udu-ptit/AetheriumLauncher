use serde::{Deserialize, Serialize};

use crate::error::AppResult;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemMediaSession {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub source_app: String,
    pub is_playing: bool,
    pub can_play_pause: bool,
    pub can_next: bool,
    pub can_previous: bool,
    pub thumbnail_data_url: Option<String>,
}

pub fn normalize_source_app(raw: &str) -> String {
    let lower = raw.to_lowercase();
    if lower.contains("spotify") {
        "Spotify".to_string()
    } else if lower.contains("chrome") {
        "Chrome".to_string()
    } else if lower.contains("msedge") || lower.contains("edge") {
        "Edge".to_string()
    } else if lower.contains("firefox") {
        "Firefox".to_string()
    } else if lower.contains("music") || lower.contains("itunes") {
        "Music".to_string()
    } else if raw.trim().is_empty() {
        "Media".to_string()
    } else {
        raw.split('!')
            .next()
            .unwrap_or(raw)
            .rsplit(['.', '\\', '/'])
            .next()
            .unwrap_or("Media")
            .to_string()
    }
}

pub fn detect_image_mime(bytes: &[u8]) -> &'static str {
    if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        "image/png"
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        "image/webp"
    } else {
        "image/jpeg"
    }
}

#[cfg(windows)]
mod imp {
    use std::sync::{Mutex, OnceLock};

    use base64::{engine::general_purpose::STANDARD, Engine as _};
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };
    use windows::Storage::Streams::{DataReader, IRandomAccessStreamReference};
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

    use super::{detect_image_mime, normalize_source_app, SystemMediaSession};
    use crate::error::AppResult;

    const MAX_THUMBNAIL_BYTES: u64 = 4_000_000;

    static THUMB_CACHE: OnceLock<Mutex<Option<(String, Option<String>)>>> = OnceLock::new();

    fn init_com() {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
    }

    fn pick_best_session(
        manager: &GlobalSystemMediaTransportControlsSessionManager,
    ) -> Option<GlobalSystemMediaTransportControlsSession> {
        if let Ok(sessions) = manager.GetSessions() {
            let mut first_playing: Option<GlobalSystemMediaTransportControlsSession> = None;
            let count = sessions.Size().unwrap_or(0);
            for i in 0..count {
                if let Ok(sess) = sessions.GetAt(i) {
                    let is_playing = sess
                        .GetPlaybackInfo()
                        .and_then(|info| info.PlaybackStatus())
                        .map(|st| st == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
                        .unwrap_or(false);
                    if is_playing {
                        let app_id = sess
                            .SourceAppUserModelId()
                            .map(|s| s.to_string().to_lowercase())
                            .unwrap_or_default();
                        if app_id.contains("spotify") {
                            return Some(sess);
                        }
                        if first_playing.is_none() {
                            first_playing = Some(sess);
                        }
                    }
                }
            }
            if first_playing.is_some() {
                return first_playing;
            }
        }
        manager.GetCurrentSession().ok()
    }

    fn read_thumbnail_data_url(thumb_ref: &IRandomAccessStreamReference) -> Option<String> {
        let stream = thumb_ref.OpenReadAsync().ok()?.join().ok()?;
        let size = stream.Size().ok()?;
        if size == 0 || size > MAX_THUMBNAIL_BYTES {
            return None;
        }
        let input = stream.GetInputStreamAt(0).ok()?;
        let reader = DataReader::CreateDataReader(&input).ok()?;
        let loaded = reader.LoadAsync(size as u32).ok()?.join().ok()?;
        if loaded == 0 {
            return None;
        }
        let mut buf = vec![0u8; loaded as usize];
        reader.ReadBytes(&mut buf).ok()?;
        let mime = detect_image_mime(&buf);
        Some(format!("data:{};base64,{}", mime, STANDARD.encode(&buf)))
    }

    pub fn get_session() -> AppResult<Option<SystemMediaSession>> {
        init_com();
        let manager = match GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .and_then(|op| op.join())
        {
            Ok(m) => m,
            Err(_) => return Ok(None),
        };
        let Some(session) = pick_best_session(&manager) else {
            return Ok(None);
        };

        let props = match session.TryGetMediaPropertiesAsync().and_then(|op| op.join()) {
            Ok(p) => p,
            Err(_) => return Ok(None),
        };

        let title = props.Title().map(|s| s.to_string()).unwrap_or_default();
        if title.trim().is_empty() {
            return Ok(None);
        }
        let artist = props.Artist().map(|s| s.to_string()).unwrap_or_default();
        let album = props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default();
        let source_app = session
            .SourceAppUserModelId()
            .map(|s| normalize_source_app(&s.to_string()))
            .unwrap_or_else(|_| "Media".to_string());

        let (is_playing, can_play_pause, can_next, can_previous) = match session.GetPlaybackInfo() {
            Ok(info) => {
                let playing = info
                    .PlaybackStatus()
                    .map(|st| st == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
                    .unwrap_or(false);
                match info.Controls() {
                    Ok(ctrl) => {
                        let play_pause = ctrl.IsPlayEnabled().unwrap_or(false)
                            || ctrl.IsPauseEnabled().unwrap_or(false);
                        let next = ctrl.IsNextEnabled().unwrap_or(false);
                        let prev = ctrl.IsPreviousEnabled().unwrap_or(false);
                        (playing, play_pause, next, prev)
                    }
                    Err(_) => (playing, true, true, true),
                }
            }
            Err(_) => (false, true, true, true),
        };

        let cache_key = format!("{}|{}|{}", source_app, title, artist);
        let cache = THUMB_CACHE.get_or_init(|| Mutex::new(None));
        let thumbnail_data_url = {
            let guard = cache.lock().unwrap();
            if let Some((ref cached_key, ref cached_url)) = *guard {
                if cached_key == &cache_key {
                    cached_url.clone()
                } else {
                    drop(guard);
                    let fetched = props
                        .Thumbnail()
                        .ok()
                        .and_then(|t| read_thumbnail_data_url(&t));
                    *cache.lock().unwrap() = Some((cache_key, fetched.clone()));
                    fetched
                }
            } else {
                drop(guard);
                let fetched = props
                    .Thumbnail()
                    .ok()
                    .and_then(|t| read_thumbnail_data_url(&t));
                *cache.lock().unwrap() = Some((cache_key, fetched.clone()));
                fetched
            }
        };

        Ok(Some(SystemMediaSession {
            title,
            artist,
            album,
            source_app,
            is_playing,
            can_play_pause,
            can_next,
            can_previous,
            thumbnail_data_url,
        }))
    }

    pub fn control(action: &str) -> AppResult<bool> {
        init_com();
        let manager = match GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .and_then(|op| op.join())
        {
            Ok(m) => m,
            Err(_) => return Ok(false),
        };
        let Some(session) = pick_best_session(&manager) else {
            return Ok(false);
        };

        let ok = match action {
            "play_pause" => session
                .TryTogglePlayPauseAsync()
                .and_then(|op| op.join())
                .unwrap_or(false),
            "next" => session
                .TrySkipNextAsync()
                .and_then(|op| op.join())
                .unwrap_or(false),
            "previous" => session
                .TrySkipPreviousAsync()
                .and_then(|op| op.join())
                .unwrap_or(false),
            _ => false,
        };
        Ok(ok)
    }
}

pub fn get_system_media_session() -> AppResult<Option<SystemMediaSession>> {
    #[cfg(windows)]
    {
        imp::get_session()
    }
    #[cfg(not(windows))]
    {
        Ok(None)
    }
}

pub fn control_system_media(action: &str) -> AppResult<bool> {
    #[cfg(windows)]
    {
        imp::control(action)
    }
    #[cfg(not(windows))]
    {
        let _ = action;
        Ok(false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_source_app() {
        assert_eq!(normalize_source_app("Spotify.exe"), "Spotify");
        assert_eq!(normalize_source_app("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify"), "Spotify");
        assert_eq!(normalize_source_app("chrome.exe"), "Chrome");
        assert_eq!(normalize_source_app("MSEdge"), "Edge");
        assert_eq!(normalize_source_app(""), "Media");
    }

    #[test]
    fn test_detect_image_mime() {
        assert_eq!(
            detect_image_mime(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00]),
            "image/png"
        );
        assert_eq!(detect_image_mime(b"RIFF1234WEBPxxxx"), "image/webp");
        assert_eq!(detect_image_mime(&[0xFF, 0xD8, 0xFF, 0xE0]), "image/jpeg");
    }
}
