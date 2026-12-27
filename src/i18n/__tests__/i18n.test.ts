import { describe, expect, it } from 'vitest';
import { translate, translations } from '../index';

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys;
}

describe('i18n', () => {
  it('keeps vi.json and en.json keys in sync', () => {
    const viKeys = flattenKeys(translations.vi as unknown as Record<string, unknown>).sort();
    const enKeys = flattenKeys(translations.en as unknown as Record<string, unknown>).sort();
    expect(viKeys).toEqual(enKeys);
  });

  it('interpolates dollar signs literally without regex replacement bugs', () => {
    const out = translate('en', 'hello {name}', { name: '$&$100' });
    expect(out).toBe('hello $&$100');
  });
});
