import React, { useId } from 'react';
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

const C = {
  green: 'var(--ae-ic-green, #46D94C)',
  greenHi: 'var(--ae-ic-green-hi, #7EEB82)',
  greenLo: 'var(--ae-ic-green-lo, #26A835)',
  sky: 'var(--ae-ic-sky, #38BDF8)',
  skyHi: 'var(--ae-ic-sky-hi, #7DD3FC)',
  skyLo: 'var(--ae-ic-sky-lo, #0284C7)',
  ice: 'var(--ae-ic-ice, #C7EEFF)',
  gold: 'var(--ae-ic-gold, #FACC15)',
  goldHi: 'var(--ae-ic-gold-hi, #FEF08A)',
  goldLo: 'var(--ae-ic-gold-lo, #CA8A04)',
  orange: 'var(--ae-ic-orange, #FB923C)',
  orangeLo: 'var(--ae-ic-orange-lo, #EA580C)',
  red: 'var(--ae-ic-red, #F87171)',
  redHi: 'var(--ae-ic-red-hi, #FCA5A5)',
  redLo: 'var(--ae-ic-red-lo, #DC2626)',
  pink: 'var(--ae-ic-pink, #F472B6)',
  pinkHi: 'var(--ae-ic-pink-hi, #F9A8D4)',
  violet: 'var(--ae-ic-violet, #A78BFA)',
  violetHi: 'var(--ae-ic-violet-hi, #C4B5FD)',
  violetLo: 'var(--ae-ic-violet-lo, #7C3AED)',
  slate: 'var(--ae-ic-slate, #7E8FA8)',
  slateHi: 'var(--ae-ic-slate-hi, #A8B7CC)',
  slateLo: 'var(--ae-ic-slate-lo, #55657D)',
  panel: 'var(--ae-ic-panel, #2D3A4F)',
  panelHi: 'var(--ae-ic-panel-hi, #42536E)',
  panelLo: 'var(--ae-ic-panel-lo, #1D2738)',
  ink: 'var(--ae-ic-ink, #131A26)',
  cream: 'var(--ae-ic-cream, #E6EDF7)',
  creamLo: 'var(--ae-ic-cream-lo, #B4C2D6)',
  wood: 'var(--ae-ic-wood, #DFA96B)',
  woodHi: 'var(--ae-ic-wood-hi, #F2C994)',
  woodLo: 'var(--ae-ic-wood-lo, #B57F42)',
  dirt: 'var(--ae-ic-dirt, #A87043)',
  dirtLo: 'var(--ae-ic-dirt-lo, #82532D)',
  parchment: 'var(--ae-ic-parchment, #F3E3C3)',
  parchmentMid: 'var(--ae-ic-parchment-mid, #DFC495)',
  parchmentLo: 'var(--ae-ic-parchment-lo, #BA9762)',
  star: 'var(--ae-ic-star, #FDE047)',
  white: 'var(--ae-ic-white, #FFFFFF)',
} as const;

function buildGearPath(
  cx: number,
  cy: number,
  teeth: number,
  rOuter: number,
  rRoot: number,
): string {
  const step = (Math.PI * 2) / teeth;
  const pts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step - Math.PI / 2;
    const angles: Array<[number, number]> = [
      [a0 - step * 0.23, rRoot],
      [a0 - step * 0.13, rOuter],
      [a0 + step * 0.13, rOuter],
      [a0 + step * 0.23, rRoot],
    ];
    for (const [ang, r] of angles) {
      pts.push(
        `${(cx + Math.cos(ang) * r).toFixed(2)} ${(cy + Math.sin(ang) * r).toFixed(2)}`,
      );
    }
  }
  return `M${pts[0]} L${pts.slice(1).join(' L')} Z`;
}

const GEAR_LO = buildGearPath(12, 12.8, 8, 9.2, 6.9);
const GEAR_MAIN = buildGearPath(12, 11.4, 8, 9.2, 6.9);
const SUN_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];
const SPRING_ANGLES = [0, 72, 144, 216, 288];
const SUMMER_ANGLES = [-60, -30, 0, 30, 60];
const WINTER_ANGLES = [0, 60, 120, 180, 240, 300];

export const AetheriumIcon: React.FC<AetheriumIconProps> = React.memo(
  ({ name, size = 24, tone = 'default', className, ...rest }) => {
    const uid = useId();
    const isCta = tone === 'cta';

    const renderContent = (): React.ReactNode => {
      switch (name) {
        // === NAV (8) ===
        case 'launchpad':
          return (
            <>
              <path d="M8.5 13.6 L4.6 16.4 L4.6 19.2 L8.8 17.4 Z" fill={C.red} stroke={C.redLo} strokeWidth="0.5" strokeLinejoin="round" />
              <path d="M15.5 13.6 L19.4 16.4 L19.4 19.2 L15.2 17.4 Z" fill={C.redLo} stroke={C.redLo} strokeWidth="0.5" strokeLinejoin="round" />
              <path d="M9.6 17.6 H14.4 L12 21.6 Z" fill={C.orange} />
              <path d="M10.7 17.6 H13.3 L12 20.1 Z" fill={C.gold} />
              <path d="M12 2.4 C15.2 5.2 16.3 9.8 15.8 15.6 L14.6 17.4 H9.4 L8.2 15.6 C7.7 9.8 8.8 5.2 12 2.4 Z" fill={C.cream} />
              <path d="M12 2.4 C15.2 5.2 16.3 9.8 15.8 15.6 L14.6 17.4 H12 Z" fill={C.creamLo} fillOpacity="0.65" />
              <path d="M12 2.4 C13.5 3.7 14.5 5.4 15.1 7.2 H8.9 C9.5 5.4 10.5 3.7 12 2.4 Z" fill={C.red} />
              <path d="M12 2.4 C13.5 3.7 14.5 5.4 15.1 7.2 H12 Z" fill={C.redLo} />
              <rect x="9.4" y="15.8" width="5.2" height="1.6" rx="0.8" fill={C.slateLo} />
              <circle cx="12" cy="11.2" r="2.7" fill={C.slate} />
              <circle cx="12" cy="11.2" r="1.75" fill={C.sky} />
              <circle cx="11.35" cy="10.55" r="0.65" fill={C.white} />
            </>
          );
        case 'instances': // Bản B — Lưới Thư viện 4 ô 2×2
          return (
            <>
              <rect x="3.2" y="3.4" width="7.6" height="7.6" rx="2.3" fill={C.skyLo} />
              <rect x="3.2" y="3.0" width="7.6" height="6.6" rx="2.2" fill={C.sky} />
              <rect x="4.9" y="4.1" width="2.8" height="1.0" rx="0.5" fill={C.skyHi} />
              <rect x="13.2" y="3.4" width="7.6" height="7.6" rx="2.3" fill={C.greenLo} />
              <rect x="13.2" y="3.0" width="7.6" height="6.6" rx="2.2" fill={C.green} />
              <rect x="14.9" y="4.1" width="2.8" height="1.0" rx="0.5" fill={C.greenHi} />
              <rect x="3.2" y="13.4" width="7.6" height="7.6" rx="2.3" fill={C.goldLo} />
              <rect x="3.2" y="13.0" width="7.6" height="6.6" rx="2.2" fill={C.gold} />
              <rect x="4.9" y="14.1" width="2.8" height="1.0" rx="0.5" fill={C.goldHi} />
              <rect x="13.2" y="13.4" width="7.6" height="7.6" rx="2.3" fill={C.violetLo} />
              <rect x="13.2" y="13.0" width="7.6" height="6.6" rx="2.2" fill={C.violet} />
              <rect x="14.9" y="14.1" width="2.8" height="1.0" rx="0.5" fill={C.violetHi} />
            </>
          );
        case 'mods':
          return (
            <>
              <polygon points="12,2.6 20.1,7.3 12,12 3.9,7.3" fill={C.woodHi} />
              <polygon points="3.9,7.3 12,12 12,21.4 3.9,16.7" fill={C.wood} />
              <polygon points="20.1,7.3 12,12 12,21.4 20.1,16.7" fill={C.woodLo} />
              <polygon points="7.8,5.03 9.9,3.82 18.0,8.52 15.9,9.73" fill={C.sky} />
              <polygon points="15.9,9.73 18.0,8.52 18.0,12.5 15.9,13.7" fill={C.skyLo} />
            </>
          );
        case 'servers':
          return (
            <>
              <rect x="6.9" y="9.6" width="1.8" height="4.8" fill={C.skyLo} />
              <rect x="15.3" y="9.6" width="1.8" height="4.8" fill={C.skyLo} />
              <rect x="3.0" y="3.4" width="18.0" height="7.2" rx="2.4" fill={C.slateLo} />
              <rect x="3.0" y="3.4" width="18.0" height="5.6" rx="2.4" fill={C.slate} />
              <rect x="5.6" y="4.3" width="5.2" height="1.0" rx="0.5" fill={C.slateHi} />
              <circle cx="6.8" cy="6.6" r="1.45" fill={C.green} />
              <rect x="10.4" y="5.8" width="7.6" height="1.6" rx="0.8" fill={C.ink} />
              <rect x="3.0" y="13.4" width="18.0" height="7.2" rx="2.4" fill={C.slateLo} />
              <rect x="3.0" y="13.4" width="18.0" height="5.6" rx="2.4" fill={C.slate} />
              <rect x="5.6" y="14.3" width="5.2" height="1.0" rx="0.5" fill={C.slateHi} />
              <circle cx="6.8" cy="16.6" r="1.45" fill={C.sky} />
              <rect x="10.4" y="15.8" width="7.6" height="1.6" rx="0.8" fill={C.ink} />
            </>
          );
        case 'accounts': { // Bản A — Huy hiệu Avatar tròn xanh dương
          const cid = `ae-acc-${uid}`;
          return (
            <>
              <defs>
                <clipPath id={cid}>
                  <circle cx="12" cy="11.4" r="8.6" />
                </clipPath>
              </defs>
              <circle cx="12" cy="12.6" r="8.6" fill={C.skyLo} />
              <circle cx="12" cy="11.4" r="8.6" fill={C.sky} />
              <path d="M6.8 6.6 A6.8 6.8 0 0 1 11.8 4.4" stroke={C.skyHi} strokeWidth="1.5" strokeLinecap="round" fill="none" />
              <g clipPath={`url(#${cid})`}>
                <circle cx="12" cy="9.0" r="2.9" fill={C.white} />
                <path d="M5.6 20.2 C6.0 15.6 8.5 13.4 12 13.4 C15.5 13.4 18.0 15.6 18.4 20.2 Z" fill={C.white} />
              </g>
            </>
          );
        }
        case 'console':
          return (
            <>
              <rect x="2.6" y="4.2" width="18.8" height="16.4" rx="4.0" fill={C.panelLo} />
              <rect x="2.6" y="3.6" width="18.8" height="15.2" rx="3.8" fill={C.panel} />
              <rect x="5.4" y="5.1" width="5.8" height="1.3" rx="0.65" fill={C.panelHi} />
              <path d="M6.6 8.9 L10.6 11.7 L6.6 14.5" stroke={C.green} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <rect x="12.2" y="13.3" width="5.2" height="2.3" rx="1.15" fill={C.sky} />
            </>
          );
        case 'create':
          return (
            <>
              <rect x="3.0" y="3.0" width="18.0" height="18.0" rx="5.5" fill={C.greenLo} />
              <rect x="3.0" y="3.0" width="18.0" height="15.6" rx="5.2" fill={C.green} />
              <rect x="6.4" y="4.5" width="5.4" height="1.4" rx="0.7" fill={C.greenHi} />
              <path d="M12 6.8 V14.8 M8.0 10.8 H16.0" stroke={C.white} strokeWidth="2.8" strokeLinecap="round" />
            </>
          );
        case 'settings':
          return (
            <>
              <path d={GEAR_LO} fill={C.slateLo} stroke={C.slateLo} strokeWidth="0.9" strokeLinejoin="round" />
              <path d={GEAR_MAIN} fill={C.slate} stroke={C.slate} strokeWidth="0.9" strokeLinejoin="round" />
              <circle cx="12" cy="11.4" r="4.6" fill={C.slateLo} />
              <circle cx="12" cy="11.4" r="2.75" fill={C.sky} />
              <circle cx="11.2" cy="10.6" r="0.8" fill={C.ice} />
            </>
          );

        // === ACTIONS (10) ===
        case 'play':
          if (isCta) {
            return (
              <>
                <path d="M6.8 6.4 C6.8 5.2 8.1 4.5 9.1 5.1 L18.9 11.5 C19.8 12.1 19.8 13.4 18.9 14.0 L9.1 20.1 C8.1 20.7 6.8 20.0 6.8 18.8 Z" fill="#DCFCE7" fillOpacity="0.75" />
                <path d="M6.8 5.4 C6.8 4.2 8.1 3.5 9.1 4.1 L18.9 10.5 C19.8 11.1 19.8 12.4 18.9 13.0 L9.1 19.1 C8.1 19.7 6.8 19.0 6.8 17.8 Z" fill={C.white} />
              </>
            );
          }
          return (
            <>
              <path d="M6.8 6.4 C6.8 5.2 8.1 4.5 9.1 5.1 L18.9 11.5 C19.8 12.1 19.8 13.4 18.9 14.0 L9.1 20.1 C8.1 20.7 6.8 20.0 6.8 18.8 Z" fill={C.greenLo} />
              <path d="M6.8 5.2 C6.8 4.0 8.1 3.3 9.1 3.9 L18.9 10.3 C19.8 10.9 19.8 12.2 18.9 12.8 L9.1 18.9 C8.1 19.5 6.8 18.8 6.8 17.6 Z" fill={C.green} />
              <path d="M8.9 6.6 L13.8 9.7" stroke={C.greenHi} strokeWidth="1.5" strokeLinecap="round" />
            </>
          );
        case 'stop':
          if (isCta) {
            return (
              <>
                <rect x="4.0" y="4.8" width="16.0" height="15.6" rx="4.2" fill="#FEE2E2" fillOpacity="0.72" />
                <rect x="4.0" y="4.0" width="16.0" height="14.2" rx="4.0" fill={C.white} />
              </>
            );
          }
          return (
            <>
              <rect x="4.0" y="4.0" width="16.0" height="16.4" rx="4.2" fill={C.redLo} />
              <rect x="4.0" y="4.0" width="16.0" height="14.2" rx="4.0" fill={C.red} />
              <rect x="6.8" y="5.4" width="5.0" height="1.35" rx="0.68" fill={C.redHi} />
              <rect x="8.8" y="8.2" width="6.4" height="5.8" rx="1.6" fill={C.redLo} />
            </>
          );
        case 'search': // Bản A — Vành xanh dương + cán xám thép 45°
          return (
            <>
              <path d="M14.2 14.2 L16.0 16.0" stroke={C.slateHi} strokeWidth="2.6" strokeLinecap="butt" />
              <g transform="rotate(45 17.6 17.6)">
                <rect x="14.8" y="15.8" width="5.8" height="3.6" rx="1.8" fill={C.slateLo} />
                <rect x="14.8" y="15.4" width="5.8" height="2.8" rx="1.4" fill={C.slate} />
              </g>
              <circle cx="10.0" cy="10.9" r="6.6" fill={C.skyLo} />
              <circle cx="10.0" cy="9.9" r="6.6" fill={C.sky} />
              <circle cx="10.0" cy="9.9" r="4.3" fill={C.ice} />
              <path d="M7.4 8.9 A2.9 2.9 0 0 1 9.4 7.2" stroke={C.white} strokeWidth="1.5" strokeLinecap="round" fill="none" />
            </>
          );
        case 'download':
          return (
            <>
              <path d="M3.6 14.8 C3.6 13.9 4.3 13.2 5.2 13.2 H6.6 C7.5 13.2 8.2 13.9 8.2 14.8 V16.6 H15.8 V14.8 C15.8 13.9 16.5 13.2 17.4 13.2 H18.8 C19.7 13.2 20.4 13.9 20.4 14.8 V18.2 C20.4 19.6 19.2 20.8 17.8 20.8 H6.2 C4.8 20.8 3.6 19.6 3.6 18.2 Z" fill={C.slateLo} />
              <path d="M3.6 14.4 C3.6 13.6 4.2 13.0 5.0 13.0 H6.8 C7.6 13.0 8.2 13.6 8.2 14.4 V16.2 H15.8 V14.4 C15.8 13.6 16.4 13.0 17.2 13.0 H19.0 C19.8 13.0 20.4 13.6 20.4 14.4 V17.2 C20.4 18.5 19.3 19.4 18.0 19.4 H6.0 C4.7 19.4 3.6 18.5 3.6 17.2 Z" fill={C.slate} />
              <path d="M10.2 3.8 C10.2 3.1 10.8 2.6 11.4 2.6 H12.6 C13.2 2.6 13.8 3.1 13.8 3.8 V9.2 H16.0 C17.0 9.2 17.5 10.4 16.8 11.1 L12.8 15.1 C12.35 15.55 11.65 15.55 11.2 15.1 L7.2 11.1 C6.5 10.4 7.0 9.2 8.0 9.2 H10.2 Z" fill={C.green} />
              <path d="M10.2 3.8 C10.2 3.1 10.8 2.6 11.4 2.6 H12.0 V15.4 C11.7 15.4 11.4 15.3 11.2 15.1 L7.2 11.1 C6.5 10.4 7.0 9.2 8.0 9.2 H10.2 Z" fill={C.greenHi} />
            </>
          );
        case 'folder':
          return (
            <>
              <path d="M2.8 6.8 C2.8 5.4 3.9 4.2 5.3 4.2 H9.2 C9.95 4.2 10.65 4.6 11.1 5.2 L12.1 6.6 H18.7 C20.1 6.6 21.2 7.7 21.2 9.1 V12.4 H2.8 Z" fill={C.goldLo} />
              <rect x="2.8" y="8.2" width="18.4" height="11.6" rx="2.8" fill={C.goldLo} />
              <rect x="2.8" y="8.2" width="18.4" height="9.8" rx="2.8" fill={C.gold} />
              <rect x="5.4" y="9.8" width="5.8" height="1.5" rx="0.75" fill={C.goldHi} />
            </>
          );
        case 'refresh':
          return (
            <>
              <g transform="rotate(0 12 12)">
                <path d="M5.47 8.96 A7.2 7.2 0 0 1 18.53 8.96" stroke={C.sky} strokeWidth="2.6" strokeLinecap="round" fill="none" />
                <polygon points="19.8,10.8 15.3,9.6 19.4,6.1" fill={C.sky} />
              </g>
              <g transform="rotate(180 12 12)">
                <path d="M5.47 8.96 A7.2 7.2 0 0 1 18.53 8.96" stroke={C.skyLo} strokeWidth="2.6" strokeLinecap="round" fill="none" />
                <polygon points="19.8,10.8 15.3,9.6 19.4,6.1" fill={C.skyLo} />
              </g>
            </>
          );
        case 'update':
          return (
            <>
              <circle cx="12" cy="12.6" r="8.6" fill={C.skyLo} />
              <circle cx="12" cy="11.4" r="8.6" fill={C.sky} />
              <path d="M6.8 6.6 A6.8 6.8 0 0 1 11.8 4.4" stroke={C.skyHi} strokeWidth="1.6" strokeLinecap="round" fill="none" />
              <path d="M12 6.0 L16.6 10.8 H13.7 V15.8 C13.7 16.4 13.2 16.9 12.6 16.9 H11.4 C10.8 16.9 10.3 16.4 10.3 15.8 V10.8 H7.4 Z" fill={C.white} />
            </>
          );
        case 'trash':
          return (
            <>
              <path d="M5.8 7.8 H18.2 L17.3 18.9 C17.2 20.0 16.3 20.9 15.1 20.9 H8.9 C7.7 20.9 6.8 20.0 6.7 18.9 Z" fill={C.redLo} />
              <path d="M5.8 7.8 H18.2 L17.5 17.5 C17.4 18.6 16.5 19.4 15.3 19.4 H8.7 C7.5 19.4 6.6 18.6 6.5 17.5 Z" fill={C.red} />
              <rect x="4.0" y="4.8" width="16.0" height="2.4" rx="1.2" fill={C.redLo} />
              <path d="M9.4 3.6 C9.4 3.0 9.9 2.5 10.5 2.5 H13.5 C14.1 2.5 14.6 3.0 14.6 3.6 V4.8 H9.4 Z" fill={C.red} />
              <rect x="9.4" y="10.4" width="1.8" height="6.4" rx="0.9" fill={C.white} fillOpacity="0.92" />
              <rect x="12.8" y="10.4" width="1.8" height="6.4" rx="0.9" fill={C.white} fillOpacity="0.92" />
            </>
          );
        case 'copy':
          return (
            <>
              <rect x="8.4" y="3.2" width="11.4" height="12.8" rx="2.6" fill={C.skyLo} />
              <rect x="8.4" y="3.2" width="11.4" height="11.2" rx="2.6" fill={C.sky} />
              <rect x="4.2" y="8.0" width="11.4" height="12.8" rx="2.6" fill={C.creamLo} />
              <rect x="4.2" y="8.0" width="11.4" height="11.4" rx="2.6" fill={C.cream} />
              <rect x="6.9" y="11.4" width="6.0" height="1.6" rx="0.8" fill={C.sky} />
              <rect x="6.9" y="14.6" width="4.0" height="1.6" rx="0.8" fill={C.slateHi} />
            </>
          );
        case 'screenshots': { // Bản B — Khung ảnh phong cảnh
          const cid = `ae-pic-${uid}`;
          return (
            <>
              <defs>
                <clipPath id={cid}>
                  <rect x="4.8" y="5.6" width="14.4" height="11.0" rx="1.8" />
                </clipPath>
              </defs>
              <rect x="2.8" y="4.2" width="18.4" height="16.2" rx="3.4" fill={C.creamLo} />
              <rect x="2.8" y="3.6" width="18.4" height="15.0" rx="3.2" fill={C.cream} />
              <g clipPath={`url(#${cid})`}>
                <rect x="4.8" y="5.6" width="14.4" height="11.0" fill={C.sky} />
                <circle cx="15.4" cy="8.5" r="1.65" fill={C.gold} />
                <path d="M10.4 16.6 L14.8 11.4 L19.6 16.6 Z" fill={C.greenLo} />
                <path d="M4.4 16.6 L9.6 10.2 L15.4 16.6 Z" fill={C.green} />
              </g>
            </>
          );
        }

        // === SYSTEM & TELEMETRY (8) ===
        case 'verified':
          return (
            <>
              <path d="M12 2.8 L19.4 5.7 V11.4 C19.4 16.0 16.2 19.5 12 21.2 C7.8 19.5 4.6 16.0 4.6 11.4 V5.7 Z" fill={C.green} />
              <path d="M12 2.8 L19.4 5.7 V11.4 C19.4 16.0 16.2 19.5 12 21.2 Z" fill={C.greenLo} />
              <path d="M8.2 12.1 L10.8 14.7 L16.0 9.5" stroke={C.white} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </>
          );
        case 'offline': {
          const mid = `ae-off-${uid}`;
          return (
            <>
              <defs>
                <mask id={mid} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
                  <rect x="0" y="0" width="24" height="24" fill="#FFFFFF" />
                  <path d="M4.2 4.2 L19.8 19.8" stroke="#000000" strokeWidth="4.2" strokeLinecap="round" />
                </mask>
              </defs>
              <g mask={`url(#${mid})`}>
                <path d="M7.0 18.4 H17.0 C19.3 18.4 21.0 16.6 21.0 14.4 C21.0 12.4 19.5 10.7 17.6 10.4 C16.9 7.7 14.5 6.0 11.6 6.0 C8.5 6.0 6.0 8.2 5.5 11.1 C4.0 11.7 3.0 13.0 3.0 14.7 C3.0 16.8 4.8 18.4 7.0 18.4 Z" fill={C.creamLo} />
                <path d="M7.0 17.2 H17.0 C19.3 17.2 21.0 15.6 21.0 13.6 C21.0 11.8 19.5 10.3 17.6 10.0 C16.9 7.4 14.5 5.8 11.6 5.8 C8.5 5.8 6.0 8.0 5.5 10.8 C4.0 11.4 3.0 12.7 3.0 14.2 C3.0 16.0 4.8 17.2 7.0 17.2 Z" fill={C.cream} />
              </g>
              <path d="M4.2 4.2 L19.8 19.8" stroke={C.red} strokeWidth="2.4" strokeLinecap="round" />
            </>
          );
        }
        case 'ram-cpu': // Bản B — Đồng hồ Hiệu năng Speedometer
          return (
            <>
              <circle cx="12" cy="12.8" r="8.6" fill={C.panelLo} />
              <circle cx="12" cy="11.6" r="8.6" fill={C.panel} />
              <path d="M6.55 14.18 A5.8 5.8 0 1 1 17.45 14.18" stroke={C.slateLo} strokeWidth="2.3" strokeLinecap="round" fill="none" />
              <path d="M6.55 14.18 A5.8 5.8 0 0 1 16.10 8.10" stroke={C.green} strokeWidth="2.3" strokeLinecap="round" fill="none" />
              <path d="M12 13.0 L15.4 9.6" stroke={C.red} strokeWidth="2.2" strokeLinecap="round" />
              <circle cx="12" cy="13.0" r="2.0" fill={C.cream} />
            </>
          );
        case 'storage': // Bản A — Ổ cứng SSD/HDD 3D
          return (
            <>
              <path d="M5.4 5.8 C5.7 4.9 6.5 4.4 7.5 4.4 H16.5 C17.5 4.4 18.3 4.9 18.6 5.8 L21.0 12.4 H3.0 Z" fill={C.slateHi} />
              <rect x="7.8" y="6.2" width="5.2" height="1.2" rx="0.6" fill={C.cream} fillOpacity="0.72" />
              <rect x="2.8" y="12.2" width="18.4" height="7.4" rx="2.6" fill={C.panelLo} />
              <rect x="2.8" y="11.4" width="18.4" height="6.8" rx="2.4" fill={C.panel} />
              <rect x="5.4" y="14.0" width="7.2" height="1.7" rx="0.85" fill={C.slate} />
              <circle cx="15.4" cy="14.85" r="1.2" fill={C.green} />
              <circle cx="18.4" cy="14.85" r="1.2" fill={C.sky} />
            </>
          );
        case 'palette': // Bản A — Quạt 3 thẻ màu Theme Studio ±26°
          return (
            <>
              <g transform="rotate(-26 12 17.2)">
                <rect x="8.4" y="4.0" width="7.2" height="15.4" rx="2.4" fill={C.redLo} />
                <rect x="8.4" y="3.4" width="7.2" height="14.6" rx="2.3" fill={C.red} />
              </g>
              <g transform="rotate(26 12 17.2)">
                <rect x="8.4" y="4.0" width="7.2" height="15.4" rx="2.4" fill={C.skyLo} />
                <rect x="8.4" y="3.4" width="7.2" height="14.6" rx="2.3" fill={C.sky} />
              </g>
              <rect x="8.4" y="4.0" width="7.2" height="16.0" rx="2.4" fill={C.goldLo} />
              <rect x="8.4" y="3.2" width="7.2" height="15.2" rx="2.3" fill={C.gold} />
              <rect x="10.0" y="4.6" width="4.0" height="1.2" rx="0.6" fill={C.goldHi} />
              <circle cx="12" cy="16.2" r="1.45" fill={C.white} />
            </>
          );
        case 'sun':
          return (
            <>
              {SUN_ANGLES.map((a) => (
                <g key={a} transform={`rotate(${a} 12 12)`}>
                  <path d="M12 2.6 V5.1" stroke={C.orange} strokeWidth="2.4" strokeLinecap="round" />
                </g>
              ))}
              <circle cx="12" cy="12" r="4.8" fill={C.goldLo} />
              <circle cx="12" cy="11.6" r="4.5" fill={C.gold} />
              <path d="M9.6 10.4 A2.6 2.6 0 0 1 11.5 8.8" stroke={C.goldHi} strokeWidth="1.3" strokeLinecap="round" fill="none" />
            </>
          );
        case 'moon':
          return (
            <>
              <path d="M10.9 4.02 A8.2 8.2 0 1 0 19.44 13.84 A6.6 6.6 0 0 1 10.9 4.02 Z" fill={C.gold} />
              <path d="M8.6 7.8 A5.2 5.2 0 0 0 8.9 15.2" stroke={C.goldHi} strokeWidth="1.4" strokeLinecap="round" fill="none" />
              <path d="M17.6 3.7 L18.35 5.45 L20.1 6.2 L18.35 6.95 L17.6 8.7 L16.85 6.95 L15.1 6.2 L16.85 5.45 Z" fill={C.star} />
            </>
          );
        case 'alert':
          return (
            <>
              <path d="M10.4 4.85 C11.12 3.6 12.88 3.6 13.6 4.85 L20.6 17.55 C21.32 18.85 20.38 20.4 18.92 20.4 H5.08 C3.62 20.4 2.68 18.85 3.4 17.55 Z" fill={C.goldLo} />
              <path d="M10.4 4.05 C11.12 2.8 12.88 2.8 13.6 4.05 L20.6 16.45 C21.32 17.75 20.38 19.2 18.92 19.2 H5.08 C3.62 19.2 2.68 17.75 3.4 16.45 Z" fill={C.gold} />
              <rect x="10.9" y="8.2" width="2.2" height="5.2" rx="1.1" fill={C.ink} />
              <circle cx="12" cy="16.0" r="1.25" fill={C.ink} />
            </>
          );

        // === MOD LOADERS & SEASONS (9) ===
        case 'loader-vanilla':
          return (
            <>
              <polygon points="3.9,7.3 12,12 12,21.4 3.9,16.7" fill={C.dirt} />
              <polygon points="20.1,7.3 12,12 12,21.4 20.1,16.7" fill={C.dirtLo} />
              <path d="M12 2.6 L20.1 7.3 V10.7 L17.9 12.0 V10.7 L15.5 12.1 V13.4 L12 15.4 L8.5 13.4 V12.1 L6.1 10.7 V12.0 L3.9 10.7 V7.3 Z" fill={C.greenLo} />
              <polygon points="12,2.6 20.1,7.3 12,12 3.9,7.3" fill={C.green} />
              <polygon points="12,4.4 16.0,6.7 12,9.0 8.0,6.7" fill={C.greenHi} fillOpacity="0.45" />
            </>
          );
        case 'loader-fabric':
          return (
            <g transform="rotate(38 12 12)">
              <rect x="6.2" y="5.8" width="11.6" height="12.4" fill={C.parchment} />
              <rect x="5.0" y="3.8" width="14.0" height="3.4" rx="1.7" fill={C.parchmentMid} />
              <circle cx="6.7" cy="5.5" r="1.7" fill={C.parchmentLo} />
              <circle cx="17.3" cy="5.5" r="1.7" fill={C.parchmentLo} />
              <rect x="5.0" y="16.8" width="14.0" height="3.4" rx="1.7" fill={C.parchmentMid} />
              <circle cx="6.7" cy="18.5" r="1.7" fill={C.parchmentLo} />
              <circle cx="17.3" cy="18.5" r="1.7" fill={C.parchmentLo} />
              <rect x="8.6" y="9.9" width="6.8" height="1.6" rx="0.8" fill={C.wood} />
              <rect x="8.6" y="12.5" width="6.8" height="1.6" rx="0.8" fill={C.woodLo} />
            </g>
          );
        case 'loader-forge':
          return (
            <>
              <path d="M5.6 18.8 C5.6 17.5 6.8 16.4 8.2 16.2 L9.0 14.8 H15.2 L16.0 16.2 C17.4 16.4 18.6 17.5 18.6 18.8 V19.6 H14.5 A2.4 2.4 0 0 0 9.7 19.6 H5.6 Z" fill={C.slateLo} />
              <path d="M2.4 7.4 C3.4 6.2 5.4 5.8 7.6 5.8 H20.4 C21.0 5.8 21.4 6.2 21.4 6.8 V8.8 C21.4 9.4 21.0 9.8 20.4 9.8 H16.4 C15.6 10.6 15.2 12.2 15.2 14.8 H9.0 C9.0 12.4 8.2 10.6 6.4 9.6 C4.4 9.2 3.0 8.5 2.4 7.4 Z" fill={C.slate} />
              <rect x="8.2" y="6.6" width="11.6" height="1.5" rx="0.75" fill={C.slateHi} />
            </>
          );
        case 'loader-neoforge':
          return (
            <>
              <polygon points="4.8,3.4 9.6,8.2 4.0,12.4" fill={C.orange} />
              <polygon points="6.0,5.6 8.4,8.0 5.6,10.2" fill={C.orangeLo} />
              <polygon points="19.2,3.4 14.4,8.2 20.0,12.4" fill={C.orange} />
              <polygon points="18.0,5.6 15.6,8.0 18.4,10.2" fill={C.orangeLo} />
              <polygon points="4.0,12.4 9.6,8.2 14.4,8.2 20.0,12.4 12,20.6" fill={C.orange} />
              <polygon points="4.0,12.4 8.9,12.4 12,20.6" fill={C.cream} />
              <polygon points="20.0,12.4 15.1,12.4 12,20.6" fill={C.creamLo} />
              <polygon points="12,17.0 13.7,18.7 12,20.6 10.3,18.7" fill={C.ink} />
              <path d="M8.6 12.1 L10.2 13.1 M15.4 12.1 L13.8 13.1" stroke={C.ink} strokeWidth="1.6" strokeLinecap="round" />
            </>
          );
        case 'loader-quilt':
          return (
            <>
              <rect x="3.6" y="3.6" width="7.6" height="7.6" rx="2.2" fill={C.violet} />
              <rect x="12.8" y="3.6" width="7.6" height="7.6" rx="2.2" fill={C.violetLo} />
              <rect x="3.6" y="12.8" width="7.6" height="7.6" rx="2.2" fill={C.violetLo} />
              <rect x="12.8" y="12.8" width="7.6" height="7.6" rx="2.2" fill={C.violet} />
              <polygon points="12,8.8 15.2,12 12,15.2 8.8,12" fill={C.gold} />
            </>
          );
        case 'season-spring':
          return (
            <>
              {SPRING_ANGLES.map((a) => (
                <g key={a} transform={`rotate(${a} 12 12.4)`}>
                  <path d="M12 12.4 C9.1 10.2 9.4 5.4 12 3.8 C14.6 5.4 14.9 10.2 12 12.4 Z" fill={C.pink} />
                  <path d="M12 10.2 C10.8 8.8 10.9 6.5 12 5.5 C13.1 6.5 13.2 8.8 12 10.2 Z" fill={C.pinkHi} fillOpacity="0.65" />
                </g>
              ))}
              <circle cx="12" cy="12.4" r="2.8" fill={C.gold} />
              <circle cx="11.3" cy="11.7" r="0.85" fill={C.goldHi} />
            </>
          );
        case 'season-summer':
          return (
            <>
              {SUMMER_ANGLES.map((a) => (
                <g key={a} transform={`rotate(${a} 12 14.4)`}>
                  <path d="M12 4.2 V6.8" stroke={C.orange} strokeWidth="2.2" strokeLinecap="round" />
                </g>
              ))}
              <path d="M7.0 14.4 A5.0 5.0 0 0 1 17.0 14.4 Z" fill={C.gold} />
              <path d="M8.8 13.4 A3.2 3.2 0 0 1 11.8 10.8" stroke={C.goldHi} strokeWidth="1.3" strokeLinecap="round" fill="none" />
              <rect x="3.0" y="16.2" width="18.0" height="2.0" rx="1.0" fill={C.sky} />
              <rect x="5.8" y="19.1" width="12.4" height="2.0" rx="1.0" fill={C.skyHi} />
            </>
          );
        case 'season-autumn':
          return (
            <>
              <path d="M12 2.8 L14.4 7.0 L18.2 6.0 L17.0 9.6 L20.4 11.4 L16.2 14.4 L17.2 16.8 L12 16.0 L6.8 16.8 L7.8 14.4 L3.6 11.4 L7.0 9.6 L5.8 6.0 L9.6 7.0 Z" fill={C.orange} stroke={C.orange} strokeWidth="0.6" strokeLinejoin="round" />
              <path d="M12 2.8 L14.4 7.0 L18.2 6.0 L17.0 9.6 L20.4 11.4 L16.2 14.4 L17.2 16.8 L12 16.0 Z" fill={C.orangeLo} />
              <path d="M12 7.2 V21.0 M12 13.0 L8.8 10.6 M12 13.0 L15.2 10.6" stroke={C.goldHi} strokeWidth="1.6" strokeLinecap="round" />
            </>
          );
        case 'season-winter':
          return (
            <>
              {WINTER_ANGLES.map((a) => (
                <g key={a} transform={`rotate(${a} 12 12)`}>
                  <path d="M12 12 V3.3 M9.7 5.6 L12 7.9 L14.3 5.6" stroke={C.sky} strokeWidth="2.0" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                </g>
              ))}
              <polygon points="12,8.6 14.94,10.3 14.94,13.7 12,15.4 9.06,13.7 9.06,10.3" fill={C.ice} />
              <circle cx="12" cy="12" r="1.4" fill={C.white} />
            </>
          );
      }
    };

    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        width={size}
        height={size}
        shapeRendering="geometricPrecision"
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
