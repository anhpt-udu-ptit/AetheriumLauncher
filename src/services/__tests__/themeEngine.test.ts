import { describe, expect, it } from 'vitest';
import { normalizeKitId, parseAetheriumThemeJson } from '../themeEngine';

describe('themeEngine', () => {
  it('normalizes unknown kit ids to aether-prismatic', () => {
    expect(normalizeKitId('aether-pearl')).toBe('aether-pearl');
    expect(normalizeKitId('aether-prismatic')).toBe('aether-prismatic');
    expect(normalizeKitId('legacy-unknown-kit')).toBe('aether-prismatic');
    expect(normalizeKitId('')).toBe('aether-prismatic');
  });

  it('parses valid theme json and falls back safely for unknown base_kit', () => {
    const raw = JSON.stringify({
      name: 'Test Theme',
      base_kit: 'aether-pearl',
      tokens: { accent: '#0EA5E9', radiusCard: 12 },
    });
    const parsed = parseAetheriumThemeJson(raw);
    expect(parsed.base_kit).toBe('aether-pearl');
    expect(parsed.tokens.accent).toBe('#0EA5E9');
    expect(parsed.tokens.radiusCard).toBe(12);
  });

  it('throws on invalid JSON input', () => {
    expect(() => parseAetheriumThemeJson('{invalid json')).toThrow();
  });
});
