import React, { useEffect, useId, useState } from 'react';
import clsx from 'clsx';
import { translate } from '../../i18n';
import {
  type AetheriumLogoVariant,
  UIVERSE_KIT_PRESETS,
  getLogoVariantForKit,
} from '../../services/themeEngine';
import { useLauncherStore } from '../../store/useLauncherStore';
import type { UiverseKitId } from '../../types';

export type AetheriumLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface AetheriumLogoProps {
  kitId?: UiverseKitId;
  variant?: 'auto' | AetheriumLogoVariant;
  size?: AetheriumLogoSize;
  showWordmark?: boolean;
  showSubtitle?: boolean;
  subtitleText?: string;
  interactive?: boolean;
  className?: string;
  onClick?: () => void;
  title?: string;
}

const SIZE_MAP: Record<
  AetheriumLogoSize,
  { box: number; titleClass: string; subClass: string; gap: string }
> = {
  xs: { box: 22, titleClass: 'text-[11px]', subClass: 'text-[9px]', gap: 'gap-2' },
  sm: { box: 30, titleClass: 'text-xs', subClass: 'text-[10px]', gap: 'gap-2.5' },
  md: { box: 40, titleClass: 'text-sm', subClass: 'text-[11px]', gap: 'gap-3' },
  lg: { box: 54, titleClass: 'text-base', subClass: 'text-xs', gap: 'gap-3.5' },
  xl: { box: 76, titleClass: 'text-xl', subClass: 'text-xs', gap: 'gap-4' },
};

const STYLIZED_A_PATH =
  'M32 10.5 L35 16.5 L20.3 46.2 L15.5 44 Z M36.2 19 L48.5 44 L43.7 46.2 L40.15 39 H26.2 L28.5 34.4 H37.9 L33.2 24.9 Z';

const MasterTesseractSvg: React.FC<{ uid: string; sizePx: number }> = ({
  uid,
  sizePx,
}) => (
  <svg
    width={sizePx}
    height={sizePx}
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className="shrink-0 block"
  >
    <defs>
      <linearGradient id={`${uid}-top`} x1="8" y1="4" x2="56" y2="32" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#222834" />
        <stop offset="100%" stopColor="#161B25" />
      </linearGradient>
      <linearGradient id={`${uid}-left`} x1="8" y1="18" x2="32" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#141923" />
        <stop offset="100%" stopColor="#0C0F16" />
      </linearGradient>
      <linearGradient id={`${uid}-right`} x1="56" y1="18" x2="32" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0E121A" />
        <stop offset="100%" stopColor="#07090E" />
      </linearGradient>
      <linearGradient id={`${uid}-rim`} x1="32" y1="4" x2="32" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#38BDF8" />
        <stop offset="35%" stopColor="#475569" />
        <stop offset="100%" stopColor="#1E293B" />
      </linearGradient>
      <linearGradient id={`${uid}-face`} x1="32" y1="10.5" x2="32" y2="46.2" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="60%" stopColor="#F1F5F9" />
        <stop offset="100%" stopColor="#CBD5E1" />
      </linearGradient>
    </defs>

    {/* Borderless Matte Graphite Isometric Hex-Cube */}
    <polygon points="32,4 56,18 32,32 8,18" fill={`url(#${uid}-top)`} />
    <polygon points="8,18 32,32 32,60 8,46" fill={`url(#${uid}-left)`} />
    <polygon points="56,18 56,46 32,60 32,32" fill={`url(#${uid}-right)`} />
    <path d="M8 18 L32 32 L56 18 M32 32 V60" stroke="#F8FAFC" strokeOpacity="0.08" strokeWidth="1" />
    <polygon
      points="32,4 56,18 56,46 32,60 8,46 8,18"
      stroke={`url(#${uid}-rim)`}
      strokeWidth="1.5"
      strokeLinejoin="miter"
    />

    {/* Stylized Diagonal-Stencil Sharp 'A' */}
    <path d={STYLIZED_A_PATH} fill={`url(#${uid}-face)`} />
  </svg>
);

const PixelTesseractSvg: React.FC<{ sizePx: number }> = ({ sizePx }) => (
  <svg
    width={sizePx}
    height={sizePx}
    viewBox="0 0 15 15"
    fill="none"
    shapeRendering="crispEdges"
    aria-hidden="true"
    className="shrink-0 block"
  >
    {/* Neutral Matte 16-Bit Cube Body */}
    <rect x="6" y="1" width="3" height="1" fill="var(--ui-bg-elevated)" />
    <rect x="4" y="2" width="7" height="1" fill="var(--ui-bg-elevated)" />
    <rect x="2" y="3" width="11" height="9" fill="var(--ui-bg-surface)" />
    <rect x="7" y="3" width="6" height="9" fill="var(--ui-bg-elevated)" />
    <rect x="4" y="12" width="7" height="1" fill="var(--ui-bg-surface)" />
    <rect x="6" y="13" width="3" height="1" fill="var(--ui-bg-surface)" />

    {/* Pixel Hex Rim with Top Accent Highlight */}
    <rect x="7" y="0" width="1" height="1" fill="var(--ui-accent)" />
    <rect x="5" y="1" width="2" height="1" fill="var(--ui-accent)" />
    <rect x="8" y="1" width="2" height="1" fill="var(--ui-accent)" />
    <rect x="3" y="2" width="2" height="1" fill="var(--ui-border-strong)" />
    <rect x="10" y="2" width="2" height="1" fill="var(--ui-border-strong)" />
    <rect x="1" y="3" width="2" height="1" fill="var(--ui-border-strong)" />
    <rect x="12" y="3" width="2" height="1" fill="var(--ui-border-strong)" />
    <rect x="1" y="4" width="1" height="7" fill="var(--ui-border-strong)" />
    <rect x="13" y="4" width="1" height="7" fill="var(--ui-border-color)" />
    <rect x="1" y="11" width="2" height="1" fill="var(--ui-border-color)" />
    <rect x="12" y="11" width="2" height="1" fill="var(--ui-border-color)" />
    <rect x="3" y="12" width="2" height="1" fill="var(--ui-border-color)" />
    <rect x="10" y="12" width="2" height="1" fill="var(--ui-border-color)" />
    <rect x="5" y="13" width="2" height="1" fill="var(--ui-border-color)" />
    <rect x="8" y="13" width="2" height="1" fill="var(--ui-border-color)" />
    <rect x="7" y="14" width="1" height="1" fill="var(--ui-border-color)" />

    {/* Stylized Stencil Sharp Pixel 'A' (1px Stencil Break + Angled Feet) */}
    <rect x="7" y="2" width="1" height="2" fill="var(--ui-text-primary)" />
    <rect x="6" y="4" width="1" height="2" fill="var(--ui-text-primary)" />
    <rect x="5" y="6" width="1" height="2" fill="var(--ui-text-primary)" />
    <rect x="4" y="8" width="1" height="2" fill="var(--ui-text-primary)" />
    <rect x="3" y="10" width="1" height="2" fill="var(--ui-text-primary)" />

    {/* Right Blade & Stencil Crossbar (1px diagonal gap from left blade) */}
    <rect x="9" y="5" width="1" height="2" fill="var(--ui-text-primary)" />
    <rect x="10" y="7" width="1" height="2" fill="var(--ui-text-primary)" />
    <rect x="6" y="9" width="5" height="1" fill="var(--ui-text-primary)" />
    <rect x="10" y="10" width="2" height="1" fill="var(--ui-text-primary)" />
    <rect x="11" y="11" width="1" height="1" fill="var(--ui-text-primary)" />
  </svg>
);

const AetherGlassSvg: React.FC<{ uid: string; sizePx: number }> = ({
  uid,
  sizePx,
}) => (
  <svg
    width={sizePx}
    height={sizePx}
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className="shrink-0 block"
  >
    <defs>
      <linearGradient id={`${uid}-g-rim`} x1="32" y1="4" x2="32" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="var(--ui-accent)" />
        <stop offset="40%" stopColor="var(--ui-border-strong)" />
        <stop offset="100%" stopColor="var(--ui-border-color)" />
      </linearGradient>
      <linearGradient id={`${uid}-g-face`} x1="32" y1="10.5" x2="32" y2="46.2" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="var(--ui-text-primary)" />
        <stop offset="100%" stopColor="var(--ui-text-secondary)" />
      </linearGradient>
    </defs>

    {/* Translucent Optical Hex-Cube */}
    <polygon points="32,4 56,18 32,32 8,18" fill="var(--ui-bg-elevated)" fillOpacity="0.9" />
    <polygon points="8,18 32,32 32,60 8,46" fill="var(--ui-bg-surface)" fillOpacity="0.85" />
    <polygon points="56,18 56,46 32,60 32,32" fill="var(--ui-bg-canvas)" fillOpacity="0.75" />

    <path
      d="M8 18 L32 32 L56 18 M32 32 V60"
      stroke="var(--ui-text-primary)"
      strokeOpacity="0.1"
      strokeWidth="1"
    />

    <polygon
      points="32,4 56,18 56,46 32,60 8,46 8,18"
      stroke={`url(#${uid}-g-rim)`}
      strokeWidth="1.5"
      strokeLinejoin="miter"
    />

    {/* Stylized Diagonal-Stencil Sharp 'A' */}
    <path d={STYLIZED_A_PATH} fill={`url(#${uid}-g-face)`} />
  </svg>
);

const TechnicalHudSvg: React.FC<{ uid: string; sizePx: number }> = ({
  uid,
  sizePx,
}) => (
  <svg
    width={sizePx}
    height={sizePx}
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className="shrink-0 block"
  >
    <defs>
      <linearGradient id={`${uid}-t-rim`} x1="32" y1="4" x2="32" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="var(--ui-accent)" />
        <stop offset="40%" stopColor="var(--ui-border-strong)" />
        <stop offset="100%" stopColor="var(--ui-border-color)" />
      </linearGradient>
      <linearGradient id={`${uid}-t-face`} x1="32" y1="10.5" x2="32" y2="46.2" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="var(--ui-text-primary)" />
        <stop offset="100%" stopColor="var(--ui-text-secondary)" />
      </linearGradient>
    </defs>

    {/* Matte Technical Isometric Hex-Cube */}
    <polygon points="32,4 56,18 32,32 8,18" fill="var(--ui-bg-elevated)" fillOpacity="0.95" />
    <polygon points="8,18 32,32 32,60 8,46" fill="var(--ui-bg-surface)" fillOpacity="0.95" />
    <polygon points="56,18 56,46 32,60 32,32" fill="var(--ui-bg-canvas)" fillOpacity="0.95" />

    <path
      d="M8 18 L32 32 L56 18 M32 32 V60"
      stroke="var(--ui-text-muted)"
      strokeOpacity="0.22"
      strokeWidth="1"
      strokeDasharray="2.5 2.5"
    />

    <polygon
      points="32,4 56,18 56,46 32,60 8,46 8,18"
      stroke={`url(#${uid}-t-rim)`}
      strokeWidth="1.5"
      strokeLinejoin="miter"
    />

    {/* Stylized Diagonal-Stencil Sharp 'A' */}
    <path d={STYLIZED_A_PATH} fill={`url(#${uid}-t-face)`} />
  </svg>
);

export const AetheriumLogo: React.FC<AetheriumLogoProps> = ({
  kitId,
  variant = 'auto',
  size = 'md',
  showWordmark = false,
  showSubtitle = false,
  subtitleText,
  interactive = false,
  className,
  onClick,
  title,
}) => {
  const uid = useId().replace(/:/g, '');
  const storeKit = useLauncherStore((s) => s.activeKit);
  const language = useLauncherStore((s) => s.language);

  const effectiveKit = kitId ?? storeKit;
  const resolvedVariant: AetheriumLogoVariant =
    variant === 'auto' ? getLogoVariantForKit(effectiveKit) : variant;

  const dims = SIZE_MAP[size];

  const renderMark = () => {
    switch (resolvedVariant) {
      case 'master':
        return <MasterTesseractSvg uid={uid} sizePx={dims.box} />;
      case 'pixel-16bit':
        return <PixelTesseractSvg sizePx={dims.box} />;
      case 'aether-glass':
        return <AetherGlassSvg uid={uid} sizePx={dims.box} />;
      case 'technical-hud':
        return <TechnicalHudSvg uid={uid} sizePx={dims.box} />;
    }
  };

  const resolvedSubtitle =
    subtitleText ?? translate(language, 'app.subtitle');

  const content = (
    <span className={clsx('inline-flex items-center min-w-0', dims.gap)}>
      <span
        className={clsx(
          'relative flex shrink-0 items-center justify-center transition-transform duration-200',
          interactive && 'group-hover:scale-105 group-active:scale-95',
        )}
        style={{ width: dims.box, height: dims.box }}
      >
        {renderMark()}
      </span>
      {showWordmark && (
        <span className="min-w-0 text-left">
          <span
            className={clsx(
              'block font-display font-bold tracking-[0.1em] truncate leading-tight',
              dims.titleClass,
            )}
            style={{ color: 'var(--ui-text-primary)' }}
          >
            {translate(language, 'app.brand')}
          </span>
          {showSubtitle && (
            <span
              className={clsx(
                'block font-mono-tech truncate mt-0.5 leading-tight',
                dims.subClass,
              )}
              style={{ color: 'var(--ui-text-muted)' }}
            >
              {resolvedSubtitle}
            </span>
          )}
        </span>
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        className={clsx(
          'group inline-flex items-center text-left min-w-0 transition-opacity focus:outline-none',
          interactive && 'cursor-pointer hover:opacity-95',
          className,
        )}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      title={title}
      className={clsx('group inline-flex items-center min-w-0', className)}
    >
      {content}
    </div>
  );
};

export const AetheriumBootSplash: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const activeKit = useLauncherStore((s) => s.activeKit);
  const [fading, setFading] = useState(false);
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFading(true), 520);
    const unmountTimer = window.setTimeout(() => setMounted(false), 820);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(unmountTimer);
    };
  }, []);

  if (!mounted) return null;

  const preset = UIVERSE_KIT_PRESETS[activeKit];

  return (
    <div
      role="status"
      aria-label="Aetherium Launcher Booting"
      onClick={() => {
        setFading(true);
        window.setTimeout(() => setMounted(false), 220);
      }}
      className={clsx(
        'fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 px-6 transition-opacity duration-300 cursor-pointer select-none',
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100',
      )}
      style={{
        background:
          'radial-gradient(circle at 50% 42%, rgba(56, 189, 248, 0.08), rgba(11, 13, 19, 0.96) 62%)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
      }}
    >
      <div
        className={clsx(
          'flex flex-col items-center gap-3.5 transition-transform duration-300',
          fading ? 'scale-95' : 'scale-100',
        )}
      >
        <AetheriumLogo variant="master" size="xl" />

        <div className="text-center">
          <div
            className="font-display text-2xl font-bold tracking-[0.2em]"
            style={{ color: '#F8FAFC' }}
          >
            AETHERIUM
          </div>
          <div
            className="font-mono-tech text-xs mt-1 tracking-wide"
            style={{ color: '#94A3B8' }}
          >
            {translate(language, 'app.subtitle')}
          </div>
        </div>

        <div
          className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-mono-tech"
          style={{
            background: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(148, 163, 184, 0.25)',
            color: '#E2E8F0',
          }}
        >
          <span
            className="h-2 w-2 rounded-full animate-pulse"
            style={{ background: '#38BDF8' }}
          />
          <span>{preset.name}</span>
        </div>
      </div>
    </div>
  );
};
