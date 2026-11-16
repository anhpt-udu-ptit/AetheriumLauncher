use crate::error::{AppError, AppResult};
use crate::models::account::{AccountProfile, AccountType, SkinVariant};

/// Normalizes a UUID string by removing hyphens and converting to lowercase.
pub(crate) fn normalize_uuid(uuid: &str) -> String {
    uuid.trim().replace('-', "").to_lowercase()
}

/// Generates a deterministic UUID v3 for an offline Minecraft player from `"OfflinePlayer:{username}"`.
pub fn generate_offline_uuid(username: &str) -> String {
    let input = format!("OfflinePlayer:{}", username);
    let mut bytes = md5::compute(input.as_bytes()).0;
    // Set version to 3 (MD5 name-based) and variant to RFC 4122.
    bytes[6] = (bytes[6] & 0x0f) | 0x30;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    uuid::Uuid::from_bytes(bytes).hyphenated().to_string()
}

/// Creates a new Offline `AccountProfile` with a deterministic UUID v3.
pub fn create_offline_profile(
    username: &str,
    skin_variant: SkinVariant,
    local_skin_enabled: bool,
) -> AppResult<AccountProfile> {
    let trimmed = username.trim();
    if trimmed.is_empty() {
        return Err(AppError::from("Offline username cannot be empty"));
    }

    let uuid = generate_offline_uuid(trimmed);
    Ok(AccountProfile {
        id: uuid::Uuid::new_v4().to_string(),
        username: trimmed.to_string(),
        uuid,
        account_type: AccountType::Offline,
        access_token: uuid::Uuid::new_v4().simple().to_string(),
        refresh_token: None,
        expires_at: None,
        skin_url: None,
        cape_url: None,
        skin_variant,
        yggdrasil_auth_url: None,
        local_skin_enabled,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::{Uuid, Variant};

    #[test]
    fn test_generate_offline_uuid_steve_and_notch() {
        let steve_uuid = generate_offline_uuid("Steve");
        let notch_uuid = generate_offline_uuid("Notch");

        assert_eq!(steve_uuid.len(), 36);
        assert_eq!(notch_uuid.len(), 36);
        assert_ne!(steve_uuid, notch_uuid);

        // Deterministic across repeated invocations.
        assert_eq!(steve_uuid, generate_offline_uuid("Steve"));
        assert_eq!(notch_uuid, generate_offline_uuid("Notch"));

        let parsed_steve = Uuid::parse_str(&steve_uuid).expect("Steve UUID must be valid");
        let parsed_notch = Uuid::parse_str(&notch_uuid).expect("Notch UUID must be valid");

        assert_eq!(parsed_steve.get_version_num(), 3);
        assert_eq!(parsed_steve.get_variant(), Variant::RFC4122);
        assert_eq!(parsed_notch.get_version_num(), 3);
        assert_eq!(parsed_notch.get_variant(), Variant::RFC4122);
    }

    #[test]
    fn test_create_offline_profile() {
        let profile = create_offline_profile("  Steve  ", SkinVariant::Slim, true)
            .expect("Valid username should create profile");
        assert_eq!(profile.username, "Steve");
        assert_eq!(profile.uuid, generate_offline_uuid("Steve"));
        assert_eq!(profile.account_type, AccountType::Offline);
        assert_eq!(profile.skin_variant, SkinVariant::Slim);
        assert!(profile.local_skin_enabled);

        let err = create_offline_profile("   ", SkinVariant::Classic, false);
        assert!(err.is_err());
    }
}
