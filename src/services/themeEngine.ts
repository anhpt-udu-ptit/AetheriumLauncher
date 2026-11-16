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
  'overworld-rpg': {
    id: 'overworld-rpg',
    name: 'OVERWORLD 16-Bit RPG',
    sourceRef: 'uiverse.io/ui-kits/overworld',
    isLight: false,
    badge: '16-BIT DUNGEON',
    descriptionVi:
      'Phong cách RPG 16-bit cổ điển với khung viền pixel 2px, đổ bóng khối cứng 4px và nút bấm có độ lún vật lý.',
    descriptionEn:
      'Classic 16-bit RPG aesthetics with crisp 2px pixel borders, 4px hard offset shadows, and tactile press physics.',
    previewColors: {
      canvas: '#14161D',
      surface: '#1E222D',
      accent: '#4ADE80',
      accentSecondary: '#F59E0B',
      text: '#F4EBD0',
      border: '#3E4559',
    },
    defaultTokens: {
      bgCanvas: '#14161D',
      bgSurface: '#1E222D',
      bgElevated: '#282D3C',
      bgGlass: 'rgba(30, 34, 45, 0.95)',
      textPrimary: '#F4EBD0',
      textSecondary: '#C8BFA3',
      textMuted: '#9A927C',
      accent: '#4ADE80',
      accentHover: '#22C55E',
      accentSecondary: '#F59E0B',
      accentContrast: '#09170E',
      danger: '#EF4444',
      borderColor: '#3E4559',
      borderStrong: '#F4EBD0',
      borderWidth: 2,
      radiusCard: 4,
      radiusControl: 2,
      radiusPill: 4,
      shadowStyle: 'pixel-offset',
      shadowColor: '#090A0F',
      backdropBlurEnabled: false,
      backdropBlurAmount: 0,
      fontPairing: 'pixel',
      fontDisplay: FONT_PAIRINGS.pixel.display,
      fontBody: FONT_PAIRINGS.pixel.body,
      fontMono: FONT_PAIRINGS.pixel.mono,
      wallpaperUrl: '',
      wallpaperOpacity: 0.25,
    },
  },
  'overworld-parchment': {
    id: 'overworld-parchment',
    name: 'OVERWORLD Warm Parchment',
    sourceRef: 'uiverse.io/ui-kits/overworld',
    isLight: true,
    badge: 'CARTOGRAPHY',
    descriptionVi:
      'Biến thể bản đồ giấy da cổ điển với chữ mực đậm tương phản cao, sắc xanh ngọc lục bảo và vàng hổ phách.',
    descriptionEn:
      'Warm cartography parchment palette with high-contrast ink typography, emerald accents, and tactile pixel edges.',
    previewColors: {
      canvas: '#EAE0C8',
      surface: '#F4EBD0',
      accent: '#2E8B57',
      accentSecondary: '#B45309',
      text: '#231F1A',
      border: '#4A4036',
    },
    defaultTokens: {
      bgCanvas: '#EAE0C8',
      bgSurface: '#F4EBD0',
      bgElevated: '#FFFDF7',
      bgGlass: 'rgba(244, 235, 208, 0.95)',
      textPrimary: '#231F1A',
      textSecondary: '#4D4339',
      textMuted: '#6C5F51',
      accent: '#2E8B57',
      accentHover: '#236B43',
      accentSecondary: '#B45309',
      accentContrast: '#FFFDF7',
      danger: '#B91C1C',
      borderColor: '#4A4036',
      borderStrong: '#231F1A',
      borderWidth: 2,
      radiusCard: 4,
      radiusControl: 2,
      radiusPill: 4,
      shadowStyle: 'pixel-offset',
      shadowColor: '#3D352E',
      backdropBlurEnabled: false,
      backdropBlurAmount: 0,
      fontPairing: 'pixel',
      fontDisplay: FONT_PAIRINGS.pixel.display,
      fontBody: FONT_PAIRINGS.pixel.body,
      fontMono: FONT_PAIRINGS.pixel.mono,
      wallpaperUrl: '',
      wallpaperOpacity: 0.22,
    },
  },
  'aether-pearl': {
    id: 'aether-pearl',
    name: 'Aether Frosted Pearl',
    sourceRef: 'uiverse.io/ui-kits/bad-dodo-83-64e996bc',
    isLight: true,
    badge: 'OPTICAL GLASS',
    descriptionVi:
      'Kính mờ quang học lấy cảm hứng từ Apple với bề mặt ngọc trai sáng, bo góc viên thuốc và điểm nhấn than chì.',
    descriptionEn:
      'Apple-inspired optical frosted glass over luminous pearl surfaces with pill capsules and crisp charcoal buttons.',
    previewColors: {
      canvas: '#EEF0F6',
      surface: '#FFFFFF',
      accent: '#141519',
      accentSecondary: '#2563EB',
      text: '#141519',
      border: '#D5DAE5',
    },
    defaultTokens: {
      bgCanvas: '#EEF0F6',
      bgSurface: 'rgba(255, 255, 255, 0.78)',
      bgElevated: 'rgba(255, 255, 255, 0.92)',
      bgGlass: 'rgba(255, 255, 255, 0.68)',
      textPrimary: '#141519',
      textSecondary: '#414552',
      textMuted: '#5F6575',
      accent: '#141519',
      accentHover: '#2C2F37',
      accentSecondary: '#2563EB',
      accentContrast: '#FFFFFF',
      danger: '#DC2626',
      borderColor: 'rgba(20, 21, 25, 0.12)',
      borderStrong: 'rgba(20, 21, 25, 0.22)',
      borderWidth: 1,
      radiusCard: 24,
      radiusControl: 14,
      radiusPill: 9999,
      shadowStyle: 'frosted-bevel',
      shadowColor: 'rgba(20, 21, 25, 0.08)',
      backdropBlurEnabled: true,
      backdropBlurAmount: 20,
      fontPairing: 'modern',
      fontDisplay: FONT_PAIRINGS.modern.display,
      fontBody: FONT_PAIRINGS.modern.body,
      fontMono: FONT_PAIRINGS.modern.mono,
      wallpaperUrl: '',
      wallpaperOpacity: 0.28,
    },
  },
  'aether-prismatic': {
    id: 'aether-prismatic',
    name: 'Aether Prismatic Dark',
    sourceRef: 'uiverse.io/ui-kits (Aether Dark)',
    isLight: false,
    badge: 'CHROMATIC DARK',
    descriptionVi:
      'Nền đen nhám sâu kết hợp lưới kỹ thuật 1px, chấm halftone và dải ánh sáng kính tán sắc Cyan-Magenta-Amber.',
    descriptionEn:
      'Deep matte obsidian with 1px brutalist gridlines, halftone dots, and Cyan-Magenta-Amber chromatic glass refraction.',
    previewColors: {
      canvas: '#08090C',
      surface: '#101218',
      accent: '#22D3EE',
      accentSecondary: '#E879F9',
      text: '#F3F4F6',
      border: '#2B303C',
    },
    defaultTokens: {
      bgCanvas: '#08090C',
      bgSurface: 'rgba(16, 18, 24, 0.84)',
      bgElevated: 'rgba(24, 27, 36, 0.94)',
      bgGlass: 'rgba(14, 16, 22, 0.78)',
      textPrimary: '#F3F4F6',
      textSecondary: '#B4BCC8',
      textMuted: '#848C9B',
      accent: '#22D3EE',
      accentHover: '#67E8F9',
      accentSecondary: '#E879F9',
      accentContrast: '#061217',
      danger: '#F43F5E',
      borderColor: 'rgba(255, 255, 255, 0.13)',
      borderStrong: 'rgba(34, 211, 238, 0.55)',
      borderWidth: 1,
      radiusCard: 16,
      radiusControl: 10,
      radiusPill: 9999,
      shadowStyle: 'prismatic-glow',
      shadowColor: 'rgba(0, 0, 0, 0.55)',
      backdropBlurEnabled: true,
      backdropBlurAmount: 18,
      fontPairing: 'editorial',
      fontDisplay: FONT_PAIRINGS.editorial.display,
      fontBody: FONT_PAIRINGS.editorial.body,
      fontMono: FONT_PAIRINGS.editorial.mono,
      wallpaperUrl: '',
      wallpaperOpacity: 0.25,
    },
  },
  'tessera-isometric': {
    id: 'tessera-isometric',
    name: 'Tessera Isometric Forest',
    sourceRef: 'uiverse.io/ui-kits (Tessera)',
    isLight: false,
    badge: 'ISOMETRIC BLOCK',
    descriptionVi:
      'Nền xanh rừng thẳm kết hợp họa tiết khối lập phương isometric và điểm nhấn xanh chanh Chartreuse rực rỡ.',
    descriptionEn:
      'Deep forest emerald surfaces paired with isometric block geometry and high-energy Chartreuse action accents.',
    previewColors: {
      canvas: '#09130F',
      surface: '#102019',
      accent: '#B8FF01',
      accentSecondary: '#10B981',
      text: '#ECFDF5',
      border: '#214335',
    },
    defaultTokens: {
      bgCanvas: '#09130F',
      bgSurface: '#102019',
      bgElevated: '#172E24',
      bgGlass: 'rgba(16, 32, 25, 0.90)',
      textPrimary: '#ECFDF5',
      textSecondary: '#A7F3D0',
      textMuted: '#78B89C',
      accent: '#B8FF01',
      accentHover: '#CCFF33',
      accentSecondary: '#10B981',
      accentContrast: '#08140C',
      danger: '#FB7185',
      borderColor: '#214335',
      borderStrong: '#B8FF01',
      borderWidth: 1,
      radiusCard: 12,
      radiusControl: 8,
      radiusPill: 9999,
      shadowStyle: 'prismatic-glow',
      shadowColor: 'rgba(0, 0, 0, 0.5)',
      backdropBlurEnabled: true,
      backdropBlurAmount: 12,
      fontPairing: 'editorial',
      fontDisplay: FONT_PAIRINGS.editorial.display,
      fontBody: FONT_PAIRINGS.editorial.body,
      fontMono: FONT_PAIRINGS.editorial.mono,
      wallpaperUrl: '',
      wallpaperOpacity: 0.25,
    },
  },
  'savepoint-obsidian': {
    id: 'savepoint-obsidian',
    name: 'Savepoint & Nightdesk HUD',
    sourceRef: 'uiverse.io/ui-kits (Savepoint / Nightdesk)',
    isLight: false,
    badge: 'PRECISION HUD',
    descriptionVi:
      'Giao diện đen OLED tối giản với đường viền 1px sắc nét, đồng hồ đo thông số kỹ thuật và điểm nhấn Indigo.',
    descriptionEn:
      'Pitch-black OLED archive with 1px hairline technical framing, telemetry gauges, and Electric Indigo accents.',
    previewColors: {
      canvas: '#050507',
      surface: '#0D0E12',
      accent: '#6366F1',
      accentSecondary: '#10B981',
      text: '#F8FAFC',
      border: '#212430',
    },
    defaultTokens: {
      bgCanvas: '#050507',
      bgSurface: '#0D0E12',
      bgElevated: '#15171F',
      bgGlass: 'rgba(13, 14, 18, 0.92)',
      textPrimary: '#F8FAFC',
      textSecondary: '#A1B0C4',
      textMuted: '#7C8CA1',
      accent: '#6366F1',
      accentHover: '#818CF8',
      accentSecondary: '#10B981',
      accentContrast: '#FFFFFF',
      danger: '#EF4444',
      borderColor: '#212430',
      borderStrong: '#6366F1',
      borderWidth: 1,
      radiusCard: 6,
      radiusControl: 4,
      radiusPill: 6,
      shadowStyle: 'flat',
      shadowColor: 'rgba(0, 0, 0, 0.7)',
      backdropBlurEnabled: false,
      backdropBlurAmount: 0,
      fontPairing: 'hud',
      fontDisplay: FONT_PAIRINGS.hud.display,
      fontBody: FONT_PAIRINGS.hud.body,
      fontMono: FONT_PAIRINGS.hud.mono,
      wallpaperUrl: '',
      wallpaperOpacity: 0.25,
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
  kitId: UiverseKitId | string | undefined | null,
): Exclude<AetheriumLogoVariant, 'master'> {
  const valid = normalizeKitId(kitId);
  switch (valid) {
    case 'overworld-rpg':
    case 'overworld-parchment':
      return 'pixel-16bit';
    case 'aether-pearl':
    case 'aether-prismatic':
      return 'aether-glass';
    case 'tessera-isometric':
    case 'savepoint-obsidian':
    default:
      return 'technical-hud';
  }
}

export function normalizeKitId(kitId: string | undefined | null): UiverseKitId {
  if (kitId && kitId in UIVERSE_KIT_PRESETS) {
    return kitId as UiverseKitId;
  }
  return 'overworld-rpg';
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

  if (!customOverrides || Object.keys(customOverrides).length === 0) {
    return;
  }

  const base = UIVERSE_KIT_PRESETS[validKit].defaultTokens;
  const merged: ThemeTokens = { ...base, ...customOverrides };

  const setIfDefined = (key: keyof ThemeTokens, cssVar: string, val?: string) => {
    if (customOverrides[key] !== undefined) {
      root.style.setProperty(cssVar, val ?? String(customOverrides[key]));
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
  setIfDefined('accentHover', '--ui-accent-hover');
  setIfDefined('accentSecondary', '--ui-accent-secondary');
  setIfDefined('accentContrast', '--ui-accent-contrast');
  setIfDefined('danger', '--ui-danger');
  setIfDefined('borderColor', '--ui-border-color');
  setIfDefined('borderStrong', '--ui-border-strong');

  if (customOverrides.borderWidth !== undefined) {
    root.style.setProperty('--ui-border-width', `${customOverrides.borderWidth}px`);
  }
  if (customOverrides.radiusCard !== undefined) {
    root.style.setProperty('--ui-radius-card', `${customOverrides.radiusCard}px`);
  }
  if (customOverrides.radiusControl !== undefined) {
    root.style.setProperty('--ui-radius-control', `${customOverrides.radiusControl}px`);
  }
  if (customOverrides.radiusPill !== undefined) {
    root.style.setProperty('--ui-radius-pill', `${customOverrides.radiusPill}px`);
  }

  if (
    customOverrides.shadowStyle !== undefined ||
    customOverrides.shadowColor !== undefined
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
    customOverrides.backdropBlurEnabled !== undefined ||
    customOverrides.backdropBlurAmount !== undefined
  ) {
    const blur =
      merged.backdropBlurEnabled && merged.backdropBlurAmount > 0
        ? `blur(${merged.backdropBlurAmount}px) saturate(165%)`
        : 'none';
    root.style.setProperty('--ui-backdrop-blur', blur);
  }

  if (customOverrides.fontPairing !== undefined) {
    const pairing = FONT_PAIRINGS[customOverrides.fontPairing];
    if (pairing) {
      root.style.setProperty('--ui-font-display', pairing.display);
      root.style.setProperty('--ui-font-body', pairing.body);
      root.style.setProperty('--ui-font-mono', pairing.mono);
    }
  }
  if (customOverrides.fontDisplay !== undefined) {
    const legacyBitmap = /Press Start 2P|Silkscreen/i.test(customOverrides.fontDisplay);
    root.style.setProperty(
      '--ui-font-display',
      legacyBitmap ? FONT_PAIRINGS.pixel.display : customOverrides.fontDisplay,
    );
  }
  if (customOverrides.fontBody !== undefined) {
    root.style.setProperty('--ui-font-body', customOverrides.fontBody);
  }
  if (customOverrides.fontMono !== undefined) {
    const legacyMono = /VT323/i.test(customOverrides.fontMono);
    root.style.setProperty(
      '--ui-font-mono',
      legacyMono ? FONT_PAIRINGS.pixel.mono : customOverrides.fontMono,
    );
  }

  if (customOverrides.wallpaperUrl !== undefined) {
    const trimmed = customOverrides.wallpaperUrl.trim();
    if (trimmed) {
      const safeUrl = trimmed.replace(/["\\<>]/g, '');
      root.style.setProperty('--ui-wallpaper-url', `url("${safeUrl}")`);
    } else {
      root.style.setProperty('--ui-wallpaper-url', 'none');
    }
  }

  if (customOverrides.wallpaperOpacity !== undefined) {
    root.style.setProperty(
      '--ui-wallpaper-opacity',
      String(Math.max(0, Math.min(1, customOverrides.wallpaperOpacity))),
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
    tokens,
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

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Theme file must be a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  const baseKit = normalizeKitId(
    typeof obj.base_kit === 'string' ? obj.base_kit : 'overworld-rpg',
  );

  const tokens =
    obj.tokens && typeof obj.tokens === 'object'
      ? (obj.tokens as Partial<ThemeTokens>)
      : {};

  return {
    schema_version:
      typeof obj.schema_version === 'number' ? obj.schema_version : 1,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name : 'Imported Theme',
    author: typeof obj.author === 'string' && obj.author.trim() ? obj.author : 'Community',
    created_at:
      typeof obj.created_at === 'string' ? obj.created_at : new Date().toISOString(),
    base_kit: baseKit,
    tokens,
  };
}

/** @deprecated Kept for backward compatibility with legacy .mctheme.json parsers */
export const parseMcThemeJson = parseAetheriumThemeJson;
