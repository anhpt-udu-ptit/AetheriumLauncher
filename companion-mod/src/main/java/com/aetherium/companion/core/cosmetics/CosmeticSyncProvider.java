package com.aetherium.companion.core.cosmetics;

import java.util.UUID;

/**
 * Extension point for future remote multiplayer cosmetic syncing (e.g. Cloudflare Workers API).
 */
public interface CosmeticSyncProvider {
    CosmeticLoadout getLoadout(UUID playerUuid);
}
