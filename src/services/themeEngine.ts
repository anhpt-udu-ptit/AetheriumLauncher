import type {
  CustomThemeFile,
  ThemeFontPairing,
  ThemeShadowStyle,
  ThemeTokens,
  UiverseKitId,
  UiverseKitPreset,
} from '../types/theme';

export const FONT_PAIRINGS: Record<
  ThemeFontPairing,
  { label: string; display: string; body: string; mono: string }
> = {
  pixel: {
    label: '16-Bit Pixel RPG (Chakra Petch + Be Vietnam Pro)',
    display: "'Chakra Petch', 'Space Grotesk', 'Be Vietnam Pro', 'Plus Jakarta Sans', 'Segoe UI', sans-serif",
    body: "'Be Vietnam Pro', 'Plus Jakarta Sans', 'Inter', 'Segoe UI', sans-serif",
    mono: "'JetBrains Mono', monospace",
  },
  modern: {
    label: 'Apple Optical (Be Vietnam Pro + Plus Jakarta + JetBrains)',
    display: "'Be Vietnam Pro', 'Plus Jakarta Sans', 'Inter', 'Segoe UI', sans-serif",
    body: "'Be Vietnam Pro', 'Plus Jakarta Sans', 'Inter', 'Segoe UI', sans-serif",
    mono: "'JetBrains Mono', monospace",
  },
  editorial: {
    label: 'Editorial Brutalist (Space Grotesk + Be Vietnam Pro)',
    display: "'Space Grotesk', 'Be Vietnam Pro', 'Plus Jakarta Sans', 'Segoe UI', sans-serif",
    body: "'Be Vietnam Pro', 'Plus Jakarta Sans', 'Inter', 'Segoe UI', sans-serif",
    mono: "'JetBrains Mono', monospace",
  },
  hud: {
    label: 'Precision HUD (Space Grotesk + Be Vietnam Pro + Mono)',
    display: "'Space Grotesk', 'Be Vietnam Pro', 'Inter', 'Segoe UI', sans-serif",
    body: "'Be Vietnam Pro', 'Inter', 'Segoe UI', sans-serif",
    mono: "'JetBrains Mono', monospace",
  },
};

export const UIVERSE_KIT_PRESETS: Record<UiverseKitId, UiverseKitPreset> = {
  'aether-prismatic': {
    id: 'aether-prismatic',
    name: 'Obsidian Dark',
    sourceRef: 'Aetherium Obsidian',
    isLight: false,
    badge: 'DARK',
    descriptionVi:
      'Giao diện tối nhám Obsidian tinh gọn với độ tương phản cao, nút khởi chạy Emerald nổi bật và không nhiễu nền.',
    descriptionEn:
      'Refined matte Obsidian dark gaming interface with crisp contrast, signature Emerald play CTA, and zero visual noise.',
    previewColors: {
      canvas: '#0B0C10',
      surface: '#13151C',
      accent: '#22C55E',
      accentSecondary: '#38BDF8',
      text: '#F3F5F8',
      border: '#252936',
    },
    defaultTokens: {
      bgCanvas: '#0B0C10',
      bgSurface: '#13151C',
      bgElevated: '#1A1D27',
      bgGlass: 'rgba(13, 14, 19, 0.88)',
      textPrimary: '#F3F5F8',
      textSecondary: '#9CA3B4',
      textMuted: '#646C7F',
      accent: '#38BDF8',
      accentHover: '#7DD3FC',
      accentSecondary: '#818CF8',
      accentContrast: '#06131C',
      danger: '#EF4444',
      borderColor: 'rgba(255, 255, 255, 0.065)',
      borderStrong: 'rgba(255, 255, 255, 0.14)',
      borderWidth: 1,
      radiusCard: 14,
      radiusControl: 9,
      radiusPill: 9999,
      shadowStyle: 'flat',
      shadowColor: 'rgba(0, 0, 0, 0.42)',
      backdropBlurEnabled: true,
      backdropBlurAmount: 16,
      fontPairing: 'editorial',
      fontDisplay: FONT_PAIRINGS.editorial.display,
      fontBody: FONT_PAIRINGS.editorial.body,
      fontMono: FONT_PAIRINGS.editorial.mono,
      wallpaperUrl: '',
      wallpaperOpacity: 0.22,
    },
  },
  'aether-pearl': {
    id: 'aether-pearl',
    name: 'Pearl Light',
    sourceRef: 'Aetherium Light',
    isLight: true,
    badge: 'LIGHT',
    descriptionVi:
      'Giao diện sáng tối giản, sắc nét với nền xám ngọc dịu mắt và điểm nhấn Emerald/Sky tinh tế.',
    descriptionEn:
      'Crisp, minimal light interface with soft pearl surfaces and subtle Emerald/Sky accents.',
    previewColors: {
      canvas: '#E2E8F0',
      surface: '#FFFFFF',
      accent: '#10B981',
      accentSecondary: '#0284C7',
      text: '#0F172A',
      border: '#CBD5E1',
    },
    defaultTokens: {
      bgCanvas: '#E2E8F0',
      bgSurface: '#FFFFFF',
      bgElevated: '#EBF0F7',
      bgGlass: 'rgba(255, 255, 255, 0.92)',
      textPrimary: '#0F172A',
      textSecondary: '#334155',
      textMuted: '#475569',
      accent: '#0284C7',
      accentHover: '#0369A1',
      accentSecondary: '#4F46E5',
      accentContrast: '#FFFFFF',
      danger: '#DC2626',
      borderColor: 'rgba(15, 23, 42, 0.16)',
      borderStrong: 'rgba(15, 23, 42, 0.30)',
      borderWidth: 1,
      radiusCard: 14,
      radiusControl: 9,
      radiusPill: 9999,
      shadowStyle: 'flat',
      shadowColor: 'rgba(15, 23, 42, 0.12)',
      backdropBlurEnabled: true,
      backdropBlurAmount: 16,
      fontPairing: 'modern',
      fontDisplay: FONT_PAIRINGS.modern.display,
      fontBody: FONT_PAIRINGS.modern.body,
      fontMono: FONT_PAIRINGS.modern.mono,
      wallpaperUrl: '',
      wallpaperOpacity: 0.18,
    },
  },
};

const ALL_OVERRIDE_VARS = [
  '--ui-bg-canvas',
  '--ui-bg-surface',
  '--ui-bg-elevated',
  '--ui-bg-glass',
  '--ui-text-primary',
  '--ui-text-secondary',
  '--ui-text-muted',
  '--ui-accent',
  '--ui-accent-hover',
  '--ui-accent-soft',
  '--ui-accent-secondary',
  '--ui-accent-contrast',
  '--ui-danger',
  '--ui-border-color',
  '--ui-border-strong',
  '--ui-border-width',
  '--ui-radius-card',
  '--ui-radius-control',
  '--ui-radius-pill',
  '--ui-shadow-color',
  '--ui-shadow-card',
  '--ui-shadow-control',
  '--ui-shadow-control-active',
  '--ui-active-transform',
  '--ui-backdrop-blur',
  '--ui-font-display',
  '--ui-font-body',
  '--ui-font-mono',
  '--ui-wallpaper-url',
  '--ui-wallpaper-opacity',
];

function computeShadowTokens(
  style: ThemeShadowStyle,
  shadowColor: string,
  accent: string,
): {
  card: string;
  control: string;
  active: string;
  transform: string;
} {
  switch (style) {
    case 'pixel-offset':
      return {
        card: `4px 4px 0px ${shadowColor}`,
        control: `3px 3px 0px ${shadowColor}`,
        active: `1px 1px 0px ${shadowColor}`,
        transform: 'translate(2px, 2px)',
      };
    case 'frosted-bevel':
      return {
        card: `inset 0 1px 0 rgba(255, 255, 255, 0.85), 0 12px 32px ${shadowColor}`,
        control: `inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 4px 12px ${shadowColor}`,
        active: `inset 0 1px 2px ${shadowColor}`,
        transform: 'scale(0.985)',
      };
    case 'prismatic-glow':
      return {
        card: `inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 16px 40px ${shadowColor}`,
        control: `inset 0 1px 0 rgba(255, 255, 255, 0.16), 0 0 20px ${accent}38`,
        active: 'inset 0 1px 3px rgba(0, 0, 0, 0.4)',
        transform: 'scale(0.985)',
      };
    case 'flat':
    default:
      return {
        card: `0 4px 20px ${shadowColor}`,
        control: 'none',
        active: 'none',
        transform: 'translateY(1px)',
      };
  }
}

export type AetheriumLogoVariant =
  | 'pixel-16bit'
  | 'aether-glass'
  | 'technical-hud'
  | 'master';

export function getLogoVariantForKit(
  _kitId: UiverseKitId | string | undefined | null,
): Exclude<AetheriumLogoVariant, 'master'> {
  return 'aether-glass';
}

export function normalizeKitId(kitId: string | undefined | null): UiverseKitId {
  if (kitId === 'aether-pearl') {
    return 'aether-pearl';
  }
  return 'aether-prismatic';
}

export function getRadiusPresetTokens(
  preset: 'pixel' | 'sharp' | 'rounded' | 'pill',
): Partial<ThemeTokens> {
  switch (preset) {
    case 'pixel':
      return { radiusCard: 4, radiusControl: 2, radiusPill: 4 };
    case 'sharp':
      return { radiusCard: 8, radiusControl: 6, radiusPill: 6 };
    case 'rounded':
      return { radiusCard: 16, radiusControl: 12, radiusPill: 9999 };
    case 'pill':
      return { radiusCard: 24, radiusControl: 16, radiusPill: 9999 };
  }
}

const CSS_COLOR_REGEX =
  /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla|oklch|oklab)\([0-9.,%\s/+-]+\)|color-mix\([0-9a-zA-Z#.,%\s()-]+\)|var\(--ui-[a-z0-9-]+\)|transparent|currentColor|inherit|[a-zA-Z]{3,24})$/;
const FONT_STACK_REGEX = /^[a-zA-Z0-9\s,'"_.-]{1,160}$/;
const RASTER_DATA_URL_REGEX =
  /^data:image\/(png|jpeg|jpg|webp|gif|avif|bmp);base64,[A-Za-z0-9+/=]{1,8388608}$/i;

function hasUnsafeCssTokens(val: string): boolean {
  return (
    /[\u0000-\u001f\u007f{}<>\\;]/.test(val) ||
    /\/\*|\*\//.test(val) ||
    /expression\s*\(|javascript:|vbscript:|data:text\/|image\/svg\+xml|url\s*\(/i.test(val)
  );
}

export function sanitizeCssColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 96 || hasUnsafeCssTokens(trimmed)) {
    return undefined;
  }
  return CSS_COLOR_REGEX.test(trimmed) ? trimmed : undefined;
}

export function sanitizeFontStack(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || hasUnsafeCssTokens(trimmed)) {
    return undefined;
  }
  return FONT_STACK_REGEX.test(trimmed) ? trimmed : undefined;
}

export function sanitizeWallpaperUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/[\u0000-\u001f\u007f"'\\()<>\s{}]/.test(trimmed)) {
    return undefined;
  }
  if (RASTER_DATA_URL_REGEX.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.length > 2048 || trimmed.includes(';')) {
    return undefined;
  }
  try {
    const parsed = new URL(trimmed);
    const isAllowed =
      parsed.protocol === 'https:' ||
      parsed.protocol === 'asset:' ||
      parsed.protocol === 'tauri:' ||
      (parsed.protocol === 'http:' &&
        (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost'));
    return isAllowed ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function clampFiniteNumber(raw: unknown, min: number, max: number): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  return Math.max(min, Math.min(max, raw));
}

export function sanitizeThemeTokens(raw: unknown): Partial<ThemeTokens> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const obj = raw as Record<string, unknown>;
  const out: Partial<ThemeTokens> = {};

  const colorKeys = [
    'bgCanvas',
    'bgSurface',
    'bgElevated',
    'bgGlass',
    'textPrimary',
    'textSecondary',
    'textMuted',
    'accent',
    'accentHover',
    'accentSecondary',
    'accentContrast',
    'danger',
    'borderColor',
    'borderStrong',
    'shadowColor',
  ] as const;

  for (const key of colorKeys) {
    const safeColor = sanitizeCssColor(obj[key]);
    if (safeColor !== undefined) {
      out[key] = safeColor;
    }
  }

  const bw = clampFiniteNumber(obj.borderWidth, 0, 8);
  if (bw !== undefined) out.borderWidth = bw;

  const rc = clampFiniteNumber(obj.radiusCard, 0, 48);
  if (rc !== undefined) out.radiusCard = rc;

  const rctrl = clampFiniteNumber(obj.radiusControl, 0, 32);
  if (rctrl !== undefined) out.radiusControl = rctrl;

  const rp = clampFiniteNumber(obj.radiusPill, 0, 9999);
  if (rp !== undefined) out.radiusPill = rp;

  if (
    typeof obj.shadowStyle === 'string' &&
    ['pixel-offset', 'frosted-bevel', 'prismatic-glow', 'flat'].includes(obj.shadowStyle)
  ) {
    out.shadowStyle = obj.shadowStyle as ThemeShadowStyle;
  }

  if (typeof obj.backdropBlurEnabled === 'boolean') {
    out.backdropBlurEnabled = obj.backdropBlurEnabled;
  }

  const blur = clampFiniteNumber(obj.backdropBlurAmount, 0, 40);
  if (blur !== undefined) out.backdropBlurAmount = blur;

  if (
    typeof obj.fontPairing === 'string' &&
    Object.prototype.hasOwnProperty.call(FONT_PAIRINGS, obj.fontPairing)
  ) {
    out.fontPairing = obj.fontPairing as ThemeFontPairing;
  }

  const fd = sanitizeFontStack(obj.fontDisplay);
  if (fd !== undefined) out.fontDisplay = fd;

  const fb = sanitizeFontStack(obj.fontBody);
  if (fb !== undefined) out.fontBody = fb;

  const fm = sanitizeFontStack(obj.fontMono);
  if (fm !== undefined) out.fontMono = fm;

  if (obj.wallpaperUrl !== undefined) {
    const safeWallpaper = sanitizeWallpaperUrl(obj.wallpaperUrl);
    if (safeWallpaper !== undefined) {
      out.wallpaperUrl = safeWallpaper;
    }
  }

  const op = clampFiniteNumber(obj.wallpaperOpacity, 0, 1);
  if (op !== undefined) out.wallpaperOpacity = op;

  return out;
}

export function applyThemeToDocument(
  kitId: UiverseKitId,
  customOverrides?: Partial<ThemeTokens>,
): void {
  if (typeof document === 'undefined') return;

  const validKit = normalizeKitId(kitId);
  const root = document.documentElement;
  root.setAttribute('data-ui-kit', validKit);

  for (const cssVar of ALL_OVERRIDE_VARS) {
    root.style.removeProperty(cssVar);
  }

  const safeOverrides = sanitizeThemeTokens(customOverrides);
  if (Object.keys(safeOverrides).length === 0) {
    return;
  }

  const base = UIVERSE_KIT_PRESETS[validKit].defaultTokens;
  const merged: ThemeTokens = { ...base, ...safeOverrides };

  const setIfDefined = (key: keyof ThemeTokens, cssVar: string, val?: string) => {
    if (safeOverrides[key] !== undefined) {
      root.style.setProperty(cssVar, val ?? String(safeOverrides[key]));
    }
  };

  setIfDefined('bgCanvas', '--ui-bg-canvas');
  setIfDefined('bgSurface', '--ui-bg-surface');
  setIfDefined('bgElevated', '--ui-bg-elevated');
  setIfDefined('bgGlass', '--ui-bg-glass');
  setIfDefined('textPrimary', '--ui-text-primary');
  setIfDefined('textSecondary', '--ui-text-secondary');
  setIfDefined('textMuted', '--ui-text-muted');
  setIfDefined('accent', '--ui-accent');
  if (safeOverrides.accent !== undefined) {
    root.style.setProperty(
      '--ui-accent-soft',
      `color-mix(in srgb, ${safeOverrides.accent} 14%, transparent)`,
    );
  }
  setIfDefined('accentHover', '--ui-accent-hover');
  setIfDefined('accentSecondary', '--ui-accent-secondary');
  setIfDefined('accentContrast', '--ui-accent-contrast');
  setIfDefined('danger', '--ui-danger');
  setIfDefined('borderColor', '--ui-border-color');
  setIfDefined('borderStrong', '--ui-border-strong');

  if (safeOverrides.borderWidth !== undefined) {
    root.style.setProperty('--ui-border-width', `${safeOverrides.borderWidth}px`);
  }
  if (safeOverrides.radiusCard !== undefined) {
    root.style.setProperty('--ui-radius-card', `${safeOverrides.radiusCard}px`);
  }
  if (safeOverrides.radiusControl !== undefined) {
    root.style.setProperty('--ui-radius-control', `${safeOverrides.radiusControl}px`);
  }
  if (safeOverrides.radiusPill !== undefined) {
    root.style.setProperty('--ui-radius-pill', `${safeOverrides.radiusPill}px`);
  }

  if (
    safeOverrides.shadowStyle !== undefined ||
    safeOverrides.shadowColor !== undefined
  ) {
    const shadows = computeShadowTokens(
      merged.shadowStyle,
      merged.shadowColor,
      merged.accent,
    );
    root.style.setProperty('--ui-shadow-color', merged.shadowColor);
    root.style.setProperty('--ui-shadow-card', shadows.card);
    root.style.setProperty('--ui-shadow-control', shadows.control);
    root.style.setProperty('--ui-shadow-control-active', shadows.active);
    root.style.setProperty('--ui-active-transform', shadows.transform);
  }

  if (
    safeOverrides.backdropBlurEnabled !== undefined ||
    safeOverrides.backdropBlurAmount !== undefined
  ) {
    const blur =
      merged.backdropBlurEnabled && merged.backdropBlurAmount > 0
        ? `blur(${merged.backdropBlurAmount}px) saturate(165%)`
        : 'none';
    root.style.setProperty('--ui-backdrop-blur', blur);
  }

  if (safeOverrides.fontPairing !== undefined) {
    const pairing = FONT_PAIRINGS[safeOverrides.fontPairing];
    if (pairing) {
      root.style.setProperty('--ui-font-display', pairing.display);
      root.style.setProperty('--ui-font-body', pairing.body);
      root.style.setProperty('--ui-font-mono', pairing.mono);
    }
  }
  if (safeOverrides.fontDisplay !== undefined) {
    const legacyBitmap = /Press Start 2P|Silkscreen/i.test(safeOverrides.fontDisplay);
    root.style.setProperty(
      '--ui-font-display',
      legacyBitmap ? FONT_PAIRINGS.pixel.display : safeOverrides.fontDisplay,
    );
  }
  if (safeOverrides.fontBody !== undefined) {
    root.style.setProperty('--ui-font-body', safeOverrides.fontBody);
  }
  if (safeOverrides.fontMono !== undefined) {
    const legacyMono = /VT323/i.test(safeOverrides.fontMono);
    root.style.setProperty(
      '--ui-font-mono',
      legacyMono ? FONT_PAIRINGS.pixel.mono : safeOverrides.fontMono,
    );
  }

  if (safeOverrides.wallpaperUrl !== undefined) {
    if (safeOverrides.wallpaperUrl) {
      root.style.setProperty('--ui-wallpaper-url', `url("${safeOverrides.wallpaperUrl}")`);
    } else {
      root.style.setProperty('--ui-wallpaper-url', 'none');
    }
  }

  if (safeOverrides.wallpaperOpacity !== undefined) {
    root.style.setProperty(
      '--ui-wallpaper-opacity',
      String(Math.max(0, Math.min(1, safeOverrides.wallpaperOpacity))),
    );
  }
}

export function exportAetheriumThemeJson(
  name: string,
  author: string,
  kitId: UiverseKitId,
  tokens: Partial<ThemeTokens>,
): string {
  const payload: CustomThemeFile = {
    schema_version: 1,
    name: name.trim() || 'Custom Aetherium Theme',
    author: author.trim() || 'Player',
    created_at: new Date().toISOString(),
    base_kit: normalizeKitId(kitId),
    tokens: sanitizeThemeTokens(tokens),
  };
  return JSON.stringify(payload, null, 2);
}

/** @deprecated Kept for backward compatibility with legacy .mctheme.json exporters */
export const exportMcThemeJson = exportAetheriumThemeJson;

export function parseAetheriumThemeJson(jsonStr: string): CustomThemeFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (err) {
    throw new Error(
      `Invalid .aetherium.json / .mctheme.json syntax: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Theme file must be a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  const baseKit = normalizeKitId(
    typeof obj.base_kit === 'string' ? obj.base_kit : 'aether-prismatic',
  );

  const tokens = sanitizeThemeTokens(obj.tokens);
  const safeName =
    typeof obj.name === 'string' && obj.name.trim()
      ? obj.name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80) || 'Imported Theme'
      : 'Imported Theme';
  const safeAuthor =
    typeof obj.author === 'string' && obj.author.trim()
      ? obj.author.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60) || 'Community'
      : 'Community';

  return {
    schema_version:
      typeof obj.schema_version === 'number' && Number.isFinite(obj.schema_version)
        ? obj.schema_version
        : 1,
    name: safeName,
    author: safeAuthor,
    created_at:
      typeof obj.created_at === 'string' ? obj.created_at : new Date().toISOString(),
    base_kit: baseKit,
    tokens,
  };
}

/** @deprecated Kept for backward compatibility with legacy .mctheme.json parsers */
export const parseMcThemeJson = parseAetheriumThemeJson;
