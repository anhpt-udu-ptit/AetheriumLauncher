import React, { useEffect, useMemo, useRef } from 'react';
import { useLauncherStore } from '../../store/useLauncherStore';
import type { SeasonalEffectIntensity, SeasonalEffectMode } from '../../types';

export type ResolvedSeason = 'spring' | 'summer' | 'autumn' | 'winter' | 'off';

export function resolveActiveSeason(
  mode?: SeasonalEffectMode | null,
  date: Date = new Date(),
): ResolvedSeason {
  if (mode === 'off') return 'off';
  if (
    mode === 'spring' ||
    mode === 'summer' ||
    mode === 'autumn' ||
    mode === 'winter'
  ) {
    return mode;
  }
  const month = date.getMonth() + 1; // 1..12
  if (month >= 2 && month <= 4) return 'spring';
  if (month >= 5 && month <= 7) return 'summer';
  if (month >= 8 && month <= 10) return 'autumn';
  return 'winter';
}

const PARTICLE_COUNTS: Record<SeasonalEffectIntensity, number> = {
  subtle: 22,
  balanced: 40,
  vivid: 64,
};

const SPRING_DARK = ['#FFB7D5', '#FFC8DD', '#F9A8D4', '#FDE2ED'];
const SPRING_LIGHT = ['#F472B6', '#FB7185', '#FDA4AF', '#FBCFE8'];

const SUMMER_DARK = ['#FDE68A', '#6EE7B7', '#7DD3FC', '#FCD34D'];
const SUMMER_LIGHT = ['#F59E0B', '#D97706', '#0EA5E9', '#10B981'];

const AUTUMN_PALETTE = ['#F59E0B', '#EA580C', '#D97706', '#EAB308', '#DC2626'];

const WINTER_DARK = ['#FFFFFF', '#E0F2FE', '#BAE6FD'];
const WINTER_LIGHT = ['#60A5FA', '#93C5FD', '#94A3B8'];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  flip: number;
  vFlip: number;
  swayAmp: number;
  swaySpeed: number;
  phase: number;
  alpha: number;
  layer: 0 | 1 | 2;
  colorIdx: number;
}

function makeGlowStamp(color: string, size = 32): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const r = size / 2;
    const g = ctx.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, color);
    g.addColorStop(0.28, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(r, r, r, 0, Math.PI * 2);
    ctx.fill();
    // Tiny bright core dot
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(r, r, size * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
  return c;
}

function initParticle(
  p: Particle,
  season: Exclude<ResolvedSeason, 'off'>,
  w: number,
  h: number,
  scatterY: boolean,
  paletteLen: number,
) {
  const layerRoll = Math.random();
  p.layer = layerRoll < 0.35 ? 0 : layerRoll < 0.78 ? 1 : 2;
  p.colorIdx = Math.floor(Math.random() * paletteLen);
  p.phase = Math.random() * Math.PI * 2;
  p.rot = Math.random() * Math.PI * 2;
  p.flip = Math.random() * Math.PI * 2;
  p.x = Math.random() * w;
  p.y = scatterY ? Math.random() * h : -24 - Math.random() * 40;

  if (season === 'spring') {
    const depth = 0.65 + p.layer * 0.25;
    p.size = (5.2 + Math.random() * 4.4) * depth;
    p.vy = (28 + Math.random() * 24) * depth;
    p.vx = (16 + Math.random() * 18) * depth;
    p.vRot = (Math.random() - 0.5) * 1.6;
    p.vFlip = 1.4 + Math.random() * 1.8;
    p.swayAmp = 18 + Math.random() * 24;
    p.swaySpeed = 0.9 + Math.random() * 0.7;
    p.alpha = 0.55 + p.layer * 0.16;
  } else if (season === 'summer') {
    const depth = 0.7 + p.layer * 0.25;
    p.y = scatterY ? Math.random() * h : h + 16 + Math.random() * 40;
    p.size = (10 + Math.random() * 11) * depth;
    p.vy = -(8 + Math.random() * 14) * depth;
    p.vx = (Math.random() - 0.5) * 14;
    p.vRot = 0;
    p.vFlip = 0;
    p.swayAmp = 16 + Math.random() * 22;
    p.swaySpeed = 0.65 + Math.random() * 0.65;
    p.alpha = 0.45 + Math.random() * 0.45;
  } else if (season === 'autumn') {
    const depth = 0.7 + p.layer * 0.22;
    p.size = (7 + Math.random() * 5.2) * depth;
    p.vy = (32 + Math.random() * 28) * depth;
    p.vx = (12 + Math.random() * 16) * depth;
    p.vRot = (Math.random() - 0.5) * 1.9;
    p.vFlip = 1.1 + Math.random() * 1.6;
    p.swayAmp = 24 + Math.random() * 30;
    p.swaySpeed = 0.8 + Math.random() * 0.6;
    p.alpha = 0.6 + p.layer * 0.14;
  } else {
    // winter
    const depth = p.layer === 0 ? 0.55 : p.layer === 1 ? 0.9 : 1.25;
    p.size = (p.layer === 0 ? 2.2 : p.layer === 1 ? 6.5 : 5.4) + Math.random() * 2.2;
    p.vy = (22 + Math.random() * 24) * depth;
    p.vx = (Math.random() - 0.35) * 16 * depth;
    p.vRot = (Math.random() - 0.5) * 0.85;
    p.vFlip = 0;
    p.swayAmp = 12 + Math.random() * 18;
    p.swaySpeed = 0.6 + Math.random() * 0.7;
    p.alpha = p.layer === 0 ? 0.32 : p.layer === 1 ? 0.52 : 0.78;
  }
}

function drawSakuraPetal(ctx: CanvasRenderingContext2D, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.95);
  ctx.bezierCurveTo(r * 0.78, -r * 0.62, r * 0.86, r * 0.45, 0, r);
  ctx.bezierCurveTo(-r * 0.86, r * 0.45, -r * 0.78, -r * 0.62, -r * 0.18, -r * 0.95);
  // Characteristic cherry blossom notch
  ctx.lineTo(0, -r * 0.62);
  ctx.lineTo(r * 0.18, -r * 0.95);
  ctx.closePath();
  ctx.fill();
}

function drawAutumnLeaf(ctx: CanvasRenderingContext2D, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.05);
  // Right upper lobe
  ctx.quadraticCurveTo(r * 0.42, -r * 0.58, r * 0.88, -r * 0.42);
  ctx.quadraticCurveTo(r * 0.55, -r * 0.08, r * 0.66, r * 0.25);
  // Lower right curve to base
  ctx.quadraticCurveTo(r * 0.28, r * 0.22, r * 0.08, r * 0.68);
  ctx.lineTo(0, r * 0.98);
  ctx.lineTo(-r * 0.08, r * 0.68);
  // Lower left curve
  ctx.quadraticCurveTo(-r * 0.28, r * 0.22, -r * 0.66, r * 0.25);
  ctx.quadraticCurveTo(-r * 0.55, -r * 0.08, -r * 0.88, -r * 0.42);
  // Left upper lobe
  ctx.quadraticCurveTo(-r * 0.42, -r * 0.58, 0, -r * 1.05);
  ctx.closePath();
  ctx.fill();
}

function drawSnowCrystal(ctx: CanvasRenderingContext2D, r: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, r * 0.16);
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    const dx = Math.cos(a) * r;
    const dy = Math.sin(a) * r;
    ctx.beginPath();
    ctx.moveTo(-dx, -dy);
    ctx.lineTo(dx, dy);
    ctx.stroke();
  }
}

export const SeasonalAmbientCanvas: React.FC = React.memo(() => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const seasonalEffect = useLauncherStore((s) => s.settings.seasonal_effect);
  const seasonalIntensity = useLauncherStore((s) => s.settings.seasonal_intensity);
  const activeKit = useLauncherStore((s) => s.activeKit);
  const isHibernating = useLauncherStore((s) => s.isHibernating);

  const isLight = activeKit === 'aether-pearl';
  const resolvedSeason = useMemo(
    () => resolveActiveSeason(seasonalEffect ?? 'auto'),
    [seasonalEffect],
  );
  const intensity: SeasonalEffectIntensity =
    seasonalIntensity === 'subtle' || seasonalIntensity === 'vivid'
      ? seasonalIntensity
      : 'balanced';

  // Sync data-season attribute so CSS atmospheric sky aura matches seamlessly
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.setAttribute('data-season', resolvedSeason);
    return () => {
      document.documentElement.removeAttribute('data-season');
    };
  }, [resolvedSeason]);

  useEffect(() => {
    if (resolvedSeason === 'off' || isHibernating) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    const palette =
      resolvedSeason === 'spring'
        ? isLight
          ? SPRING_LIGHT
          : SPRING_DARK
        : resolvedSeason === 'summer'
          ? isLight
            ? SUMMER_LIGHT
            : SUMMER_DARK
          : resolvedSeason === 'autumn'
            ? AUTUMN_PALETTE
            : isLight
              ? WINTER_LIGHT
              : WINTER_DARK;

    // Pre-render radial glow stamps once per (season, theme) so frames use fast drawImage()
    const stamps: HTMLCanvasElement[] =
      resolvedSeason === 'summer' || resolvedSeason === 'winter'
        ? palette.map((c) => makeGlowStamp(c, 32))
        : [];

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const count = PARTICLE_COUNTS[intensity];
    const pool: Particle[] = Array.from({ length: count }, () => {
      const p: Particle = {
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 6,
        rot: 0,
        vRot: 0,
        flip: 0,
        vFlip: 0,
        swayAmp: 16,
        swaySpeed: 1,
        phase: 0,
        alpha: 0.7,
        layer: 1,
        colorIdx: 0,
      };
      initParticle(p, resolvedSeason, width, height, true, palette.length);
      return p;
    });

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let running = !document.hidden;

    const tick = (now: number) => {
      if (!running) {
        rafId = 0;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < count; i++) {
        const p = pool[i];
        p.x += (p.vx + Math.sin(elapsed * p.swaySpeed + p.phase) * p.swayAmp) * dt;
        p.y += p.vy * dt;
        p.rot += p.vRot * dt;
        p.flip += p.vFlip * dt;

        // Recycle smoothly off-screen
        if (resolvedSeason === 'summer') {
          if (p.y < -40 || p.x < -40 || p.x > width + 40) {
            initParticle(p, resolvedSeason, width, height, false, palette.length);
          }
        } else if (p.y > height + 36 || p.x > width + 50 || p.x < -50) {
          initParticle(p, resolvedSeason, width, height, false, palette.length);
          if (p.x > width) p.x = Math.random() * width;
        }

        const color = palette[p.colorIdx];
        if (resolvedSeason === 'spring') {
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, Math.max(0.28, Math.abs(Math.cos(p.flip))));
          drawSakuraPetal(ctx, p.size, color);
          ctx.restore();
        } else if (resolvedSeason === 'summer') {
          const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * 2.1 + p.phase));
          const stamp = stamps[p.colorIdx];
          const sz = p.size * (0.88 + 0.24 * pulse);
          ctx.globalAlpha = p.alpha * pulse * (isLight ? 0.62 : 0.92);
          ctx.drawImage(stamp, p.x - sz, p.y - sz, sz * 2, sz * 2);
        } else if (resolvedSeason === 'autumn') {
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.translate(p.x, p.y);
          const tilt = p.rot + Math.sin(elapsed * p.swaySpeed + p.phase) * 0.4;
          ctx.rotate(tilt);
          ctx.scale(Math.max(0.32, Math.abs(Math.cos(p.flip))), 1);
          drawAutumnLeaf(ctx, p.size, color);
          ctx.restore();
        } else {
          // winter 3-layer parallax snow
          if (p.layer === 2) {
            ctx.save();
            ctx.globalAlpha = p.alpha;
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            drawSnowCrystal(ctx, p.size, color);
            ctx.restore();
          } else if (p.layer === 1) {
            const stamp = stamps[p.colorIdx];
            ctx.globalAlpha = p.alpha * (isLight ? 0.72 : 0.9);
            ctx.drawImage(stamp, p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
          } else {
            ctx.globalAlpha = p.alpha;
            ctx.fillStyle = color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      ctx.globalAlpha = 1;
      rafId = window.requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!running) {
        running = true;
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    window.addEventListener('resize', resize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    if (running) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      running = false;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [resolvedSeason, intensity, isLight, isHibernating]);

  if (resolvedSeason === 'off' || isHibernating) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[15]"
    />
  );
});

SeasonalAmbientCanvas.displayName = 'SeasonalAmbientCanvas';
