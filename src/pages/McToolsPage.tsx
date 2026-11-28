import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  Eraser,
  FlipHorizontal,
  Image as ImageIcon,
  Layers,
  Package,
  PaintBucket,
  Palette,
  Pencil,
  Pipette,
  Redo2,
  Sparkles,
  Undo2,
  Upload,
  Wand2,
} from 'lucide-react';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import { createDefaultSteveSkinDataUrl, SkinViewer3D } from '../components/skin/SkinViewer3D';
import type { SkinVariant } from '../types';
import {
  TactileButton,
  UiverseBadge,
  UiverseCard,
  UiverseSelect,
  UiverseToggle,
} from '../components/common/UiverseComponents';

type ToolTab = 'totem-avatar' | 'skin-painter' | 'pack-workshop' | 'world-utils';
type PaintTool = 'pencil' | 'eraser' | 'eyedropper' | 'fill';

const PACK_FORMATS = [
  { label: '26.x / 1.21.9+ (Format 69)', value: 69 },
  { label: '1.21.5 – 1.21.8 (Format 55)', value: 55 },
  { label: '1.21.4 (Format 46)', value: 46 },
  { label: '1.21 – 1.21.3 (Format 34)', value: 34 },
  { label: '1.20.3 – 1.20.4 (Format 22)', value: 22 },
  { label: '1.20 – 1.20.2 (Format 15)', value: 15 },
  { label: '1.16.5 (Format 6)', value: 6 },
  { label: '1.12.2 (Format 3)', value: 3 },
  { label: '1.8.9 (Format 1)', value: 1 },
];

function inferPackFormatForMcVersion(mcVersion?: string): number {
  if (!mcVersion) return 34;
  const clean = mcVersion.split(/[-_\s]/)[0].trim();
  const parts = clean.split('.').map((p) => Number.parseInt(p, 10));
  const major = parts[0] || 0;
  const minor = parts[1] || 0;
  const patch = parts[2] || 0;
  if (major >= 26 || major >= 2) return 69;
  if (major === 1) {
    if (minor >= 21) {
      if (patch >= 9) return 69;
      if (patch >= 5) return 55;
      if (patch >= 4) return 46;
      return 34;
    }
    if (minor === 20) return patch >= 3 ? 22 : 15;
    if (minor >= 16) return 6;
    if (minor >= 11) return 3;
    return 1;
  }
  return 34;
}

const PAINTING_SLOTS = [
  'kebab',
  'aztec',
  'alban',
  'bomb',
  'plant',
  'wasteland',
  'wanderer',
  'graham',
  'pool',
  'courbet',
  'sunset',
  'sea',
  'creebet',
  'match',
  'bust',
  'stage',
  'void',
  'skull_and_roses',
  'wither',
  'fighters',
  'pointer',
  'pigscene',
  'burning_skull',
  'skeleton',
  'donkey_kong',
];

function drawSkinToPainterCanvas(img: HTMLImageElement, canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, 64, 64);
  const nw = img.naturalWidth || 64;
  const nh = img.naturalHeight || 64;
  const targetH = nw === nh * 2 ? 32 : 64;
  ctx.drawImage(img, 0, 0, 64, targetH);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export const McToolsPage: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const instances = useLauncherStore((s) => s.instances);
  const selectedInstanceId = useLauncherStore((s) => s.selectedInstanceId);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const updateAccountSkin = useLauncherStore((s) => s.updateAccountSkin);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null,
    [accounts, activeAccountId],
  );
  const selectedInstance = useMemo(
    () => instances.find((i) => i.id === selectedInstanceId) ?? instances[0] ?? null,
    [instances, selectedInstanceId],
  );

  const [toolTab, setToolTab] = useState<ToolTab>('totem-avatar');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 1. Totem & Avatar Lab state
  const [hasCustomTotemSkin, setHasCustomTotemSkin] = useState(false);
  const [totemVariant, setTotemVariant] = useState<SkinVariant>(
    () => activeAccount?.skin_variant ?? 'Classic',
  );
  const [sourceSkinDataUrl, setSourceSkinDataUrl] = useState<string>(
    () =>
      activeAccount?.skin_url ||
      createDefaultSteveSkinDataUrl(activeAccount?.skin_variant ?? 'Classic'),
  );
  const [avatarStyle, setAvatarStyle] = useState<'flat' | 'framed'>('framed');
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [totemPackName, setTotemPackName] = useState('MyCustomTotem');
  const [totemFormat, setTotemFormat] = useState(() =>
    inferPackFormatForMcVersion(selectedInstance?.mc_version),
  );
  const [totemHd32, setTotemHd32] = useState(true);
  const [totemPreviewUrl, setTotemPreviewUrl] = useState<string>('');
  const [buildingTotem, setBuildingTotem] = useState(false);

  // 2. 2D/3D Skin Painter state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [paintTool, setPaintTool] = useState<PaintTool>('pencil');
  const [paintColor, setPaintColor] = useState('#4ade80');
  const [mirrorX, setMirrorX] = useState(false);
  const [painterSkinUrl, setPainterSkinUrl] = useState<string>(() =>
    createDefaultSteveSkinDataUrl(activeAccount?.skin_variant ?? 'Classic'),
  );
  const [undoStack, setUndoStack] = useState<ImageData[]>([]);
  const [redoStack, setRedoStack] = useState<ImageData[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);

  // 3. Pack Workshop state
  const [installedRps, setInstalledRps] = useState<string[]>([]);
  const [convertFileName, setConvertFileName] = useState('');
  const [convertFormat, setConvertFormat] = useState(34);
  const [mergeSelected, setMergeSelected] = useState<string[]>([]);
  const [mergeOutputName, setMergeOutputName] = useState('MergedPack');
  const [paintingSlot, setPaintingSlot] = useState('kebab');
  const [paintingImages, setPaintingImages] = useState<Array<{ slot_name: string; image_base64: string }>>([]);

  // 4. Coordinate & MOTD Utils state
  const [coordDim, setCoordDim] = useState<'overworld' | 'nether'>('overworld');
  const [coordX, setCoordX] = useState(128);
  const [coordY, setCoordY] = useState(64);
  const [coordZ, setCoordZ] = useState(-256);

  const [motdText, setMotdText] = useState('Aetherium SMP Network');
  const [gradStart, setGradStart] = useState('#22d3ee');
  const [gradEnd, setGradEnd] = useState('#e879f9');
  const [motdBold, setMotdBold] = useState(true);
  const [copiedMotd, setCopiedMotd] = useState(false);

  // Sync account skin & arm variant when active account changes (unless user uploaded a custom PNG)
  useEffect(() => {
    const nextVariant = activeAccount?.skin_variant ?? 'Classic';
    setTotemVariant(nextVariant);
    if (!hasCustomTotemSkin) {
      setSourceSkinDataUrl(
        activeAccount?.skin_url || createDefaultSteveSkinDataUrl(nextVariant),
      );
    }
  }, [activeAccount?.id, activeAccount?.skin_url, activeAccount?.skin_variant, hasCustomTotemSkin]);

  // Keep default Steve fallback in sync with selected totemVariant when no uploaded/account skin is set
  useEffect(() => {
    if (!hasCustomTotemSkin && !activeAccount?.skin_url) {
      setSourceSkinDataUrl(createDefaultSteveSkinDataUrl(totemVariant));
    }
  }, [totemVariant, hasCustomTotemSkin, activeAccount?.skin_url]);

  // Sync pack format default when selected instance switches
  useEffect(() => {
    if (selectedInstance?.mc_version) {
      setTotemFormat(inferPackFormatForMcVersion(selectedInstance.mc_version));
    }
  }, [selectedInstance?.id, selectedInstance?.mc_version]);

  // Live Totem of Undying texture preview
  useEffect(() => {
    if (toolTab !== 'totem-avatar' || !sourceSkinDataUrl) return;
    let cancelled = false;
    tauriClient
      .mcToolsPreviewTotem(sourceSkinDataUrl, totemHd32, totemVariant)
      .then((url) => {
        if (!cancelled) {
          setTotemPreviewUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTotemPreviewUrl('');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [toolTab, sourceSkinDataUrl, totemHd32, totemVariant]);

  // Load painter canvas from painterSkinUrl on tab mount
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => drawSkinToPainterCanvas(img, canvas);
    img.src = painterSkinUrl;
  }, [toolTab]);

  // Load installed resource packs when entering Pack Workshop
  useEffect(() => {
    if (toolTab !== 'pack-workshop' || !selectedInstance) return;
    tauriClient
      .listInstalledPacks(selectedInstance.id, 'resourcepacks')
      .then((list) => {
        const names = list.map((f) => f.file_name);
        setInstalledRps(names);
        if (names.length > 0 && !convertFileName) {
          setConvertFileName(names[0]);
        }
      })
      .catch(() => {});
  }, [toolTab, selectedInstance?.id]);

  const handleUploadSkinFile = (file: File, target: 'totem' | 'painter') => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (target === 'totem') {
          setHasCustomTotemSkin(true);
          setSourceSkinDataUrl(reader.result);
        } else {
          setPainterSkinUrl(reader.result);
          const canvas = canvasRef.current;
          if (canvas) {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => drawSkinToPainterCanvas(img, canvas);
            img.src = reader.result;
          }
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateAvatar = async () => {
    setFeedback(null);
    try {
      const url = await tauriClient.mcToolsGenerateAvatar(
        sourceSkinDataUrl,
        avatarStyle,
        192,
      );
      setAvatarPreviewUrl(url);
    } catch (err) {
      setFeedback({ type: 'err', text: String(err) });
    }
  };

  const handleBuildTotemPack = async () => {
    setBuildingTotem(true);
    setFeedback(null);
    try {
      const outPath = await tauriClient.mcToolsBuildTotemPack(
        sourceSkinDataUrl,
        totemPackName || 'CustomTotem',
        totemFormat,
        totemHd32,
        selectedInstance?.id,
        totemVariant,
      );
      setFeedback({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã tạo Resource Pack Totem tại: ${outPath}`
            : `Built Custom Totem Resource Pack at: ${outPath}`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: String(err) });
    } finally {
      setBuildingTotem(false);
    }
  };

  // Painter helpers
  const pushUndoSnapshot = () => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const snap = ctx.getImageData(0, 0, 64, 64);
    setUndoStack((prev) => [...prev.slice(-24), snap]);
    setRedoStack([]);
  };

  const syncCanvasTo3D = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setPainterSkinUrl(canvas.toDataURL('image/png'));
  };

  const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>, isStart: boolean) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    const px = Math.floor(((e.clientX - rect.left) / rect.width) * 64);
    const py = Math.floor(((e.clientY - rect.top) / rect.height) * 64);
    if (px < 0 || px >= 64 || py < 0 || py >= 64) return;

    if (isStart) {
      if (paintTool === 'eyedropper') {
        const d = ctx.getImageData(px, py, 1, 1).data;
        if (d[3] > 0) {
          setPaintColor(rgbToHex(d[0], d[1], d[2]));
          setPaintTool('pencil');
        }
        return;
      }
      pushUndoSnapshot();
    }

    if (paintTool === 'pencil') {
      ctx.fillStyle = paintColor;
      ctx.fillRect(px, py, 1, 1);
      if (mirrorX) {
        ctx.fillRect(63 - px, py, 1, 1);
      }
    } else if (paintTool === 'eraser') {
      ctx.clearRect(px, py, 1, 1);
      if (mirrorX) {
        ctx.clearRect(63 - px, py, 1, 1);
      }
    } else if (paintTool === 'fill' && isStart) {
      const imgData = ctx.getImageData(0, 0, 64, 64);
      const data = imgData.data;
      const idx = (py * 64 + px) * 4;
      const target = [data[idx], data[idx + 1], data[idx + 2], data[idx + 3]];
      const [fr, fg, fb] = hexToRgb(paintColor);
      if (target[0] === fr && target[1] === fg && target[2] === fb && target[3] === 255) return;
      const queue: Array<[number, number]> = [[px, py]];
      const visited = new Set<number>();
      while (queue.length > 0) {
        const [cx, cy] = queue.pop()!;
        const key = cy * 64 + cx;
        if (cx < 0 || cx >= 64 || cy < 0 || cy >= 64 || visited.has(key)) continue;
        visited.add(key);
        const ci = key * 4;
        if (
          data[ci] !== target[0] ||
          data[ci + 1] !== target[1] ||
          data[ci + 2] !== target[2] ||
          data[ci + 3] !== target[3]
        ) {
          continue;
        }
        data[ci] = fr;
        data[ci + 1] = fg;
        data[ci + 2] = fb;
        data[ci + 3] = 255;
        queue.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
      }
      ctx.putImageData(imgData, 0, 0);
    }

    syncCanvasTo3D();
  };

  const handleUndo = () => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || undoStack.length === 0) return;
    const current = ctx.getImageData(0, 0, 64, 64);
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, current]);
    setUndoStack((u) => u.slice(0, -1));
    ctx.putImageData(prev, 0, 0);
    syncCanvasTo3D();
  };

  const handleRedo = () => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || redoStack.length === 0) return;
    const current = ctx.getImageData(0, 0, 64, 64);
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, current]);
    setRedoStack((r) => r.slice(0, -1));
    ctx.putImageData(next, 0, 0);
    syncCanvasTo3D();
  };

  const handleApplySkinToAccount = async () => {
    if (!activeAccount) return;
    try {
      const b64 = painterSkinUrl.includes('base64,')
        ? painterSkinUrl.split('base64,')[1]
        : painterSkinUrl;
      await updateAccountSkin(activeAccount.id, b64, false, activeAccount.skin_variant);
      setFeedback({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã áp dụng Skin vừa vẽ cho tài khoản "${activeAccount.username}"!`
            : `Applied painted skin to "${activeAccount.username}"!`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  // Coordinate calculations
  const overworldX = coordDim === 'overworld' ? coordX : coordX * 8;
  const overworldZ = coordDim === 'overworld' ? coordZ : coordZ * 8;
  const netherX = coordDim === 'nether' ? coordX : Math.floor(coordX / 8);
  const netherZ = coordDim === 'nether' ? coordZ : Math.floor(coordZ / 8);
  const chunkX = Math.floor(overworldX / 16);
  const chunkZ = Math.floor(overworldZ / 16);
  const regionX = Math.floor(chunkX / 32);
  const regionZ = Math.floor(chunkZ / 32);

  // Gradient MOTD calculations
  const gradientChars = useMemo(() => {
    const chars = Array.from(motdText || 'Minecraft');
    const [r1, g1, b1] = hexToRgb(gradStart);
    const [r2, g2, b2] = hexToRgb(gradEnd);
    return chars.map((ch, idx) => {
      const t = chars.length <= 1 ? 0 : idx / (chars.length - 1);
      const hex = rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
      return { ch, hex };
    });
  }, [motdText, gradStart, gradEnd]);

  const spigotHexOutput = gradientChars
    .map((c) => (c.ch === ' ' ? ' ' : `&${c.hex}${motdBold ? '&l' : ''}${c.ch}`))
    .join('');
  const miniMessageOutput = `<gradient:${gradStart}:${gradEnd}>${motdBold ? '<bold>' : ''}${motdText}${motdBold ? '</bold>' : ''}</gradient>`;

  return (
    <div className="flex flex-col gap-5">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            className="text-xl font-bold"
            style={{ fontFamily: 'var(--ui-font-display)', color: 'var(--ui-text-primary)' }}
          >
            MC Tools Studio
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--ui-text-secondary)' }}>
            {language === 'vi'
              ? 'Bộ công cụ sáng tạo tài nguyên Minecraft học theo mc-tools.net — xuất thẳng vào Instance & Tài khoản'
              : 'Built-in Minecraft creator utilities inspired by mc-tools.net — export directly to your Instance & Account'}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <TactileButton
            variant={toolTab === 'totem-avatar' ? 'primary' : 'secondary'}
            size="sm"
            icon={<Sparkles className="h-3.5 w-3.5" />}
            onClick={() => setToolTab('totem-avatar')}
          >
            Totem & Avatar
          </TactileButton>
          <TactileButton
            variant={toolTab === 'skin-painter' ? 'primary' : 'secondary'}
            size="sm"
            icon={<Palette className="h-3.5 w-3.5" />}
            onClick={() => setToolTab('skin-painter')}
          >
            {language === 'vi' ? 'Vẽ Skin 2D/3D' : 'Skin Painter'}
          </TactileButton>
          <TactileButton
            variant={toolTab === 'pack-workshop' ? 'primary' : 'secondary'}
            size="sm"
            icon={<Package className="h-3.5 w-3.5" />}
            onClick={() => setToolTab('pack-workshop')}
          >
            {language === 'vi' ? 'Xưởng Resource Pack' : 'Pack Workshop'}
          </TactileButton>
          <TactileButton
            variant={toolTab === 'world-utils' ? 'primary' : 'secondary'}
            size="sm"
            icon={<Compass className="h-3.5 w-3.5" />}
            onClick={() => setToolTab('world-utils')}
          >
            {language === 'vi' ? 'Tọa độ & MOTD' : 'Coords & MOTD'}
          </TactileButton>
        </div>
      </div>

      {feedback && (
        <div
          className="ui-card flex items-center justify-between px-4 py-2.5 text-xs font-medium"
          style={{
            borderColor: feedback.type === 'ok' ? 'var(--ui-success)' : 'var(--ui-danger)',
            color: feedback.type === 'ok' ? 'var(--ui-success)' : 'var(--ui-danger)',
          }}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)}>×</button>
        </div>
      )}

      {/* TAB 1: TOTEM & AVATAR LAB */}
      {toolTab === 'totem-avatar' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <UiverseCard className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold text-sm">
                {language === 'vi' ? '1. Chọn Skin Nguồn' : '1. Source Skin'}
              </h2>
              <label className="ui-btn ui-btn-secondary px-3 py-1.5 text-xs cursor-pointer flex items-center gap-1.5">
                <Upload className="h-3.5 w-3.5" />
                {language === 'vi' ? 'Tải ảnh .png' : 'Upload .png'}
                <input
                  type="file"
                  accept="image/png"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadSkinFile(f, 'totem');
                    e.target.value = '';
                  }}
                />
              </label>
            </div>

            <div className="flex justify-center py-2">
              <SkinViewer3D
                skinUrl={sourceSkinDataUrl}
                variant={totemVariant}
                width={240}
                height={280}
                animation="idle"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <TactileButton
                variant={totemVariant === 'Classic' ? 'primary' : 'secondary'}
                size="sm"
                fullWidth
                onClick={() => setTotemVariant('Classic')}
              >
                Classic (4px)
              </TactileButton>
              <TactileButton
                variant={totemVariant === 'Slim' ? 'primary' : 'secondary'}
                size="sm"
                fullWidth
                onClick={() => setTotemVariant('Slim')}
              >
                Slim (3px)
              </TactileButton>
            </div>

            {activeAccount && (
              <TactileButton
                variant="ghost"
                size="sm"
                onClick={() => {
                  const v = activeAccount.skin_variant ?? 'Classic';
                  setHasCustomTotemSkin(false);
                  setTotemVariant(v);
                  setSourceSkinDataUrl(
                    activeAccount.skin_url || createDefaultSteveSkinDataUrl(v),
                  );
                }}
              >
                {language === 'vi'
                  ? `Dùng Skin của "${activeAccount.username}"`
                  : `Use "${activeAccount.username}" Skin`}
              </TactileButton>
            )}
          </UiverseCard>

          <div className="flex flex-col gap-4">
            {/* Totem Builder */}
            <UiverseCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-bold text-sm">Custom Totem of Undying Pack</h2>
                <UiverseBadge tone="accent">Resource Pack .zip</UiverseBadge>
              </div>
              <div className="flex items-center gap-3 p-3" style={{ background: 'var(--ui-bg-elevated)', borderRadius: 'var(--ui-radius-control)', border: '1px solid var(--ui-border-color)' }}>
                <div
                  className="flex h-20 w-20 shrink-0 items-center justify-center border"
                  style={{
                    background: 'var(--ui-bg-surface)',
                    borderColor: 'var(--ui-border-color)',
                    borderRadius: 'var(--ui-radius-control)',
                  }}
                >
                  {totemPreviewUrl ? (
                    <img
                      src={totemPreviewUrl}
                      alt="Totem Preview"
                      className="h-16 w-16 object-contain"
                      style={{ imageRendering: 'pixelated' }}
                    />
                  ) : (
                    <Sparkles className="h-6 w-6 opacity-40" />
                  )}
                </div>
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="text-xs font-bold" style={{ color: 'var(--ui-text-primary)' }}>
                    {language === 'vi' ? 'Xem trước Totem từ Skin' : 'Live Totem Preview'}
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--ui-text-secondary)' }}>
                    {language === 'vi'
                      ? 'Hiển thị trực tiếp kết cấu Totem (gồm cả lớp mũ/áo ngoài & cánh tay trái/phải).'
                      : 'Real-time Totem sprite including outer layers and distinct left/right limbs.'}
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-0.5">
                    <UiverseBadge tone="secondary">
                      {totemHd32 ? '32×32 HD' : '16×16 Classic'}
                    </UiverseBadge>
                    <UiverseBadge tone="accent">{totemVariant}</UiverseBadge>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="totem-pack-name" className="text-xs block mb-1" style={{ color: 'var(--ui-text-secondary)' }}>
                    {language === 'vi' ? 'Tên gói Pack' : 'Pack Name'}
                  </label>
                  <input
                    id="totem-pack-name"
                    name="totemPackName"
                    className="ui-input w-full px-3 py-2 text-xs"
                    value={totemPackName}
                    onChange={(e) => setTotemPackName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-xs block mb-1" style={{ color: 'var(--ui-text-secondary)' }}>
                    Pack Format
                  </label>
                  <UiverseSelect
                    ariaLabel="Pack Format"
                    value={String(totemFormat)}
                    onChange={(val) => setTotemFormat(Number(val))}
                    options={PACK_FORMATS.map((pf) => ({
                      value: String(pf.value),
                      label: pf.label,
                    }))}
                    className="w-full"
                  />
                </div>
              </div>
              <UiverseToggle
                checked={totemHd32}
                onChange={setTotemHd32}
                label={language === 'vi' ? 'Độ phân giải 32x32 sắc nét' : '32x32 Sharp Resolution'}
              />
              <TactileButton
                variant="primary"
                size="md"
                loading={buildingTotem}
                icon={<Wand2 className="h-4 w-4" />}
                onClick={handleBuildTotemPack}
              >
                {selectedInstance
                  ? language === 'vi'
                    ? `Tạo & Cài vào "${selectedInstance.name}"`
                    : `Build & Install to "${selectedInstance.name}"`
                  : language === 'vi'
                    ? 'Tạo Gói Totem .zip'
                    : 'Build Totem .zip'}
              </TactileButton>
            </UiverseCard>

            {/* Avatar Maker */}
            <UiverseCard className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-sm">Avatar Maker</h2>
                <UiverseSelect
                  ariaLabel="Avatar Style"
                  value={avatarStyle}
                  onChange={(val) => setAvatarStyle(val as 'flat' | 'framed')}
                  options={[
                    { value: 'framed', label: 'Framed 2D' },
                    { value: 'flat', label: 'Clean 2D' },
                  ]}
                  size="sm"
                  className="min-w-[125px]"
                />
              </div>
              <div className="flex items-center gap-4">
                <TactileButton
                  variant="secondary"
                  size="sm"
                  icon={<ImageIcon className="h-3.5 w-3.5" />}
                  onClick={handleGenerateAvatar}
                >
                  {language === 'vi' ? 'Tạo Avatar' : 'Generate Avatar'}
                </TactileButton>
                {avatarPreviewUrl && (
                  <div className="flex items-center gap-3">
                    <img
                      src={avatarPreviewUrl}
                      alt="Generated Avatar"
                      className="h-14 w-14 border"
                      style={{ borderRadius: 'var(--ui-radius-control)', imageRendering: 'pixelated' }}
                    />
                    <a
                      href={avatarPreviewUrl}
                      download="minecraft-avatar.png"
                      className="ui-btn ui-btn-primary px-3 py-1.5 text-xs"
                    >
                      {language === 'vi' ? 'Tải PNG' : 'Download PNG'}
                    </a>
                  </div>
                )}
              </div>
            </UiverseCard>
          </div>
        </div>
      )}

      {/* TAB 2: 2D/3D SKIN PAINTER */}
      {toolTab === 'skin-painter' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <UiverseCard className="lg:col-span-7 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <TactileButton
                  variant={paintTool === 'pencil' ? 'primary' : 'secondary'}
                  size="sm"
                  icon={<Pencil className="h-3.5 w-3.5" />}
                  onClick={() => setPaintTool('pencil')}
                />
                <TactileButton
                  variant={paintTool === 'eraser' ? 'primary' : 'secondary'}
                  size="sm"
                  icon={<Eraser className="h-3.5 w-3.5" />}
                  onClick={() => setPaintTool('eraser')}
                />
                <TactileButton
                  variant={paintTool === 'eyedropper' ? 'primary' : 'secondary'}
                  size="sm"
                  icon={<Pipette className="h-3.5 w-3.5" />}
                  onClick={() => setPaintTool('eyedropper')}
                />
                <TactileButton
                  variant={paintTool === 'fill' ? 'primary' : 'secondary'}
                  size="sm"
                  icon={<PaintBucket className="h-3.5 w-3.5" />}
                  onClick={() => setPaintTool('fill')}
                />
                <TactileButton
                  variant={mirrorX ? 'primary' : 'ghost'}
                  size="sm"
                  icon={<FlipHorizontal className="h-3.5 w-3.5" />}
                  onClick={() => setMirrorX((v) => !v)}
                  title="Mirror X"
                />
                <input
                  type="color"
                  value={paintColor}
                  onChange={(e) => setPaintColor(e.target.value)}
                  className="h-8 w-9 cursor-pointer border-0 bg-transparent"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <TactileButton variant="ghost" size="sm" icon={<Undo2 className="h-3.5 w-3.5" />} onClick={handleUndo} disabled={undoStack.length === 0} />
                <TactileButton variant="ghost" size="sm" icon={<Redo2 className="h-3.5 w-3.5" />} onClick={handleRedo} disabled={redoStack.length === 0} />
                <label className="ui-btn ui-btn-secondary px-2.5 py-1.5 text-xs cursor-pointer">
                  <Upload className="h-3.5 w-3.5 inline mr-1" />PNG
                  <input
                    type="file"
                    accept="image/png"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadSkinFile(f, 'painter');
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="flex justify-center p-2" style={{ background: 'var(--ui-bg-elevated)', borderRadius: 'var(--ui-radius-control)' }}>
              <canvas
                ref={canvasRef}
                width={64}
                height={64}
                onPointerDown={(e) => {
                  setIsDrawing(true);
                  handleCanvasPointer(e, true);
                }}
                onPointerMove={(e) => {
                  if (isDrawing) handleCanvasPointer(e, false);
                }}
                onPointerUp={() => setIsDrawing(false)}
                onPointerLeave={() => setIsDrawing(false)}
                className="h-[320px] w-[320px] cursor-crosshair border"
                style={{
                  imageRendering: 'pixelated',
                  borderColor: 'var(--ui-border-strong)',
                  backgroundImage:
                    'repeating-conic-gradient(rgba(255,255,255,0.06) 0% 25%, transparent 0% 50%)',
                  backgroundSize: '16px 16px',
                }}
              />
            </div>
          </UiverseCard>

          <UiverseCard className="lg:col-span-5 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-sm">
                {language === 'vi' ? 'Xem trước 3D Trực tiếp' : 'Live 3D Preview'}
              </h2>
              <UiverseBadge tone="accent">64×64</UiverseBadge>
            </div>
            <div className="flex justify-center">
              <SkinViewer3D
                skinUrl={painterSkinUrl}
                variant={activeAccount?.skin_variant ?? 'Classic'}
                width={250}
                height={290}
                animation="walk"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <TactileButton
                variant="primary"
                size="sm"
                className="flex-1"
                disabled={!activeAccount}
                onClick={handleApplySkinToAccount}
              >
                {language === 'vi' ? 'Áp dụng vào Tài khoản' : 'Apply to Account'}
              </TactileButton>
              <a
                href={painterSkinUrl}
                download="custom-skin.png"
                className="ui-btn ui-btn-secondary px-3 py-2 text-xs font-medium"
              >
                {language === 'vi' ? 'Lưu .png' : 'Export .png'}
              </a>
            </div>
          </UiverseCard>
        </div>
      )}

      {/* TAB 3: PACK WORKSHOP */}
      {toolTab === 'pack-workshop' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Converter */}
          <UiverseCard className="flex flex-col gap-3">
            <h2 className="font-bold text-sm flex items-center gap-2">
              <Layers className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
              Pack Format Converter
            </h2>
            <p className="text-xs" style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi'
                ? 'Chuyển đổi phiên bản pack_format & tự động ánh xạ thư mục items/blocks.'
                : 'Convert pack_format and automatically remap items/blocks texture folders.'}
            </p>
            <UiverseSelect
              ariaLabel="Resource Pack File"
              value={convertFileName}
              onChange={setConvertFileName}
              options={
                installedRps.length === 0
                  ? [{ value: '', label: language === 'vi' ? 'Chưa có Resource Pack' : 'No Resource Packs' }]
                  : installedRps.map((f) => ({ value: f, label: f }))
              }
              className="w-full"
            />
            <UiverseSelect
              ariaLabel="Target Pack Format"
              value={String(convertFormat)}
              onChange={(val) => setConvertFormat(Number(val))}
              options={PACK_FORMATS.map((pf) => ({
                value: String(pf.value),
                label: pf.label,
              }))}
              className="w-full"
            />
            <TactileButton
              variant="primary"
              size="sm"
              disabled={!selectedInstance || !convertFileName}
              onClick={async () => {
                if (!selectedInstance) return;
                try {
                  const out = await tauriClient.mcToolsConvertPackFormat(
                    selectedInstance.id,
                    convertFileName,
                    convertFormat,
                  );
                  setFeedback({ type: 'ok', text: `Converted -> ${out}` });
                } catch (err) {
                  setFeedback({
                    type: 'err',
                    text: err instanceof Error ? err.message : String(err),
                  });
                }
              }}
            >
              {language === 'vi' ? 'Chuyển đổi Pack' : 'Convert Pack'}
            </TactileButton>
          </UiverseCard>

          {/* Merger */}
          <UiverseCard className="flex flex-col gap-3">
            <h2 className="font-bold text-sm flex items-center gap-2">
              <Package className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
              Resource Pack Merger
            </h2>
            <input
              aria-label="Merged Pack Name"
              className="ui-input px-3 py-2 text-xs"
              value={mergeOutputName}
              onChange={(e) => setMergeOutputName(e.target.value)}
              placeholder="MergedPack"
            />
            <div className="max-h-36 overflow-y-auto flex flex-col gap-1 text-xs">
              {installedRps.map((name) => {
                const checked = mergeSelected.includes(name);
                return (
                  <label key={name} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) setMergeSelected((p) => [...p, name]);
                        else setMergeSelected((p) => p.filter((x) => x !== name));
                      }}
                    />
                    <span className="truncate">{name}</span>
                  </label>
                );
              })}
            </div>
            <TactileButton
              variant="primary"
              size="sm"
              disabled={!selectedInstance || mergeSelected.length < 2}
              onClick={async () => {
                if (!selectedInstance) return;
                try {
                  const out = await tauriClient.mcToolsMergePacks(
                    selectedInstance.id,
                    mergeSelected,
                    mergeOutputName || 'MergedPack',
                    totemFormat,
                  );
                  setFeedback({ type: 'ok', text: `Merged -> ${out}` });
                } catch (err) {
                  setFeedback({
                    type: 'err',
                    text: err instanceof Error ? err.message : String(err),
                  });
                }
              }}
            >
              {language === 'vi' ? `Gộp (${mergeSelected.length} gói)` : `Merge (${mergeSelected.length})`}
            </TactileButton>
          </UiverseCard>

          {/* Custom Paintings */}
          <UiverseCard className="flex flex-col gap-3">
            <h2 className="font-bold text-sm flex items-center gap-2">
              <ImageIcon className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
              Custom Paintings Maker
            </h2>
            <UiverseSelect
              ariaLabel="Painting Slot"
              value={paintingSlot}
              onChange={setPaintingSlot}
              options={PAINTING_SLOTS.map((slot) => ({
                value: slot,
                label: `painting/${slot}.png`,
              }))}
              className="w-full"
            />
            <label className="ui-btn ui-btn-secondary px-3 py-2 text-xs text-center cursor-pointer">
              <Upload className="h-3.5 w-3.5 inline mr-1.5" />
              {language === 'vi' ? 'Thêm ảnh vào khung tranh' : 'Add Image to Slot'}
              <input
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') {
                      setPaintingImages((prev) => [
                        ...prev.filter((p) => p.slot_name !== paintingSlot),
                        { slot_name: paintingSlot, image_base64: reader.result as string },
                      ]);
                    }
                  };
                  reader.readAsDataURL(f);
                }}
              />
            </label>
            <div className="text-xs" style={{ color: 'var(--ui-text-muted)' }}>
              {paintingImages.length} {language === 'vi' ? 'tranh đã gắn' : 'paintings queued'}
            </div>
            <TactileButton
              variant="primary"
              size="sm"
              disabled={paintingImages.length === 0}
              onClick={async () => {
                try {
                  const out = await tauriClient.mcToolsBuildPaintingsPack(
                    paintingImages,
                    'CustomPaintings',
                    totemFormat,
                    selectedInstance?.id,
                  );
                  setFeedback({ type: 'ok', text: `Paintings Pack -> ${out}` });
                } catch (err) {
                  setFeedback({
                    type: 'err',
                    text: err instanceof Error ? err.message : String(err),
                  });
                }
              }}
            >
              {language === 'vi' ? 'Xuất Resource Pack Tranh' : 'Build Paintings Pack'}
            </TactileButton>
          </UiverseCard>
        </div>
      )}

      {/* TAB 4: COORDINATE / REGION CALCULATOR & MOTD GRADIENT MAKER */}
      {toolTab === 'world-utils' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <UiverseCard className="flex flex-col gap-3">
            <h2 className="font-bold text-sm flex items-center gap-2">
              <Compass className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
              {language === 'vi'
                ? 'Tính Tọa độ Overworld ↔ Nether & Chunk / Region (.mca)'
                : 'Overworld ↔ Nether & Chunk / Region (.mca) Calculator'}
            </h2>
            <div className="flex gap-2">
              <TactileButton
                variant={coordDim === 'overworld' ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setCoordDim('overworld')}
              >
                Overworld Input
              </TactileButton>
              <TactileButton
                variant={coordDim === 'nether' ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setCoordDim('nether')}
              >
                Nether Input
              </TactileButton>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] block mb-1">X</label>
                <input
                  type="number"
                  className="ui-input w-full px-2.5 py-1.5 text-xs font-mono-tech"
                  value={coordX}
                  onChange={(e) => setCoordX(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <label className="text-[11px] block mb-1">Y</label>
                <input
                  type="number"
                  className="ui-input w-full px-2.5 py-1.5 text-xs font-mono-tech"
                  value={coordY}
                  onChange={(e) => setCoordY(Number(e.target.value) || 0)}
                />
              </div>
              <div>
                <label className="text-[11px] block mb-1">Z</label>
                <input
                  type="number"
                  className="ui-input w-full px-2.5 py-1.5 text-xs font-mono-tech"
                  value={coordZ}
                  onChange={(e) => setCoordZ(Number(e.target.value) || 0)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2 text-xs font-mono-tech">
              <div className="p-2.5" style={{ background: 'var(--ui-bg-elevated)', borderRadius: 'var(--ui-radius-control)' }}>
                <div style={{ color: 'var(--ui-text-muted)' }}>OVERWORLD</div>
                <div className="font-bold mt-0.5">{overworldX}, {coordY}, {overworldZ}</div>
              </div>
              <div className="p-2.5" style={{ background: 'var(--ui-bg-elevated)', borderRadius: 'var(--ui-radius-control)' }}>
                <div style={{ color: 'var(--ui-text-muted)' }}>NETHER (8:1)</div>
                <div className="font-bold mt-0.5">{netherX}, {coordY}, {netherZ}</div>
              </div>
              <div className="p-2.5" style={{ background: 'var(--ui-bg-elevated)', borderRadius: 'var(--ui-radius-control)' }}>
                <div style={{ color: 'var(--ui-text-muted)' }}>CHUNK</div>
                <div className="font-bold mt-0.5">{chunkX}, {chunkZ}</div>
              </div>
              <div className="p-2.5" style={{ background: 'var(--ui-bg-elevated)', borderRadius: 'var(--ui-radius-control)' }}>
                <div style={{ color: 'var(--ui-text-muted)' }}>REGION FILE</div>
                <div className="font-bold mt-0.5">r.{regionX}.{regionZ}.mca</div>
              </div>
            </div>
          </UiverseCard>

          <UiverseCard className="flex flex-col gap-3">
            <h2 className="font-bold text-sm flex items-center gap-2">
              <Sparkles className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
              {language === 'vi' ? 'Trình tạo Mã màu Gradient (MOTD & Chat)' : 'MOTD & Chat Hex Gradient Maker'}
            </h2>
            <input
              className="ui-input px-3 py-2 text-xs"
              value={motdText}
              onChange={(e) => setMotdText(e.target.value)}
            />
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-xs">
                <span>Start</span>
                <input type="color" value={gradStart} onChange={(e) => setGradStart(e.target.value)} />
              </label>
              <label className="flex items-center gap-2 text-xs">
                <span>End</span>
                <input type="color" value={gradEnd} onChange={(e) => setGradEnd(e.target.value)} />
              </label>
              <UiverseToggle checked={motdBold} onChange={setMotdBold} label="Bold" />
            </div>

            {/* Live Minecraft Preview */}
            <div
              className="p-3 text-center text-base font-mono-tech"
              style={{
                background: '#111114',
                borderRadius: 'var(--ui-radius-control)',
                border: '1px solid var(--ui-border-color)',
              }}
            >
              {gradientChars.map((c, idx) => (
                <span
                  key={idx}
                  style={{ color: c.hex, fontWeight: motdBold ? 700 : 400 }}
                >
                  {c.ch}
                </span>
              ))}
            </div>

            <div className="flex flex-col gap-2 text-xs">
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--ui-text-muted)' }}>MiniMessage</span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(miniMessageOutput).catch(() => {});
                    setCopiedMotd(true);
                    setTimeout(() => setCopiedMotd(false), 1200);
                  }}
                  className="flex items-center gap-1"
                  style={{ color: 'var(--ui-accent)' }}
                >
                  {copiedMotd ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} Copy
                </button>
              </div>
              <code className="ui-input p-2 font-mono-tech text-[11px] break-all">
                {miniMessageOutput}
              </code>
              <span style={{ color: 'var(--ui-text-muted)' }}>Spigot / Paper Hex</span>
              <code className="ui-input p-2 font-mono-tech text-[11px] break-all">
                {spigotHexOutput}
              </code>
            </div>
          </UiverseCard>
        </div>
      )}
    </div>
  );
};
