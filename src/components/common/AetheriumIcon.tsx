import React from 'react';
import clsx from 'clsx';
import type { ModLoaderType } from '../../types';

export type AetheriumIconName =
  // Nav (8)
  | 'launchpad'
  | 'instances'
  | 'mods'
  | 'servers'
  | 'accounts'
  | 'console'
  | 'create'
  | 'settings'
  // Actions (10)
  | 'play'
  | 'stop'
  | 'search'
  | 'download'
  | 'folder'
  | 'refresh'
  | 'update'
  | 'trash'
  | 'copy'
  | 'screenshots'
  // System (8)
  | 'verified'
  | 'offline'
  | 'ram-cpu'
  | 'storage'
  | 'palette'
  | 'sun'
  | 'moon'
  | 'alert'
  // Mod Loaders & Seasons (9)
  | 'loader-vanilla'
  | 'loader-fabric'
  | 'loader-forge'
  | 'loader-neoforge'
  | 'loader-quilt'
  | 'season-spring'
  | 'season-summer'
  | 'season-autumn'
  | 'season-winter';

export interface AetheriumIconProps
  extends Omit<React.SVGProps<SVGSVGElement>, 'name'> {
  name: AetheriumIconName;
  size?: number | string;
  tone?: 'default' | 'cta';
}

export function getLoaderIconName(
  loader: ModLoaderType | string,
): AetheriumIconName {
  switch (loader) {
    case 'Fabric':
      return 'loader-fabric';
    case 'Forge':
      return 'loader-forge';
    case 'NeoForge':
      return 'loader-neoforge';
    case 'Quilt':
      return 'loader-quilt';
    case 'Vanilla':
    default:
      return 'loader-vanilla';
  }
}

const PLAY = 'var(--ae-ic-play, #22C55E)';
const PLAY_HI = 'var(--ae-ic-play-hi, #86EFAC)';

const SPARKLES_MAIN =
  'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z';

export const AetheriumIcon: React.FC<AetheriumIconProps> = React.memo(
  ({ name, size = 24, tone = 'default', className, ...rest }) => {
    const isCta = tone === 'cta';

    const renderContent = (): React.ReactNode => {
      switch (name) {
        // === NAV (8) ===
        case 'launchpad':
          return (
            <>
              <path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" />
              <path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" />
              <path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" />
              <path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" />
            </>
          );
        case 'instances':
          return (
            <>
              <path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z" />
              <line x1="6" x2="10" y1="11" y2="11" />
              <line x1="8" x2="8" y1="9" y2="13" />
              <line x1="15" x2="15.01" y1="12" y2="12" />
              <line x1="18" x2="18.01" y1="10" y2="10" />
            </>
          );
        case 'mods':
          return (
            <>
              <path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z" />
              <path d="M12 22V12" />
              <polyline points="3.29 7 12 12 20.71 7" />
              <path d="m7.5 4.27 9 5.15" />
            </>
          );
        case 'servers':
          return (
            <>
              <circle cx="12" cy="12" r="10" />
              <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
              <path d="M2 12h20" />
            </>
          );
        case 'accounts':
          return (
            <>
              <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </>
          );
        case 'console':
          return (
            <>
              <polyline points="4 17 10 11 4 5" />
              <line x1="12" x2="20" y1="19" y2="19" />
            </>
          );
        case 'create':
          return (
            <>
              <circle cx="12" cy="12" r="10" />
              <path d="M8 12h8" />
              <path d="M12 8v8" />
            </>
          );
        case 'settings':
          return (
            <>
              <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
              <circle cx="12" cy="12" r="3" />
            </>
          );

        // === ACTIONS (10) ===
        case 'play':
          if (isCta) {
            return (
              <>
                <path
                  d="M6.8 6.4 C6.8 5.2 8.1 4.5 9.1 5.1 L18.9 11.5 C19.8 12.1 19.8 13.4 18.9 14.0 L9.1 20.1 C8.1 20.7 6.8 20.0 6.8 18.8 Z"
                  fill="#DCFCE7"
                  fillOpacity="0.72"
                  stroke="none"
                />
                <path
                  d="M6.8 5.4 C6.8 4.2 8.1 3.5 9.1 4.1 L18.9 10.5 C19.8 11.1 19.8 12.4 18.9 13.0 L9.1 19.1 C8.1 19.7 6.8 19.0 6.8 17.8 Z"
                  fill="#FFFFFF"
                  stroke="none"
                />
              </>
            );
          }
          return (
            <>
              <path
                d="M6.8 5.2 C6.8 4.0 8.1 3.3 9.1 3.9 L18.9 10.3 C19.8 10.9 19.8 12.2 18.9 12.8 L9.1 18.9 C8.1 19.5 6.8 18.8 6.8 17.6 Z"
                fill={PLAY}
                stroke="none"
              />
              <path d="M9.0 6.8 L13.8 9.8" stroke={PLAY_HI} strokeWidth={1.6} />
            </>
          );
        case 'stop':
          if (isCta) {
            return (
              <>
                <rect
                  x="4.5"
                  y="5.2"
                  width="15"
                  height="14.8"
                  rx="3.6"
                  fill="#FEE2E2"
                  fillOpacity="0.68"
                  stroke="none"
                />
                <rect x="4.5" y="4.2" width="15" height="14.2" rx="3.6" fill="#FFFFFF" stroke="none" />
              </>
            );
          }
          return <rect x="4" y="4" width="16" height="16" rx="2.5" />;
        case 'search':
          return (
            <>
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </>
          );
        case 'download':
          return (
            <>
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" x2="12" y1="15" y2="3" />
            </>
          );
        case 'folder':
          return (
            <path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" />
          );
        case 'refresh':
          return (
            <>
              <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
              <path d="M21 3v5h-5" />
              <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
              <path d="M8 16H3v5" />
            </>
          );
        case 'update':
          return (
            <>
              <circle cx="12" cy="12" r="10" />
              <path d="m16 12-4-4-4 4" />
              <path d="M12 16V8" />
            </>
          );
        case 'trash':
          return (
            <>
              <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
              <path d="M3 6h18" />
              <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
              <line x1="10" x2="10" y1="11" y2="17" />
              <line x1="14" x2="14" y1="11" y2="17" />
            </>
          );
        case 'copy':
          return (
            <>
              <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
              <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
            </>
          );
        case 'screenshots':
          return (
            <>
              <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
              <circle cx="9" cy="9" r="2" />
              <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
            </>
          );

        // === SYSTEM & TELEMETRY (8) ===
        case 'verified':
          return (
            <>
              <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
              <path d="m9 12 2 2 4-4" />
            </>
          );
        case 'offline':
          return (
            <>
              <path d="m2 2 20 20" />
              <path d="M5.782 5.782A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.307-.193" />
              <path d="M21.532 16.5A4.5 4.5 0 0 0 17.5 10h-1.79A7.008 7.008 0 0 0 10 5.07" />
            </>
          );
        case 'ram-cpu':
          return (
            <>
              <path d="m12 14 4-4" />
              <path d="M3.34 19a10 10 0 1 1 17.32 0" />
            </>
          );
        case 'storage':
          return (
            <>
              <line x1="22" x2="2" y1="12" y2="12" />
              <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
              <line x1="6" x2="6.01" y1="16" y2="16" />
              <line x1="10" x2="10.01" y1="16" y2="16" />
            </>
          );
        case 'palette':
          return (
            <>
              <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
              <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
              <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
              <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
              <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
            </>
          );
        case 'sun':
          return (
            <>
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2" />
              <path d="M12 20v2" />
              <path d="m4.93 4.93 1.41 1.41" />
              <path d="m17.66 17.66 1.41 1.41" />
              <path d="M2 12h2" />
              <path d="M20 12h2" />
              <path d="m6.34 17.66-1.41 1.41" />
              <path d="m19.07 4.93-1.41 1.41" />
            </>
          );
        case 'moon':
          return <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />;
        case 'alert':
          return (
            <>
              <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
              <path d="M12 9v4" />
              <path d="M12 17h.01" />
            </>
          );

        // === MOD LOADERS & SEASONS (9) ===
        case 'loader-vanilla':
          return (
            <>
              <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
              <path d="m3.3 7 8.7 5 8.7-5" />
              <path d="M12 22V12" />
            </>
          );
        case 'loader-fabric':
          return (
            <>
              <path d="M12.67 19a2 2 0 0 0 1.416-.588l6.154-6.172a6 6 0 0 0-8.49-8.49L5.586 9.914A2 2 0 0 0 5 11.328V18a1 1 0 0 0 1 1z" />
              <path d="M16 8 2 22" />
              <path d="M17.5 15H9" />
            </>
          );
        case 'loader-forge':
          return (
            <>
              <path d="M7 10H6a4 4 0 0 1-4-4 1 1 0 0 1 1-1h4" />
              <path d="M7 5a1 1 0 0 1 1-1h13a1 1 0 0 1 1 1 7 7 0 0 1-7 7H8a1 1 0 0 1-1-1z" />
              <path d="M9 12v5" />
              <path d="M15 12v5" />
              <path d="M5 20a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3 1 1 0 0 1-1 1H6a1 1 0 0 1-1-1" />
            </>
          );
        case 'loader-neoforge':
          return (
            <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
          );
        case 'loader-quilt':
        case 'season-summer':
          return (
            <>
              <path d={SPARKLES_MAIN} />
              <path d="M20 3v4" />
              <path d="M22 5h-4" />
              <path d="M4 17v2" />
              <path d="M5 18H3" />
            </>
          );
        case 'season-spring':
          return (
            <>
              <path d="M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1" />
              <circle cx="12" cy="8" r="2" />
              <path d="M12 10v12" />
              <path d="M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5Z" />
              <path d="M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5Z" />
            </>
          );
        case 'season-autumn':
          return (
            <>
              <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
              <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
            </>
          );
        case 'season-winter':
          return (
            <>
              <path d="m10 20-1.25-2.5L6 18" />
              <path d="M10 4 8.75 6.5 6 6" />
              <path d="m14 20 1.25-2.5L18 18" />
              <path d="m14 4 1.25 2.5L18 6" />
              <path d="m17 21-3-6h-4" />
              <path d="m17 3-3 6 1.5 3" />
              <path d="M2 12h6.5L10 9" />
              <path d="m20 10-1.5 2 1.5 2" />
              <path d="M22 12h-6.5L14 15" />
              <path d="m4 10 1.5 2L4 14" />
              <path d="m7 21 3-6-1.5-3" />
              <path d="m7 3 3 6h4" />
            </>
          );
      }
    };

    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.85}
        strokeLinecap="round"
        strokeLinejoin="round"
        width={size}
        height={size}
        aria-hidden={rest['aria-label'] ? undefined : true}
        className={clsx('inline-block shrink-0', className)}
        {...rest}
      >
        {renderContent()}
      </svg>
    );
  },
);

AetheriumIcon.displayName = 'AetheriumIcon';
