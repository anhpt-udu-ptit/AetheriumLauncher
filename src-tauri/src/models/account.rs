use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum AccountType {
    Microsoft,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum SkinVariant {
    Classic,
    Slim,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AccountProfile {
    pub id: String,
    pub username: String,
    pub uuid: String,
    pub account_type: AccountType,
    pub access_token: String,
    #[serde(default)]
    pub refresh_token: Option<String>,
    #[serde(default)]
    pub expires_at: Option<i64>,
    #[serde(default)]
    pub skin_url: Option<String>,
    #[serde(default)]
    pub cape_url: Option<String>,
    pub skin_variant: SkinVariant,
    #[serde(default)]
    pub auth_flow: Option<String>,
}

impl AccountProfile {
    /// Returns a clone safe to cross the Tauri IPC boundary (strips OAuth session tokens).
    pub fn redacted_for_ipc(&self) -> Self {
        let mut cloned = self.clone();
        cloned.access_token.clear();
        cloned.refresh_token = None;
        cloned
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeviceCodeResponse {
    pub user_code: String,
    pub device_code: String,
    pub verification_uri: String,
    pub expires_in: u64,
    pub interval: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MojangCapeInfo {
    pub id: String,
    pub state: String,
    pub url: String,
    pub alias: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MojangCosmeticsProfile {
    pub skin_url: Option<String>,
    pub skin_variant: SkinVariant,
    pub capes: Vec<MojangCapeInfo>,
    pub active_cape_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MojangSkinLookupResult {
    pub username: String,
    pub uuid: String,
    pub skin_url: String,
    pub variant: SkinVariant,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedSkinOutfit {
    pub id: String,
    pub name: String,
    pub skin_url: String,
    pub variant: SkinVariant,
    #[serde(default)]
    pub cape_id: Option<String>,
    #[serde(default)]
    pub cape_url: Option<String>,
    #[serde(default)]
    pub cape_alias: Option<String>,
    pub created_at: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_redacted_for_ipc_strips_tokens() {
        let profile = AccountProfile {
            id: "acc-1".to_string(),
            username: "Steve".to_string(),
            uuid: "8667ba71-b85a-4004-af54-457a9734eed7".to_string(),
            account_type: AccountType::Microsoft,
            access_token: "secret-access-token".to_string(),
            refresh_token: Some("secret-refresh-token".to_string()),
            expires_at: Some(123456789),
            skin_url: Some("https://example.com/skin.png".to_string()),
            cape_url: None,
            skin_variant: SkinVariant::Slim,
            auth_flow: None,
        };

        let safe = profile.redacted_for_ipc();
        assert!(safe.access_token.is_empty());
        assert!(safe.refresh_token.is_none());
        assert_eq!(safe.id, profile.id);
        assert_eq!(safe.username, profile.username);
        assert_eq!(safe.uuid, profile.uuid);
        assert_eq!(safe.skin_url, profile.skin_url);
        assert_eq!(safe.skin_variant, SkinVariant::Slim);
    }
}
