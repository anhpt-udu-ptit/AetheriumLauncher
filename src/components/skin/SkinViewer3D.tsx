import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlyingAnimation,
  IdleAnimation,
  RunningAnimation,
  SkinViewer,
  WalkingAnimation,
} from 'skinview3d';
import type { SkinVariant } from '../../types';
import { useLauncherStore } from '../../store/useLauncherStore';

export interface SkinViewer3DProps {
  skinUrl?: string;
  capeUrl?: string;
  variant?: SkinVariant;
  width?: number;
  height?: number;
  animation?: 'idle' | 'walk' | 'run' | 'fly';
  showOuterLayer?: boolean;
  autoRotate?: boolean;
  showTexturePreview?: boolean;
  className?: string;
}

type BoxFaceRects = {
  top: [number, number, number, number];
  bottom: [number, number, number, number];
  right: [number, number, number, number];
  front: [number, number, number, number];
  left: [number, number, number, number];
  back: [number, number, number, number];
};

function getBoxFaces(
  u: number,
  v: number,
  w: number,
  h: number,
  d: number,
): BoxFaceRects {
  return {
    top: [u + d, v, w, d],
    bottom: [u + w + d, v, w, d],
    right: [u, v + d, d, h],
    front: [u + d, v + d, w, h],
    left: [u + w + d, v + d, d, h],
    back: [u + w + d * 2, v + d, w, h],
  };
}

/**
 * Generates an authentic pixel-by-pixel 64x64 Minecraft 1.8+ UV skin texture
 * covering all 6 faces of every limb and subtle 3D outer-layer details.
 */
export function createDefaultSteveSkinDataUrl(variant: SkinVariant = 'Classic'): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 64, 64);

  const px = (x: number, y: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 1, 1);
  };

  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };

  const paintNoiseBox = (
    u: number,
    v: number,
    w: number,
    h: number,
    d: number,
    palette: string[],
    seedOffset = 0,
  ) => {
    const faces = getBoxFaces(u, v, w, h, d);
    const list = [
      faces.top,
      faces.bottom,
      faces.right,
      faces.front,
      faces.left,
      faces.back,
    ];
    for (const [fx, fy, fw, fh] of list) {
      for (let yy = 0; yy < fh; yy++) {
        for (let xx = 0; xx < fw; xx++) {
          const hash =
            ((fx + xx) * 73 + (fy + yy) * 139 + seedOffset * 31) & 0xff;
          const color = palette[hash % palette.length];
          px(fx + xx, fy + yy, color);
        }
      }
    }
  };

  const skinPalette = ['#E0AC84', '#DBA47B', '#D59C72', '#E5B48E'];
  const skinShadow = '#BE825A';
  const hairPalette = ['#3B2416', '#462C1C', '#311D11', '#4E3220'];
  const shirtPalette = ['#15A4B6', '#1399AA', '#19B2C5', '#118E9E'];
  const shirtDark = '#0D717E';
  const shirtLight = '#2CC4D6';
  const pantsPalette = ['#2E3992', '#283384', '#3441A2', '#232C75'];
  const bootPalette = ['#545764', '#4B4E5A', '#5E6170'];
  const bootSole = '#353740';

  // 1. HEAD (u=0, v=0, 8x8x8)
  paintNoiseBox(0, 0, 8, 8, 8, skinPalette, 1);
  // Hair Top (8,0,8,8) & Back (24,8,8,8)
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      // Top of head (8..15, 0..7)
      px(8 + x, y, hairPalette[(x * 3 + y * 5) % hairPalette.length]);
      // Back of head (24..31, 8..15)
      px(24 + x, 8 + y, hairPalette[(x * 7 + y * 2) % hairPalette.length]);
    }
  }
  // Right side hair tapering (0..7, 8..15) & Left side hair tapering (16..23, 8..15)
  for (let x = 0; x < 8; x++) {
    const hairDepth = x < 5 ? 4 : x < 7 ? 3 : 2;
    for (let y = 0; y < hairDepth; y++) {
      px(x, 8 + y, hairPalette[(x + y) % hairPalette.length]);
      px(23 - x, 8 + y, hairPalette[(x + y + 1) % hairPalette.length]);
    }
  }
  // Sideburns
  px(6, 11, '#3B2416');
  px(7, 11, '#3B2416');
  px(16, 11, '#3B2416');
  px(17, 11, '#3B2416');

  // Front face (8..15, 8..15): bangs, eyebrows, eyes, nose, beard/mouth
  rect(8, 8, 8, 2, '#3B2416');
  px(8, 10, '#462C1C');
  px(15, 10, '#462C1C');
  // Subtle forehead shading
  px(9, 10, '#DAA279');
  px(14, 10, '#DAA279');
  // Eyebrows
  rect(9, 11, 2, 1, '#4A2F1D');
  rect(13, 11, 2, 1, '#4A2F1D');
  // Eyes: white sclera + blue iris
  px(9, 12, '#FFFFFF');
  px(10, 12, '#3C5EC4');
  px(13, 12, '#3C5EC4');
  px(14, 12, '#FFFFFF');
  // Nose
  px(11, 13, '#BA7D59');
  px(12, 13, '#AE714E');
  // Mouth / goatee
  px(10, 14, '#5B3421');
  px(11, 14, '#9E5C42');
  px(12, 14, '#9E5C42');
  px(13, 14, '#5B3421');
  rect(10, 15, 4, 1, '#4B2B1B');

  // Outer Hat Layer (u=32, v=0, 8x8x8) — subtle stray hair locks for 3D depth
  px(40, 9, '#4E3220');
  px(41, 10, '#3B2416');
  px(46, 9, '#4E3220');
  px(47, 10, '#3B2416');
  rect(40, 0, 8, 1, 'rgba(78, 50, 32, 0.65)');

  // 2. TORSO (u=16, v=16, 8x12x4)
  paintNoiseBox(16, 16, 8, 12, 4, shirtPalette, 3);
  // V-neck collar on front (20..27, 20..31)
  rect(22, 20, 4, 1, '#D9A178');
  rect(23, 21, 2, 1, '#C98F67');
  px(21, 20, shirtDark);
  px(26, 20, shirtDark);
  px(22, 21, shirtDark);
  px(25, 21, shirtDark);
  // Shirt fold highlights & bottom tuck shadow
  px(21, 23, shirtLight);
  px(22, 24, shirtLight);
  px(25, 25, shirtDark);
  px(26, 26, shirtDark);
  rect(20, 30, 8, 1, shirtDark);
  rect(20, 31, 8, 1, '#2B3588'); // belt top
  // Back shirt creases
  px(34, 22, shirtDark);
  px(35, 23, shirtDark);
  px(37, 25, shirtLight);
  rect(32, 31, 8, 1, '#2B3588');

  // Outer Jacket Layer (u=16, v=32, 8x12x4) — collar edge + untucked shirt corner
  px(21, 36, 'rgba(44, 196, 214, 0.85)');
  px(26, 36, 'rgba(44, 196, 214, 0.85)');
  rect(25, 46, 3, 2, '#1399AA');
  rect(20, 46, 2, 1, '#118E9E');

  // 3. ARMS (Right Arm u=40, v=16; Left Arm u=32, v=48)
  const armW = variant === 'Slim' ? 3 : 4;

  const paintArm = (u: number, v: number, seed: number) => {
    paintNoiseBox(u, v, armW, 12, 4, skinPalette, seed);
    const f = getBoxFaces(u, v, armW, 12, 4);
    // Top shoulder & upper 4px sleeve
    const sleeveParts = [f.top, f.right, f.front, f.left, f.back];
    for (const [fx, fy, fw, fh] of sleeveParts) {
      const sleeveH = fy === v ? fh : Math.min(4, fh);
      for (let yy = 0; yy < sleeveH; yy++) {
        for (let xx = 0; xx < fw; xx++) {
          const isEdge = fy !== v && yy === sleeveH - 1;
          const color = isEdge
            ? shirtDark
            : shirtPalette[(fx + xx + yy) % shirtPalette.length];
          px(fx + xx, fy + yy, color);
        }
      }
      // Wrist & knuckles pixel shading near bottom of arm
      if (fy !== v && fh >= 12) {
        for (let xx = 0; xx < fw; xx++) {
          px(fx + xx, fy + 10, skinShadow);
        }
      }
    }
  };

  paintArm(40, 16, 4);
  paintArm(32, 48, 5);

  // Outer Sleeves (subtle 1px cuff band on Right & Left Sleeves)
  const paintSleeveCuff = (u: number, v: number) => {
    const f = getBoxFaces(u, v, armW, 12, 4);
    for (const [fx, fy, fw] of [f.right, f.front, f.left, f.back]) {
      rect(fx, fy + 3, fw, 1, 'rgba(13, 113, 126, 0.85)');
    }
  };
  paintSleeveCuff(40, 32);
  paintSleeveCuff(48, 48);

  // 4. LEGS (Right Leg u=0, v=16; Left Leg u=16, v=48, 4x12x4)
  const paintLeg = (u: number, v: number, seed: number) => {
    paintNoiseBox(u, v, 4, 12, 4, pantsPalette, seed);
    const f = getBoxFaces(u, v, 4, 12, 4);
    for (const [fx, fy, fw, fh] of [f.right, f.front, f.left, f.back]) {
      // Denim seam highlight & knee
      if (fh >= 12) {
        px(fx + 1, fy + 4, '#3D4CB5');
        px(fx + 2, fy + 7, '#222A6E');
        // Boot upper (rows 9..10)
        for (let yy = 9; yy <= 10; yy++) {
          for (let xx = 0; xx < fw; xx++) {
            px(fx + xx, fy + yy, bootPalette[(xx + yy) % bootPalette.length]);
          }
        }
        // Boot sole (row 11)
        rect(fx, fy + 11, fw, 1, bootSole);
      }
    }
    // Bottom of foot
    rect(f.bottom[0], f.bottom[1], f.bottom[2], f.bottom[3], bootSole);
  };

  paintLeg(0, 16, 6);
  paintLeg(16, 48, 7);

  // Outer Pants cuff accent
  const paintPantCuff = (u: number, v: number) => {
    const f = getBoxFaces(u, v, 4, 12, 4);
    for (const [fx, fy, fw] of [f.right, f.front, f.left, f.back]) {
      rect(fx, fy + 9, fw, 1, 'rgba(94, 97, 112, 0.75)');
    }
  };
  paintPantCuff(0, 32);
  paintPantCuff(0, 48);

  return canvas.toDataURL('image/png');
}

function createAnimation(mode: SkinViewer3DProps['animation']) {
  switch (mode) {
    case 'walk':
      return new WalkingAnimation();
    case 'run':
      return new RunningAnimation();
    case 'fly':
      return new FlyingAnimation();
    case 'idle':
    default:
      return new IdleAnimation();
  }
}

function hasWebGLSupport(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    return Boolean(
      probe.getContext('webgl2') ||
        probe.getContext('webgl') ||
        probe.getContext('experimental-webgl'),
    );
  } catch {
    return false;
  }
}

function normalizeTextureUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('http://')) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      if (host === 'textures.minecraft.net' || host.endsWith('.minecraft.net')) {
        parsed.protocol = 'https:';
        return parsed.toString();
      }
    } catch {
      // keep raw value if URL parsing fails
    }
  }
  return trimmed;
}

export const SkinViewer3D: React.FC<SkinViewer3DProps> = ({
  skinUrl,
  capeUrl,
  variant = 'Classic',
  width = 240,
  height = 320,
  animation = 'idle',
  showOuterLayer = true,
  autoRotate = true,
  showTexturePreview = true,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewerRef = useRef<SkinViewer | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [viewerReady, setViewerReady] = useState(0);
  const [texDims, setTexDims] = useState<{ w: number; h: number } | null>(null);

  const defaultSkin = useMemo(
    () => createDefaultSteveSkinDataUrl(variant),
    [variant],
  );
  const normalizedSkinUrl = useMemo(() => normalizeTextureUrl(skinUrl), [skinUrl]);
  const normalizedCapeUrl = useMemo(() => normalizeTextureUrl(capeUrl), [capeUrl]);
  const effectiveSkinUrl = normalizedSkinUrl || defaultSkin;

  useEffect(() => {
    setTexDims(null);
  }, [effectiveSkinUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!hasWebGLSupport()) {
      setWebglUnavailable(true);
      return;
    }

    let viewer: SkinViewer | null = null;
    try {
      viewer = new SkinViewer({
        canvas,
        width,
        height,
        model: variant === 'Slim' ? 'slim' : 'default',
        fov: 42,
        zoom: 0.88,
        enableControls: true,
        animation: createAnimation(animation),
      });

      // Disable FXAA blur so Minecraft textures stay razor-sharp pixel-by-pixel
      viewer.fxaaPass.enabled = false;
      viewer.globalLight.intensity = 2.2;
      viewer.cameraLight.intensity = 1.0;

      // Start facing front 3/4 towards the camera
      viewer.resetCameraPose();
      viewer.playerWrapper.rotation.y = -0.38;

      viewer.autoRotate = autoRotate;
      viewer.autoRotateSpeed = 0.45;
      viewer.controls.enablePan = false;
      viewer.playerObject.skin.setOuterLayerVisible(showOuterLayer);

      viewerRef.current = viewer;
      setViewerReady((n) => n + 1);
      setWebglUnavailable(false);
    } catch {
      setWebglUnavailable(true);
    }

    return () => {
      if (viewer) {
        try {
          viewer.dispose();
        } catch {
          // ignore disposal errors on unmount
        }
      }
      viewerRef.current = null;
    };
    // Recreate only if WebGL initialization state needs reset; updates handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.disposed) return;
    viewer.setSize(width, height);
    viewer.fxaaPass.enabled = false;
  }, [width, height]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.disposed) return;

    let cancelled = false;
    const modelType = variant === 'Slim' ? 'slim' : 'default';
    if (effectiveSkinUrl) {
      Promise.resolve(
        viewer.loadSkin(effectiveSkinUrl, { model: modelType }),
      )
        .then(() => {
          if (!cancelled && !viewer.disposed) {
            viewer.playerObject.skin.setOuterLayerVisible(showOuterLayer);
          }
        })
        .catch(() => {
          if (!cancelled && !viewer.disposed && defaultSkin && effectiveSkinUrl !== defaultSkin) {
            Promise.resolve(
              viewer.loadSkin(defaultSkin, { model: modelType }),
            )
              .then(() => {
                if (!cancelled && !viewer.disposed) {
                  viewer.playerObject.skin.setOuterLayerVisible(showOuterLayer);
                }
              })
              .catch(() => {});
          }
        });
    } else {
      viewer.resetSkin();
    }

    return () => {
      cancelled = true;
    };
  }, [effectiveSkinUrl, variant, defaultSkin, showOuterLayer, viewerReady]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.disposed) return;

    let cancelled = false;
    if (normalizedCapeUrl) {
      Promise.resolve(
        viewer.loadCape(normalizedCapeUrl, { backEquipment: 'cape' }),
      ).catch(() => {
        if (!cancelled && !viewer.disposed) {
          viewer.resetCape();
        }
      });
    } else {
      viewer.resetCape();
    }

    return () => {
      cancelled = true;
    };
  }, [normalizedCapeUrl, viewerReady]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.disposed) return;
    viewer.animation = createAnimation(animation);
  }, [animation]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.disposed) return;
    viewer.playerObject.skin.setOuterLayerVisible(showOuterLayer);
  }, [showOuterLayer]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.disposed) return;
    viewer.autoRotate = autoRotate;
  }, [autoRotate]);

  const isHibernating = useLauncherStore((s) => s.isHibernating);
  useEffect(() => {
    const syncPause = () => {
      const viewer = viewerRef.current;
      if (!viewer || viewer.disposed) return;
      const hidden = typeof document !== 'undefined' && document.hidden;
      viewer.renderPaused = isHibernating || hidden;
    };
    syncPause();
    document.addEventListener('visibilitychange', syncPause);
    return () => document.removeEventListener('visibilitychange', syncPause);
  }, [isHibernating]);

  if (webglUnavailable) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center select-none ${className}`}
        style={{
          width,
          height,
          background: 'var(--ui-bg-elevated)',
          border: 'var(--ui-border-width) solid var(--ui-border-color)',
          borderRadius: 'var(--ui-radius-card)',
        }}
      >
        <svg
          width="112"
          height="168"
          viewBox="0 0 112 168"
          fill="none"
          aria-label="2D Isometric Character Fallback"
        >
          {/* Head */}
          <rect
            x="32"
            y="8"
            width="48"
            height="48"
            rx="2"
            fill="#D9A785"
            stroke="var(--ui-border-strong)"
            strokeWidth="2"
          />
          <rect x="32" y="8" width="48" height="14" fill="#3B281E" />
          <rect x="42" y="30" width="8" height="6" fill="#FFFFFF" />
          <rect x="62" y="30" width="8" height="6" fill="#FFFFFF" />
          <rect x="45" y="30" width="5" height="6" fill="#2A4BA8" />
          <rect x="62" y="30" width="5" height="6" fill="#2A4BA8" />
          {/* Body */}
          <rect
            x="32"
            y="58"
            width="48"
            height="56"
            fill="#18A0B8"
            stroke="var(--ui-border-strong)"
            strokeWidth="2"
          />
          {/* Arms */}
          <rect
            x={variant === 'Slim' ? 16 : 12}
            y="58"
            width={variant === 'Slim' ? 14 : 18}
            height="54"
            fill="#18A0B8"
            stroke="var(--ui-border-strong)"
            strokeWidth="2"
          />
          <rect
            x="82"
            y="58"
            width={variant === 'Slim' ? 14 : 18}
            height="54"
            fill="#18A0B8"
            stroke="var(--ui-border-strong)"
            strokeWidth="2"
          />
          {/* Legs */}
          <rect
            x="32"
            y="116"
            width="23"
            height="44"
            fill="#2F368A"
            stroke="var(--ui-border-strong)"
            strokeWidth="2"
          />
          <rect
            x="57"
            y="116"
            width="23"
            height="44"
            fill="#2F368A"
            stroke="var(--ui-border-strong)"
            strokeWidth="2"
          />
        </svg>
        <span
          className="mt-2 font-mono-tech text-[11px]"
          style={{ color: 'var(--ui-text-muted)' }}
        >
          2D Preview ({variant})
        </span>
      </div>
    );
  }

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden ${className}`}
      style={{ width, height }}
    >
      <canvas
        ref={canvasRef}
        className="cursor-grab active:cursor-grabbing block"
        style={{ width, height, imageRendering: 'pixelated' }}
      />
      {showTexturePreview && effectiveSkinUrl && (
        <div
          className="pointer-events-none absolute bottom-1.5 right-1.5 flex flex-col items-center gap-0.5 p-1"
          style={{
            background: 'var(--ui-bg-surface)',
            border: '1px solid var(--ui-border-color)',
            borderRadius: 'var(--ui-radius-control)',
          }}
          title="2D Skin Texture"
        >
          <img
            src={effectiveSkinUrl}
            alt="Skin UV"
            onLoad={(e) =>
              setTexDims({
                w: e.currentTarget.naturalWidth,
                h: e.currentTarget.naturalHeight,
              })
            }
            className="h-12 w-12 object-contain"
            style={{ imageRendering: 'pixelated' }}
          />
          <span
            className="font-mono-tech text-[9px] leading-none"
            style={{ color: 'var(--ui-text-muted)' }}
          >
            {texDims ? `${texDims.w}×${texDims.h} PX` : '64×64 PX'}
          </span>
        </div>
      )}
    </div>
  );
};
