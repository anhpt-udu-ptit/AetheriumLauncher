import vi from './vi.json';
import en from './en.json';

export type Language = 'vi' | 'en';

export const translations = {
  vi,
  en,
} as const;

function resolvePath(obj: unknown, path: string): string | undefined {
  const segments = path.split('.');
  let current: unknown = obj;
  for (const segment of segments) {
    if (
      current &&
      typeof current === 'object' &&
      segment in (current as Record<string, unknown>)
    ) {
      current = (current as Record<string, unknown>)[segment];
    } else {
      return undefined;
    }
  }
  return typeof current === 'string' ? current : undefined;
}

export function translate(
  lang: Language,
  key: string,
  vars?: Record<string, string | number>,
): string {
  const dict = translations[lang] ?? translations.vi;
  let value = resolvePath(dict, key) ?? resolvePath(translations.en, key) ?? key;

  if (vars) {
    for (const [varKey, varVal] of Object.entries(vars)) {
      value = value.replace(new RegExp(`\\{${varKey}\\}`, 'g'), () => String(varVal));
    }
  }

  return value;
}
