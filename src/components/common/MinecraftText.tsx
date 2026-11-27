import React from 'react';
import clsx from 'clsx';

const MC_COLORS: Record<string, string> = {
  '0': '#000000',
  '1': '#0000AA',
  '2': '#00AA00',
  '3': '#00AAAA',
  '4': '#AA0000',
  '5': '#AA00AA',
  '6': '#FFAA00',
  '7': '#AAAAAA',
  '8': '#555555',
  '9': '#5555FF',
  a: '#55FF55',
  b: '#55FFFF',
  c: '#FF5555',
  d: '#FF55FF',
  e: '#FFFF55',
  f: '#FFFFFF',
};

interface TextSegment {
  text: string;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  obfuscated?: boolean;
}

/** Strips all Minecraft `§` / `&` legacy & hex color codes for plain text display. */
export function stripMinecraftCodes(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(/[§&]x([§&][0-9a-fA-F]){6}/g, '')
    .replace(/[§&]#[0-9a-fA-F]{6}/g, '')
    .replace(/[§&][0-9a-fA-Fk-oK-OrR]/g, '')
    .trim();
}

export function parseMinecraftFormattedText(raw: string): TextSegment[] {
  const segments: TextSegment[] = [];
  let color: string | undefined;
  let bold = false;
  let italic = false;
  let underline = false;
  let strikethrough = false;
  let obfuscated = false;
  let buffer = '';

  const flush = () => {
    if (buffer.length > 0) {
      segments.push({
        text: buffer,
        color,
        bold,
        italic,
        underline,
        strikethrough,
        obfuscated,
      });
      buffer = '';
    }
  };

  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if ((ch === '§' || ch === '&') && i + 1 < raw.length) {
      const next = raw[i + 1];

      // Hex format §#RRGGBB
      if (next === '#' && i + 7 < raw.length) {
        const hex = raw.slice(i + 2, i + 8);
        if (/^[0-9a-fA-F]{6}$/.test(hex)) {
          flush();
          color = `#${hex}`;
          bold = false;
          italic = false;
          underline = false;
          strikethrough = false;
          obfuscated = false;
          i += 8;
          continue;
        }
      }

      // BungeeCord hex format §x§R§R§G§G§B§B
      if ((next === 'x' || next === 'X') && i + 13 < raw.length) {
        const slice = raw.slice(i + 2, i + 14);
        const match = slice.match(
          /^[§&]([0-9a-fA-F])[§&]([0-9a-fA-F])[§&]([0-9a-fA-F])[§&]([0-9a-fA-F])[§&]([0-9a-fA-F])[§&]([0-9a-fA-F])$/,
        );
        if (match) {
          flush();
          color = `#${match.slice(1, 7).join('')}`;
          bold = false;
          italic = false;
          underline = false;
          strikethrough = false;
          obfuscated = false;
          i += 14;
          continue;
        }
      }

      const lower = next.toLowerCase();
      if (MC_COLORS[lower]) {
        flush();
        color = MC_COLORS[lower];
        bold = false;
        italic = false;
        underline = false;
        strikethrough = false;
        obfuscated = false;
        i += 2;
        continue;
      }

      if (lower === 'l') {
        flush();
        bold = true;
        i += 2;
        continue;
      }
      if (lower === 'o') {
        flush();
        italic = true;
        i += 2;
        continue;
      }
      if (lower === 'n') {
        flush();
        underline = true;
        i += 2;
        continue;
      }
      if (lower === 'm') {
        flush();
        strikethrough = true;
        i += 2;
        continue;
      }
      if (lower === 'k') {
        flush();
        obfuscated = true;
        i += 2;
        continue;
      }
      if (lower === 'r') {
        flush();
        color = undefined;
        bold = false;
        italic = false;
        underline = false;
        strikethrough = false;
        obfuscated = false;
        i += 2;
        continue;
      }
    }

    buffer += ch;
    i += 1;
  }

  flush();
  return segments;
}

export interface MinecraftTextProps {
  text?: string | null;
  className?: string;
  plate?: boolean;
  defaultColor?: string;
}

export const MinecraftText: React.FC<MinecraftTextProps> = ({
  text,
  className,
  plate = false,
  defaultColor,
}) => {
  if (!text) return null;
  const segments = parseMinecraftFormattedText(text);

  const rendered = (
    <span className={clsx('whitespace-pre-wrap break-words', className)}>
      {segments.map((seg, idx) => {
        const decorationParts: string[] = [];
        if (seg.underline) decorationParts.push('underline');
        if (seg.strikethrough) decorationParts.push('line-through');

        return (
          <span
            key={idx}
            className={seg.obfuscated ? 'opacity-80 animate-pulse' : undefined}
            style={{
              color: seg.color ?? defaultColor ?? (plate ? '#E5E7EB' : undefined),
              fontWeight: seg.bold ? 700 : undefined,
              fontStyle: seg.italic ? 'italic' : undefined,
              textDecoration:
                decorationParts.length > 0 ? decorationParts.join(' ') : undefined,
              textShadow: plate ? '1px 1px 0px rgba(0, 0, 0, 0.75)' : undefined,
            }}
          >
            {seg.obfuscated ? '✦'.repeat(Math.min(seg.text.trim().length || 1, 3)) : seg.text}
          </span>
        );
      })}
    </span>
  );

  if (!plate) return rendered;

  return (
    <div
      className="px-2.5 py-1.5 text-[11px] leading-snug font-mono-tech overflow-hidden"
      style={{
        background: 'rgba(10, 12, 18, 0.82)',
        border: '1px solid var(--ui-border-color)',
        borderRadius: 'var(--ui-radius-control)',
      }}
    >
      {rendered}
    </div>
  );
};
