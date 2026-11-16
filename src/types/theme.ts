export type UiverseKitId =
  | 'overworld-rpg'
  | 'overworld-parchment'
  | 'aether-pearl'
  | 'aether-prismatic'
  | 'tessera-isometric'
  | 'savepoint-obsidian';

export type ThemeShadowStyle =
  | 'pixel-offset'
  | 'frosted-bevel'
  | 'prismatic-glow'
  | 'flat';

export type ThemeFontPairing = 'pixel' | 'modern' | 'editorial' | 'hud';

export interface ThemeTokens {
  bgCanvas: string;
  bgSurface: string;
  bgElevated: string;
  bgGlass: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentHover: string;
  accentSecondary: string;
  accentContrast: string;
  danger: string;
  borderColor: string;
  borderStrong: string;
  borderWidth: number;
  radiusCard: number;
  radiusControl: number;
  radiusPill: number;
  shadowStyle: ThemeShadowStyle;
  shadowColor: string;
  backdropBlurEnabled: boolean;
  backdropBlurAmount: number;
  fontPairing: ThemeFontPairing;
  fontDisplay: string;
  fontBody: string;
  fontMono: string;
  wallpaperUrl?: string;
  wallpaperOpacity?: number;
}

export interface UiverseKitPreset {
  id: UiverseKitId;
  name: string;
  sourceRef: string;
  isLight: boolean;
  badge: string;
  descriptionVi: string;
  descriptionEn: string;
  previewColors: {
    canvas: string;
    surface: string;
    accent: string;
    accentSecondary: string;
    text: string;
    border: string;
  };
  defaultTokens: ThemeTokens;
}

export interface CustomThemeFile {
  schema_version: number;
  name: string;
  author: string;
  created_at: string;
  base_kit: UiverseKitId;
  tokens: Partial<ThemeTokens>;
}
