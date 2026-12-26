import React, { useEffect, useRef, useState } from 'react';
import type { SkinVariant } from '../../types';

/**
 * Renders a razor-sharp pixelated front full-body preview of a 64x64 Minecraft skin PNG
 * using a lightweight 2D canvas (zero WebGL context overhead for grid cards).
 */
export const SkinCharacterCardPreview: React.FC<{
  skinUrl: string;
  variant?: SkinVariant;
  width?: number;
  height?: number;
  className?: string;
}> = ({ skinUrl, variant = 'Classic', width = 64, height = 128, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    const canvas = canvasRef.current;
    if (!canvas || !skinUrl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      if (w < 64 || h < 32) {
        setFailed(true);
        return;
      }
      const isModern = h >= 64;
      const armW = variant === 'Slim' ? 3 : 4;
      const scale = 4;
      canvas.width = 16 * scale;
      canvas.height = 32 * scale;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const draw = (
        sx: number,
        sy: number,
        sw: number,
        sh: number,
        dx: number,
        dy: number,
        flipX = false,
      ) => {
        if (!flipX) {
          ctx.drawImage(img, sx, sy, sw, sh, dx * scale, dy * scale, sw * scale, sh * scale);
        } else {
          ctx.save();
          ctx.translate((dx + sw) * scale, dy * scale);
          ctx.scale(-1, 1);
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw * scale, sh * scale);
          ctx.restore();
        }
      };

      const armOffsetX = variant === 'Slim' ? 1 : 0;

      // Head + Hat
      draw(8, 8, 8, 8, 4, 0);
      draw(40, 8, 8, 8, 4, 0);
      // Torso + Jacket
      draw(20, 20, 8, 12, 4, 8);
      if (isModern) draw(20, 36, 8, 12, 4, 8);
      // Right Arm (viewer's left) + Sleeve
      draw(44, 20, armW, 12, armOffsetX, 8);
      if (isModern) draw(44, 36, armW, 12, armOffsetX, 8);
      // Left Arm (viewer's right) + Sleeve
      if (isModern) {
        draw(36, 52, armW, 12, 12, 8);
        draw(52, 52, armW, 12, 12, 8);
      } else {
        draw(44, 20, armW, 12, 12, 8, true);
      }
      // Right Leg (viewer's left) + Pants
      draw(4, 20, 4, 12, 4, 20);
      if (isModern) draw(4, 36, 4, 12, 4, 20);
      // Left Leg (viewer's right) + Pants
      if (isModern) {
        draw(20, 52, 4, 12, 8, 20);
        draw(4, 52, 4, 12, 8, 20);
      } else {
        draw(4, 20, 4, 12, 8, 20, true);
      }
    };
    img.onerror = () => {
      if (!cancelled) setFailed(true);
    };
    img.src = skinUrl;

    return () => {
      cancelled = true;
    };
  }, [skinUrl, variant]);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center rounded-md text-[10px] font-semibold ${className}`}
        style={{
          width,
          height,
          background: 'var(--ui-bg-hover)',
          color: 'var(--ui-text-muted)',
        }}
      >
        PNG
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      className={`block ${className}`}
      style={{
        width,
        height,
        imageRendering: 'pixelated',
        filter: 'drop-shadow(0 6px 12px rgba(0,0,0,0.45))',
      }}
    />
  );
};

/**
 * Crops the front face (1,1,10,16) of a 64x32 Mojang cape PNG onto a crisp pixelated canvas.
 */
export const CapeThumbnailPreview: React.FC<{
  capeUrl: string;
  width?: number;
  height?: number;
  className?: string;
}> = ({ capeUrl, width = 58, height = 92, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    const canvas = canvasRef.current;
    if (!canvas || !capeUrl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      const scale = 6;
      canvas.width = 10 * scale;
      canvas.height = 16 * scale;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 1, 1, 10, 16, 0, 0, 10 * scale, 16 * scale);
    };
    img.onerror = () => {
      if (!cancelled) setFailed(true);
    };
    img.src = capeUrl;

    return () => {
      cancelled = true;
    };
  }, [capeUrl]);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center rounded-md text-[10px] font-semibold ${className}`}
        style={{
          width,
          height,
          background: 'var(--ui-bg-hover)',
          color: 'var(--ui-text-muted)',
        }}
      >
        CAPE
      </div>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      className={`block ${className}`}
      style={{
        width,
        height,
        imageRendering: 'pixelated',
        filter: 'drop-shadow(0 6px 12px rgba(0,0,0,0.45))',
        transform: 'perspective(260px) rotateY(-14deg)',
      }}
    />
  );
};
