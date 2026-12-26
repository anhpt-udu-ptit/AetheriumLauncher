import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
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

function enablePlayerShadows(viewer: SkinViewer) {
  viewer.playerObject.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
}

function createStudioFloorTexture(isLight: boolean): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.clearRect(0, 0, size, size);

    // Soft overhead spotlight pool
    const grad = ctx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.48);
    if (isLight) {
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      grad.addColorStop(0.45, 'rgba(219, 229, 243, 0.52)');
      grad.addColorStop(0.78, 'rgba(186, 200, 220, 0.16)');
      grad.addColorStop(1, 'rgba(186, 200, 220, 0)');
    } else {
      grad.addColorStop(0, 'rgba(186, 220, 255, 0.24)');
      grad.addColorStop(0.38, 'rgba(100, 149, 204, 0.12)');
      grad.addColorStop(0.74, 'rgba(30, 41, 59, 0.05)');
      grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle studio pedestal ring
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.36, 0, Math.PI * 2);
    ctx.strokeStyle = isLight
      ? 'rgba(100, 116, 139, 0.22)'
      : 'rgba(148, 163, 184, 0.20)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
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
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const shadowMatRef = useRef<THREE.ShadowMaterial | null>(null);
  const floorMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const floorTexRef = useRef<THREE.CanvasTexture | null>(null);
  const activeKit = useLauncherStore((s) => s.activeKit);
  const isLight = activeKit === 'aether-pearl';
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
    const customObjects: Array<{ dispose?: () => void }> = [];
    try {
      viewer = new SkinViewer({
        canvas,
        width,
        height,
        model: variant === 'Slim' ? 'slim' : 'default',
        fov: 36,
        zoom: 0.76,
        enableControls: true,
        animation: createAnimation(animation),
      });

      // Keep pixel textures crisp while rendering high-DPI edges cleanly
      viewer.fxaaPass.enabled = false;
      viewer.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      viewer.renderer.shadowMap.enabled = true;
      viewer.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      // Real 3D studio lighting (ColorManagement.enabled = false in skinview3d)
      viewer.globalLight.intensity = 1.05;
      viewer.cameraLight.intensity = 0;

      const hemiLight = new THREE.HemisphereLight(
        0xf8fbff,
        isLight ? 0x64748b : 0x263142,
        0.72,
      );
      viewer.scene.add(hemiLight);
      hemiLightRef.current = hemiLight;

      const keyLight = new THREE.DirectionalLight(0xfffdf8, 2.35);
      keyLight.position.set(10, 34, 22);
      keyLight.target.position.set(0, -2, 0);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -22;
      keyLight.shadow.camera.right = 22;
      keyLight.shadow.camera.top = 24;
      keyLight.shadow.camera.bottom = -24;
      keyLight.shadow.camera.near = 4;
      keyLight.shadow.camera.far = 95;
      keyLight.shadow.bias = -0.0006;
      keyLight.shadow.normalBias = 0.08;
      keyLight.shadow.radius = 4;
      viewer.scene.add(keyLight);
      viewer.scene.add(keyLight.target);

      const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.92);
      rimLight.position.set(-18, 16, -20);
      viewer.scene.add(rimLight);

      // Floor spotlight pool & real cast shadow plane directly under player's feet
      const floorGeo = new THREE.CircleGeometry(19, 48);
      const floorTex = createStudioFloorTexture(isLight);
      const floorMat = new THREE.MeshBasicMaterial({
        map: floorTex,
        transparent: true,
        depthWrite: false,
      });
      const floorMesh = new THREE.Mesh(floorGeo, floorMat);
      floorMesh.rotation.x = -Math.PI / 2;
      floorMesh.position.y = -15.32;
      viewer.scene.add(floorMesh);

      const shadowGeo = new THREE.CircleGeometry(22, 48);
      const shadowMat = new THREE.ShadowMaterial({
        opacity: isLight ? 0.24 : 0.44,
        transparent: true,
        depthWrite: false,
      });
      const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.y = -15.28;
      shadowPlane.receiveShadow = true;
      viewer.scene.add(shadowPlane);

      floorTexRef.current = floorTex;
      floorMatRef.current = floorMat;
      shadowMatRef.current = shadowMat;
      customObjects.push(floorGeo, floorTex, floorMat, shadowGeo, shadowMat);

      // Start facing front 3/4 towards the camera with balanced full-body framing
      viewer.resetCameraPose();
      viewer.playerWrapper.position.y = 1.0;
      viewer.playerWrapper.rotation.y = -0.42;

      viewer.autoRotate = autoRotate;
      viewer.autoRotateSpeed = 0.45;
      viewer.controls.enablePan = false;
      viewer.playerObject.skin.setOuterLayerVisible(showOuterLayer);
      enablePlayerShadows(viewer);

      viewerRef.current = viewer;
      setViewerReady((n) => n + 1);
      setWebglUnavailable(false);
    } catch {
      setWebglUnavailable(true);
    }

    return () => {
      hemiLightRef.current = null;
      shadowMatRef.current = null;
      floorMatRef.current = null;
      floorTexRef.current = null;
      for (const obj of customObjects) {
        try {
          obj.dispose?.();
        } catch {
          // ignore disposal error
        }
      }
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
    if (hemiLightRef.current) {
      hemiLightRef.current.groundColor.setHex(isLight ? 0x64748b : 0x263142);
    }
    if (shadowMatRef.current) {
      shadowMatRef.current.opacity = isLight ? 0.24 : 0.44;
      shadowMatRef.current.needsUpdate = true;
    }
    if (floorMatRef.current) {
      const oldTex = floorTexRef.current;
      const nextTex = createStudioFloorTexture(isLight);
      floorTexRef.current = nextTex;
      floorMatRef.current.map = nextTex;
      floorMatRef.current.needsUpdate = true;
      oldTex?.dispose();
    }
  }, [isLight]);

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
            enablePlayerShadows(viewer);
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
                  enablePlayerShadows(viewer);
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
      )
        .then(() => {
          if (!cancelled && !viewer.disposed) {
            enablePlayerShadows(viewer);
          }
        })
        .catch(() => {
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
