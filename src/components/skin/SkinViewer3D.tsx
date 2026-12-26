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
  showElytra?: boolean;
  autoRotate?: boolean;
  showTexturePreview?: boolean;
  className?: string;
}

export const OFFICIAL_DEFAULT_STEVE_URL =
  'https://raw.githubusercontent.com/InventivetalentDev/minecraft-assets/1.21/assets/minecraft/textures/entity/player/wide/steve.png';
export const OFFICIAL_DEFAULT_ALEX_URL =
  'https://raw.githubusercontent.com/InventivetalentDev/minecraft-assets/1.21/assets/minecraft/textures/entity/player/slim/alex.png';

function createAnimation(mode: SkinViewer3DProps['animation']) {
  switch (mode) {
    case 'walk':
      return new WalkingAnimation();
    case 'run':
      return new RunningAnimation();
    case 'fly':
      return new FlyingAnimation();
    case 'idle':
    default: {
      const idle = new IdleAnimation();
      idle.speed = 0.6;
      return idle;
    }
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
  showElytra = false,
  autoRotate = true,
  showTexturePreview = false,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewerRef = useRef<SkinViewer | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [viewerReady, setViewerReady] = useState(0);
  const [texDims, setTexDims] = useState<{ w: number; h: number } | null>(null);

  const defaultSkin =
    variant === 'Slim' ? OFFICIAL_DEFAULT_ALEX_URL : OFFICIAL_DEFAULT_STEVE_URL;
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
        fov: 36,
        zoom: 0.78,
        enableControls: true,
        animation: createAnimation(animation),
      });

      // Keep pixel textures crisp while rendering high-DPI edges cleanly
      viewer.fxaaPass.enabled = false;
      viewer.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

      // Studio directional lighting for depth and natural contrast
      viewer.globalLight.intensity = 1.35;
      viewer.cameraLight.intensity = 1.95;
      viewer.cameraLight.position.set(1.8, 3.2, 5.0);

      // Start facing front 3/4 towards the camera with balanced full-body framing
      viewer.resetCameraPose();
      viewer.playerWrapper.position.y = -0.5;
      viewer.playerWrapper.rotation.y = -0.42;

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
    // Recreate only on mount/unmount; prop updates handled below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.disposed) return;
    viewer.setSize(width, height);
    viewer.fxaaPass.enabled = false;
    viewer.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
        viewer.loadCape(normalizedCapeUrl, {
          backEquipment: showElytra ? 'elytra' : 'cape',
        }),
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
  }, [normalizedCapeUrl, showElytra, viewerReady]);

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
        <span
          className="font-mono-tech text-[11px]"
          style={{ color: 'var(--ui-text-muted)' }}
        >
          WebGL unavailable ({variant})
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
