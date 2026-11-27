import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Image as ImageIcon,
  Layers,
  Palette,
  RotateCcw,
  Sliders,
  Sparkles,
  Upload,
} from 'lucide-react';
import { translate } from '../i18n';
import {
  FONT_PAIRINGS,
  UIVERSE_KIT_PRESETS,
  exportAetheriumThemeJson,
  getRadiusPresetTokens,
} from '../services/themeEngine';
import { useLauncherStore } from '../store/useLauncherStore';
import type {
  ThemeFontPairing,
  ThemeShadowStyle,
  UiverseKitId,
} from '../types';
import { AetheriumLogo } from '../components/common/AetheriumLogo';
import {
  LoaderBadge,
  PrecisionGauge,
  QuestSearchInput,
  TactileButton,
  UiverseBadge,
  UiverseCard,
  UiverseSelect,
  UiverseToggle,
} from '../components/common/UiverseComponents';

const KIT_ORDER: UiverseKitId[] = [
  'overworld-rpg',
  'overworld-parchment',
  'aether-pearl',
  'aether-prismatic',
  'tessera-isometric',
  'savepoint-obsidian',
];

function toHexColor(value: string | undefined, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  return fallback;
}

export interface ThemeStudioPageProps {
  embedded?: boolean;
}

export const ThemeStudioPage: React.FC<ThemeStudioPageProps> = ({
  embedded = false,
}) => {
  const language = useLauncherStore((s) => s.language);
  const activeKit = useLauncherStore((s) => s.activeKit);
  const customTokens = useLauncherStore((s) => s.customTokens);
  const setUiKit = useLauncherStore((s) => s.setUiKit);
  const setCustomTokens = useLauncherStore((s) => s.setCustomTokens);
  const resetThemeTokens = useLauncherStore((s) => s.resetThemeTokens);
  const importThemeJson = useLauncherStore((s) => s.importThemeJson);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);

  const [themeName, setThemeName] = useState('My Aetherium Theme');
  const [themeAuthor, setThemeAuthor] = useState('Crafter');
  const [importText, setImportText] = useState('');
  const [showImportPaste, setShowImportPaste] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  // Playground interactive state
  const [playToggle, setPlayToggle] = useState(true);
  const [playSearch, setPlaySearch] = useState('');
  const [playGauge, setPlayGauge] = useState(72);

  const effectiveTokens = useMemo(() => {
    const base = UIVERSE_KIT_PRESETS[activeKit].defaultTokens;
    return { ...base, ...customTokens };
  }, [activeKit, customTokens]);

  const handleExportDownload = () => {
    const json = exportAetheriumThemeJson(themeName, themeAuthor, activeKit, customTokens);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = themeName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    a.href = url;
    a.download = `${slug || 'custom'}.aetherium.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setStatusMsg({
      type: 'ok',
      text:
        language === 'vi'
          ? 'Đã xuất file .aetherium.json thành công!'
          : 'Exported .aetherium.json successfully!',
    });
  };

  const handleImportRaw = (raw: string) => {
    try {
      const imported = importThemeJson(raw);
      setThemeName(imported.name);
      setThemeAuthor(imported.author);
      setShowImportPaste(false);
      setImportText('');
      setStatusMsg({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã áp dụng theme "${imported.name}" (${imported.base_kit})`
            : `Applied theme "${imported.name}" (${imported.base_kit})`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        handleImportRaw(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleWallpaperUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const allowedTypes = new Set([
      'image/png',
      'image/jpeg',
      'image/webp',
      'image/gif',
      'image/avif',
      'image/bmp',
    ]);
    if (!allowedTypes.has(file.type.toLowerCase())) {
      setStatusMsg({
        type: 'err',
        text:
          language === 'vi'
            ? 'Chỉ hỗ trợ ảnh nền PNG, JPG, WebP, GIF, AVIF hoặc BMP.'
            : 'Only PNG, JPG, WebP, GIF, AVIF, or BMP wallpaper images are supported.',
      });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setStatusMsg({
        type: 'err',
        text:
          language === 'vi'
            ? 'Ảnh nền vượt quá giới hạn 5 MB.'
            : 'Wallpaper image exceeds 5 MB limit.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCustomTokens({
          wallpaperUrl: reader.result,
          wallpaperOpacity: effectiveTokens.wallpaperOpacity ?? 0.3,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const shadowOptions: Array<{ id: ThemeShadowStyle; label: string }> = [
    { id: 'pixel-offset', label: '16-bit Hard Offset' },
    { id: 'frosted-bevel', label: 'Frosted Inset Bevel' },
    { id: 'prismatic-glow', label: 'Prismatic Glow' },
    { id: 'flat', label: 'Flat Hairline' },
  ];

  const radiusPresets: Array<{
    id: 'pixel' | 'sharp' | 'rounded' | 'pill';
    label: string;
  }> = [
    { id: 'pixel', label: 'Pixel 2px' },
    { id: 'sharp', label: 'Sharp 6px' },
    { id: 'rounded', label: 'Rounded 14px' },
    { id: 'pill', label: 'Pill 24px' },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          {embedded ? (
            <h2 className="font-display text-sm font-bold uppercase tracking-wide">
              {translate(language, 'themeStudio.title')}
            </h2>
          ) : (
            <h1 className="font-display text-lg font-bold">
              {translate(language, 'themeStudio.title')}
            </h1>
          )}
          <p
            className="text-xs mt-1"
            style={{ color: 'var(--ui-text-secondary)' }}
          >
            {translate(language, 'themeStudio.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".aetherium.json,.mctheme.json,.json"
            onChange={handleFileUpload}
            className="hidden"
          />
          <TactileButton
            variant="secondary"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            icon={<Upload className="h-3.5 w-3.5" />}
          >
            {translate(language, 'themeStudio.importTheme')}
          </TactileButton>
          <TactileButton
            variant="secondary"
            size="sm"
            onClick={() => setShowImportPaste((v) => !v)}
          >
            {language === 'vi' ? 'Dán JSON' : 'Paste JSON'}
          </TactileButton>
          <TactileButton
            variant="primary"
            size="sm"
            onClick={handleExportDownload}
            icon={<Download className="h-3.5 w-3.5" />}
          >
            {translate(language, 'themeStudio.exportTheme')}
          </TactileButton>
          <TactileButton
            variant="danger"
            size="sm"
            onClick={() => {
              resetThemeTokens();
              setStatusMsg({
                type: 'ok',
                text:
                  language === 'vi'
                    ? 'Đã khôi phục token mặc định của UI Kit.'
                    : 'Reset custom tokens to kit defaults.',
              });
            }}
            icon={<RotateCcw className="h-3.5 w-3.5" />}
          >
            {translate(language, 'themeStudio.resetTheme')}
          </TactileButton>
        </div>
      </div>

      {statusMsg && (
        <UiverseCard
          padding="sm"
          className="flex items-center justify-between gap-3"
          style={{
            borderColor:
              statusMsg.type === 'err' ? 'var(--ui-danger)' : 'var(--ui-success)',
          }}
        >
          <span
            className="text-xs font-medium"
            style={{
              color:
                statusMsg.type === 'err' ? 'var(--ui-danger)' : 'var(--ui-success)',
            }}
          >
            {statusMsg.text}
          </span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-xs font-mono-tech underline"
          >
            OK
          </button>
        </UiverseCard>
      )}

      {showImportPaste && (
        <UiverseCard elevated padding="md" className="flex flex-col gap-3">
          <div className="text-xs font-semibold">
            {language === 'vi'
              ? 'Dán nội dung .aetherium.json hoặc .mctheme.json vào đây:'
              : 'Paste .aetherium.json or .mctheme.json content below:'}
          </div>
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={5}
            placeholder='{ "schema_version": 1, "base_kit": "aether-prismatic", "tokens": { ... } }'
            className="ui-input font-mono-tech text-xs"
          />
          <div className="flex justify-end gap-2">
            <TactileButton
              variant="ghost"
              size="sm"
              onClick={() => setShowImportPaste(false)}
            >
              {language === 'vi' ? 'Hủy' : 'Cancel'}
            </TactileButton>
            <TactileButton
              variant="primary"
              size="sm"
              onClick={() => handleImportRaw(importText)}
            >
              {language === 'vi' ? 'Áp dụng Theme' : 'Apply Theme'}
            </TactileButton>
          </div>
        </UiverseCard>
      )}

      {/* 6 Built-in Uiverse UI Kits */}
      <UiverseCard padding="md" className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
          <h2 className="font-display text-xs font-bold uppercase tracking-wide">
            {translate(language, 'themeStudio.presets')}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {KIT_ORDER.map((kitId) => {
            const preset = UIVERSE_KIT_PRESETS[kitId];
            const isSelected = activeKit === kitId;
            return (
              <div
                key={kitId}
                role="button"
                tabIndex={0}
                onClick={() => setUiKit(kitId)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setUiKit(kitId);
                }}
                className="ui-panel p-4 flex flex-col gap-3 cursor-pointer transition-all hover:scale-[1.01]"
                style={{
                  borderColor: isSelected
                    ? 'var(--ui-accent)'
                    : 'var(--ui-border-color)',
                  boxShadow: isSelected ? 'var(--ui-glow-accent)' : 'none',
                }}
              >
                {/* Miniature UI Preview */}
                <div
                  className="p-3 flex flex-col gap-2"
                  style={{
                    background: preset.previewColors.canvas,
                    border: `${preset.defaultTokens.borderWidth}px solid ${preset.previewColors.border}`,
                    borderRadius: `${Math.min(14, preset.defaultTokens.radiusCard)}px`,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ background: preset.previewColors.accent }}
                      />
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ background: preset.previewColors.accentSecondary }}
                      />
                    </div>
                    <span
                      className="px-2 py-0.5 text-[10px] font-mono-tech font-bold"
                      style={{
                        background: preset.previewColors.accent,
                        color: preset.defaultTokens.accentContrast,
                        borderRadius: `${Math.min(10, preset.defaultTokens.radiusControl)}px`,
                      }}
                    >
                      PLAY
                    </span>
                  </div>
                  <div
                    className="p-2 text-[11px] font-semibold"
                    style={{
                      background: preset.previewColors.surface,
                      color: preset.previewColors.text,
                      border: `1px solid ${preset.previewColors.border}`,
                      borderRadius: `${Math.min(8, preset.defaultTokens.radiusControl)}px`,
                    }}
                  >
                    {preset.name}
                  </div>
                </div>

                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold flex items-center gap-2">
                      <span>{preset.name}</span>
                      {isSelected && (
                        <Check
                          className="h-4 w-4 shrink-0"
                          style={{ color: 'var(--ui-accent)' }}
                        />
                      )}
                    </div>
                    <div
                      className="font-mono-tech text-[10px] mt-0.5"
                      style={{ color: 'var(--ui-text-muted)' }}
                    >
                      {preset.sourceRef}
                    </div>
                  </div>
                  <UiverseBadge tone={isSelected ? 'accent' : 'neutral'}>
                    {preset.badge}
                  </UiverseBadge>
                </div>

                <p
                  className="text-xs leading-relaxed"
                  style={{ color: 'var(--ui-text-secondary)' }}
                >
                  {language === 'vi' ? preset.descriptionVi : preset.descriptionEn}
                </p>
              </div>
            );
          })}
        </div>
      </UiverseCard>

      {/* Live Token Editor + Interactive Component Playground */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 7 Cols: Token Controls */}
        <UiverseCard padding="lg" className="lg:col-span-7 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
              <h2 className="font-display text-xs font-bold uppercase tracking-wide">
                {translate(language, 'themeStudio.customEditor')}
              </h2>
            </div>
            <UiverseBadge tone="accent">{activeKit}</UiverseBadge>
          </div>

          {/* Theme Meta for Export */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs">
              <span style={{ color: 'var(--ui-text-secondary)' }}>
                {language === 'vi' ? 'Tên Theme' : 'Theme Name'}
              </span>
              <input
                id="theme-meta-name"
                name="themeName"
                type="text"
                value={themeName}
                onChange={(e) => setThemeName(e.target.value)}
                className="ui-input text-xs"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span style={{ color: 'var(--ui-text-secondary)' }}>
                {language === 'vi' ? 'Tác giả' : 'Author'}
              </span>
              <input
                id="theme-meta-author"
                name="themeAuthor"
                type="text"
                value={themeAuthor}
                onChange={(e) => setThemeAuthor(e.target.value)}
                className="ui-input text-xs"
              />
            </label>
          </div>

          {/* Semantic Colors */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Palette className="h-3.5 w-3.5" style={{ color: 'var(--ui-accent)' }} />
              <span>{translate(language, 'themeStudio.colors')}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                {
                  key: 'bgCanvas' as const,
                  label: language === 'vi' ? 'Nền chính (Canvas)' : 'Canvas BG',
                  fallback: '#14161D',
                },
                {
                  key: 'bgSurface' as const,
                  label: language === 'vi' ? 'Mặt thẻ (Surface)' : 'Card Surface',
                  fallback: '#1E222D',
                },
                {
                  key: 'accent' as const,
                  label: language === 'vi' ? 'Màu nhấn chính' : 'Primary Accent',
                  fallback: '#4ADE80',
                },
                {
                  key: 'accentSecondary' as const,
                  label: language === 'vi' ? 'Màu nhấn phụ' : 'Secondary Accent',
                  fallback: '#F59E0B',
                },
                {
                  key: 'textPrimary' as const,
                  label: language === 'vi' ? 'Chữ chính' : 'Text Primary',
                  fallback: '#F4EBD0',
                },
                {
                  key: 'borderColor' as const,
                  label: language === 'vi' ? 'Màu viền' : 'Border Color',
                  fallback: '#3E4559',
                },
              ].map((item) => {
                const hex = toHexColor(effectiveTokens[item.key], item.fallback);
                return (
                  <label
                    key={item.key}
                    className="ui-panel p-2.5 flex items-center justify-between gap-2 cursor-pointer"
                    style={{ borderRadius: 'var(--ui-radius-control)' }}
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium truncate">
                        {item.label}
                      </div>
                      <div
                        className="font-mono-tech text-[10px]"
                        style={{ color: 'var(--ui-text-muted)' }}
                      >
                        {effectiveTokens[item.key]}
                      </div>
                    </div>
                    <input
                      id={`theme-color-${item.key}`}
                      name={`themeColor_${item.key}`}
                      type="color"
                      value={hex}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (item.key === 'accent') {
                          setCustomTokens({
                            accent: val,
                            accentHover: val,
                            borderStrong: val,
                          });
                        } else {
                          setCustomTokens({ [item.key]: val });
                        }
                      }}
                      className="h-7 w-9 shrink-0 cursor-pointer border-0 bg-transparent p-0"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* Geometry & Borders */}
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Layers className="h-3.5 w-3.5" style={{ color: 'var(--ui-accent)' }} />
              <span>{translate(language, 'themeStudio.geometry')}</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {radiusPresets.map((rp) => (
                <TactileButton
                  key={rp.id}
                  variant="secondary"
                  size="sm"
                  fullWidth
                  onClick={() => setCustomTokens(getRadiusPresetTokens(rp.id))}
                >
                  {rp.label}
                </TactileButton>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5 text-xs">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--ui-text-secondary)' }}>
                    Card Radius
                  </span>
                  <span className="font-mono-tech font-semibold">
                    {effectiveTokens.radiusCard}px
                  </span>
                </div>
                <input
                  id="theme-radius-card"
                  name="radiusCard"
                  type="range"
                  min={0}
                  max={28}
                  step={1}
                  value={effectiveTokens.radiusCard}
                  onChange={(e) =>
                    setCustomTokens({ radiusCard: Number(e.target.value) })
                  }
                  className="ui-slider"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-xs">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--ui-text-secondary)' }}>
                    Control Radius
                  </span>
                  <span className="font-mono-tech font-semibold">
                    {effectiveTokens.radiusControl}px
                  </span>
                </div>
                <input
                  id="theme-radius-control"
                  name="radiusControl"
                  type="range"
                  min={0}
                  max={24}
                  step={1}
                  value={effectiveTokens.radiusControl}
                  onChange={(e) =>
                    setCustomTokens({ radiusControl: Number(e.target.value) })
                  }
                  className="ui-slider"
                />
              </label>
            </div>

            {/* Border Width */}
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="text-xs mr-1"
                style={{ color: 'var(--ui-text-secondary)' }}
              >
                {language === 'vi' ? 'Độ dày viền:' : 'Border Width:'}
              </span>
              {[1, 2, 3].map((bw) => (
                <TactileButton
                  key={bw}
                  variant={effectiveTokens.borderWidth === bw ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => setCustomTokens({ borderWidth: bw })}
                >
                  {bw}px
                </TactileButton>
              ))}
            </div>
          </div>

          {/* Materials, Shadows & Font Pairing */}
          <div className="flex flex-col gap-3">
            <div className="text-xs font-semibold">
              {translate(language, 'themeStudio.materials')}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {shadowOptions.map((opt) => (
                <TactileButton
                  key={opt.id}
                  variant={
                    effectiveTokens.shadowStyle === opt.id ? 'primary' : 'secondary'
                  }
                  size="sm"
                  fullWidth
                  onClick={() => setCustomTokens({ shadowStyle: opt.id })}
                  className="text-[11px] px-2"
                >
                  {opt.label}
                </TactileButton>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
              <UiverseToggle
                checked={effectiveTokens.backdropBlurEnabled}
                onChange={(checked) =>
                  setCustomTokens({
                    backdropBlurEnabled: checked,
                    backdropBlurAmount: checked
                      ? effectiveTokens.backdropBlurAmount || 16
                      : 0,
                  })
                }
                label={language === 'vi' ? 'Hiệu ứng Kính mờ' : 'Backdrop Blur'}
                description="Optical Glass"
              />

              <label className="flex flex-col gap-1.5 text-xs">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--ui-text-secondary)' }}>
                    Blur Amount
                  </span>
                  <span className="font-mono-tech font-semibold">
                    {effectiveTokens.backdropBlurAmount}px
                  </span>
                </div>
                <input
                  id="theme-blur-amount"
                  name="backdropBlurAmount"
                  type="range"
                  min={0}
                  max={32}
                  step={2}
                  disabled={!effectiveTokens.backdropBlurEnabled}
                  value={effectiveTokens.backdropBlurAmount}
                  onChange={(e) =>
                    setCustomTokens({ backdropBlurAmount: Number(e.target.value) })
                  }
                  className="ui-slider"
                />
              </label>
            </div>

            <div className="flex flex-col gap-1.5 text-xs">
              <span className="font-semibold">
                {translate(language, 'themeStudio.typography')}
              </span>
              <UiverseSelect
                ariaLabel={translate(language, 'themeStudio.typography')}
                value={effectiveTokens.fontPairing}
                onChange={(val) =>
                  setCustomTokens({
                    fontPairing: val as ThemeFontPairing,
                  })
                }
                options={(Object.keys(FONT_PAIRINGS) as ThemeFontPairing[]).map((fp) => ({
                  value: fp,
                  label: FONT_PAIRINGS[fp].label,
                }))}
                className="w-full"
              />
            </div>
          </div>

          {/* Custom Wallpaper */}
          <div className="flex flex-col gap-2.5 pt-2 border-t border-[var(--ui-border-color)]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold flex items-center gap-1.5">
                <ImageIcon className="h-3.5 w-3.5" style={{ color: 'var(--ui-accent)' }} />
                {translate(language, 'themeStudio.wallpaper')}
              </span>
              <div className="flex items-center gap-2">
                <input
                  ref={wallpaperInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleWallpaperUpload}
                  className="hidden"
                />
                <TactileButton
                  variant="secondary"
                  size="sm"
                  onClick={() => wallpaperInputRef.current?.click()}
                >
                  {language === 'vi' ? 'Chọn ảnh máy' : 'Local Image'}
                </TactileButton>
                {effectiveTokens.wallpaperUrl && (
                  <TactileButton
                    variant="ghost"
                    size="sm"
                    onClick={() => setCustomTokens({ wallpaperUrl: '' })}
                  >
                    {language === 'vi' ? 'Xóa ảnh' : 'Clear'}
                  </TactileButton>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <input
                id="theme-wallpaper-url"
                name="wallpaperUrl"
                type="text"
                aria-label="Wallpaper URL"
                value={effectiveTokens.wallpaperUrl ?? ''}
                onChange={(e) => setCustomTokens({ wallpaperUrl: e.target.value })}
                placeholder="https://... or upload local image"
                className="ui-input sm:col-span-2 text-xs"
              />
              <label className="flex flex-col gap-1 text-xs">
                <div className="flex justify-between">
                  <span style={{ color: 'var(--ui-text-secondary)' }}>Opacity</span>
                  <span className="font-mono-tech">
                    {Math.round((effectiveTokens.wallpaperOpacity ?? 0.25) * 100)}%
                  </span>
                </div>
                <input
                  id="theme-wallpaper-opacity"
                  name="wallpaperOpacity"
                  type="range"
                  min={0}
                  max={0.85}
                  step={0.05}
                  value={effectiveTokens.wallpaperOpacity ?? 0.25}
                  onChange={(e) =>
                    setCustomTokens({ wallpaperOpacity: Number(e.target.value) })
                  }
                  className="ui-slider"
                />
              </label>
            </div>
          </div>
        </UiverseCard>

        {/* Right 5 Cols: Live Component Playground + Adaptive Brand Matrix */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <UiverseCard
            prismatic
            padding="lg"
            className="flex flex-col gap-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xs font-bold uppercase tracking-wide">
                {translate(language, 'themeStudio.playground')}
              </h2>
              <UiverseBadge tone="secondary">LIVE</UiverseBadge>
            </div>

            <div className="flex flex-col gap-4">
              <QuestSearchInput
                value={playSearch}
                onChange={setPlaySearch}
                placeholder="Quest-Log Search Preview..."
                shortcutHint="Ctrl+K"
              />

              <div className="flex flex-wrap gap-2.5">
                <TactileButton variant="primary" size="md" subtitle="1.21.4 Fabric">
                  Launch Action
                </TactileButton>
                <TactileButton variant="secondary" size="md">
                  Secondary
                </TactileButton>
                <TactileButton variant="danger" size="md">
                  Danger
                </TactileButton>
                <TactileButton variant="ghost" size="md">
                  Ghost
                </TactileButton>
              </div>

              <div
                className="ui-panel p-3.5 flex flex-col gap-3"
                style={{ borderRadius: 'var(--ui-radius-card)' }}
              >
                <UiverseToggle
                  checked={playToggle}
                  onChange={setPlayToggle}
                  label={
                    language === 'vi'
                      ? 'Công tắc Tương tác (Interactive)'
                      : 'Interactive Toggle Switch'
                  }
                  description="Morphs radius, shadow & contrast"
                />

                <div className="flex flex-wrap gap-1.5">
                  <LoaderBadge loader="Vanilla" />
                  <LoaderBadge loader="Fabric" version="0.16" />
                  <LoaderBadge loader="Quilt" />
                  <LoaderBadge loader="Forge" />
                  <LoaderBadge loader="NeoForge" />
                </div>

                <PrecisionGauge
                  label="Telemetry Gauge Preview"
                  value={playGauge}
                  max={100}
                  unit="%"
                  tone="accent"
                />
                <input
                  id="theme-playground-gauge"
                  name="playGauge"
                  type="range"
                  min={5}
                  max={100}
                  value={playGauge}
                  onChange={(e) => setPlayGauge(Number(e.target.value))}
                  className="ui-slider"
                  aria-label="Playground gauge slider"
                />
              </div>
            </div>
          </UiverseCard>

          {/* Aetherium Adaptive Brand Matrix */}
          <UiverseCard padding="lg" className="flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xs font-bold uppercase tracking-wide">
                {language === 'vi'
                  ? 'Aetherium Adaptive Brand Matrix'
                  : 'Aetherium Adaptive Brand Matrix'}
              </h2>
              <UiverseBadge tone="accent">MORPH</UiverseBadge>
            </div>
            <p
              className="text-[11px] leading-relaxed"
              style={{ color: 'var(--ui-text-secondary)' }}
            >
              {language === 'vi'
                ? 'Biểu tượng Khối Tesseract chữ A tự động biến hình theo nhóm UI Kit và màu nhấn đang chọn.'
                : 'The Aether Tesseract emblem morphs automatically across UI Kit families and live accent tokens.'}
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  {
                    variant: 'master' as const,
                    title: 'Master Prismatic',
                    subtitle: 'OS Icon & Splash',
                    targetKit: null,
                    isActive: false,
                  },
                  {
                    variant: 'pixel-16bit' as const,
                    title: '16-Bit Pixel RPG',
                    subtitle: 'OVERWORLD Kits',
                    targetKit: 'overworld-rpg' as UiverseKitId,
                    isActive:
                      activeKit === 'overworld-rpg' ||
                      activeKit === 'overworld-parchment',
                  },
                  {
                    variant: 'aether-glass' as const,
                    title: 'Optical Glass',
                    subtitle: 'Aether Kits',
                    targetKit: 'aether-prismatic' as UiverseKitId,
                    isActive:
                      activeKit === 'aether-pearl' ||
                      activeKit === 'aether-prismatic',
                  },
                  {
                    variant: 'technical-hud' as const,
                    title: 'Isometric HUD',
                    subtitle: 'Tessera & Savepoint',
                    targetKit: 'tessera-isometric' as UiverseKitId,
                    isActive:
                      activeKit === 'tessera-isometric' ||
                      activeKit === 'savepoint-obsidian',
                  },
                ] as const
              ).map((item) => {
                const Tag = item.targetKit ? 'button' : 'div';
                return (
                  <Tag
                    key={item.variant}
                    {...(item.targetKit
                      ? {
                          type: 'button' as const,
                          onClick: () => setUiKit(item.targetKit),
                        }
                      : {})}
                    className="ui-panel p-3 flex items-center gap-3 text-left transition-all hover:scale-[1.01]"
                    style={{
                      borderRadius: 'var(--ui-radius-control)',
                      borderColor: item.isActive
                        ? 'var(--ui-accent)'
                        : 'var(--ui-border-color)',
                      boxShadow: item.isActive ? 'var(--ui-glow-accent)' : 'none',
                    }}
                  >
                    <AetheriumLogo variant={item.variant} size="sm" />
                    <div className="min-w-0">
                      <div
                        className="text-[11px] font-semibold truncate"
                        style={{ color: 'var(--ui-text-primary)' }}
                      >
                        {item.title}
                      </div>
                      <div
                        className="font-mono-tech text-[10px] truncate"
                        style={{ color: 'var(--ui-text-muted)' }}
                      >
                        {item.subtitle}
                      </div>
                    </div>
                  </Tag>
                );
              })}
            </div>
          </UiverseCard>
        </div>
      </div>
    </div>
  );
};
