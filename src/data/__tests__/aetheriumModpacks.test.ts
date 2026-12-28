import { describe, expect, it } from 'vitest';
import { AETHERIUM_MODPACKS } from '../aetheriumModpacks';

describe('AETHERIUM_MODPACKS', () => {
  it('contains all 6 official modpacks with unique IDs', () => {
    expect(AETHERIUM_MODPACKS.length).toBe(6);
    const ids = new Set(AETHERIUM_MODPACKS.map((p) => p.id));
    expect(ids.size).toBe(6);
  });

  it('has valid Modrinth refs, HTTPS icons, and server addresses for every pack', () => {
    for (const pack of AETHERIUM_MODPACKS) {
      expect(pack.name.trim().length).toBeGreaterThan(0);
      expect(pack.mcVersion.trim().length).toBeGreaterThan(0);
      expect(pack.iconUrl.startsWith('https://')).toBe(true);
      expect(pack.serverAddress.trim().length).toBeGreaterThan(0);
      expect(pack.mods.length).toBeGreaterThan(0);

      const seenProjects = new Set<string>();
      for (const m of pack.mods) {
        expect(m.projectId.length).toBeGreaterThan(0);
        expect(m.versionId.length).toBeGreaterThan(0);
        expect(seenProjects.has(m.projectId)).toBe(false);
        seenProjects.add(m.projectId);
      }
    }
  });
});
