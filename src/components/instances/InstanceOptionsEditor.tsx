import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Save, SlidersHorizontal, Zap } from 'lucide-react';
import { tauriClient } from '../../services/tauriClient';
import type {
  InstanceConfig,
  MinecraftOptionsSummary,
  PerfPresetId,
} from '../../types';
import {
  QuestSearchInput,
  TactileButton,
  UiverseSelect,
  UiverseToggle,
} from '../common/UiverseComponents';

type OptionCategoryId =
  | 'video'
  | 'controls'
  | 'keybinds'
  | 'chat'
  | 'audio'
  | 'accessibility'
  | 'skin'
  | 'language'
  | 'other';

interface OptionChoice {
  value: string;
  labelVi: string;
  labelEn: string;
}

interface OptionDef {
  key: string;
  category: OptionCategoryId;
  labelVi: string;
  labelEn: string;
  kind: 'slider' | 'toggle' | 'segmented' | 'text';
  min?: number;
  max?: number;
  step?: number;
  defaultValue: string;
  choices?: OptionChoice[];
  format?: (raw: string) => string;
  toSlider?: (raw: string) => number;
  fromSlider?: (num: number) => string;
}

const CATEGORIES: Array<{ id: OptionCategoryId; labelVi: string; labelEn: string }> = [
  { id: 'video', labelVi: 'Đồ họa (Video)', labelEn: 'Video' },
  { id: 'controls', labelVi: 'Điều khiển', labelEn: 'Controls' },
  { id: 'keybinds', labelVi: 'Phím tắt', labelEn: 'Key Binds' },
  { id: 'chat', labelVi: 'Trò chuyện', labelEn: 'Chat' },
  { id: 'audio', labelVi: 'Âm thanh', labelEn: 'Music & Sounds' },
  { id: 'accessibility', labelVi: 'Trợ năng', labelEn: 'Accessibility' },
  { id: 'skin', labelVi: 'Skin & Hiển thị', labelEn: 'Skin Customization' },
  { id: 'language', labelVi: 'Ngôn ngữ', labelEn: 'Language' },
  { id: 'other', labelVi: 'Khác', labelEn: 'Other' },
];

const pct = (raw: string) => `${Math.round((parseFloat(raw) || 0) * 100)}%`;

const KNOWN_OPTIONS: OptionDef[] = [
  // Video
  { key: 'biomeBlendRadius', category: 'video', labelVi: 'Hòa màu Biome', labelEn: 'Biome Blend', kind: 'slider', min: 0, max: 7, step: 1, defaultValue: '2', format: (v) => (v === '0' ? 'Off' : `${v}`) },
  { key: 'enableVsync', category: 'video', labelVi: 'VSync', labelEn: 'VSync', kind: 'toggle', defaultValue: 'true' },
  { key: 'entityDistanceScaling', category: 'video', labelVi: 'Tầm nhìn Entity', labelEn: 'Entity Distance', kind: 'slider', min: 0.5, max: 5, step: 0.25, defaultValue: '1.0', format: pct },
  { key: 'entityShadows', category: 'video', labelVi: 'Bóng Entity', labelEn: 'Entity Shadows', kind: 'toggle', defaultValue: 'true' },
  {
    key: 'fov',
    category: 'video',
    labelVi: 'Góc nhìn (FOV)',
    labelEn: 'FOV',
    kind: 'slider',
    min: 30,
    max: 110,
    step: 1,
    defaultValue: '0.0',
    toSlider: (raw) => Math.round(Math.min(110, Math.max(30, (parseFloat(raw) || 0) * 40 + 70))),
    fromSlider: (deg) => ((deg - 70) / 40).toFixed(4),
    format: (raw) => `${Math.round(Math.min(110, Math.max(30, (parseFloat(raw) || 0) * 40 + 70)))}°`,
  },
  { key: 'fovEffectScale', category: 'video', labelVi: 'Hiệu ứng FOV', labelEn: 'FOV Effects', kind: 'slider', min: 0, max: 1, step: 0.05, defaultValue: '1.0', format: pct },
  { key: 'fullscreen', category: 'video', labelVi: 'Toàn màn hình', labelEn: 'Fullscreen', kind: 'toggle', defaultValue: 'false' },
  { key: 'gamma', category: 'video', labelVi: 'Độ sáng (Fullbright)', labelEn: 'Brightness', kind: 'slider', min: 0, max: 10, step: 0.5, defaultValue: '0.5', format: (v) => (parseFloat(v) > 1 ? `${parseFloat(v).toFixed(1)}x` : `${Math.round((parseFloat(v) || 0) * 100)}%`) },
  { key: 'guiScale', category: 'video', labelVi: 'Tỉ lệ giao diện (GUI)', labelEn: 'GUI Scale', kind: 'slider', min: 0, max: 6, step: 1, defaultValue: '0', format: (v) => (v === '0' ? 'Auto' : v) },
  { key: 'maxFps', category: 'video', labelVi: 'Giới hạn FPS', labelEn: 'Max Framerate', kind: 'slider', min: 10, max: 260, step: 10, defaultValue: '120', format: (v) => (Number(v) >= 260 ? 'Unlimited' : `${v}`) },
  { key: 'mipmapLevels', category: 'video', labelVi: 'Mức Mipmap', labelEn: 'Mipmap Levels', kind: 'slider', min: 0, max: 4, step: 1, defaultValue: '4' },
  {
    key: 'particles',
    category: 'video',
    labelVi: 'Hạt hiệu ứng (Particles)',
    labelEn: 'Particles',
    kind: 'segmented',
    defaultValue: '0',
    choices: [
      { value: '0', labelVi: 'Tất cả', labelEn: 'All' },
      { value: '1', labelVi: 'Giảm', labelEn: 'Decreased' },
      { value: '2', labelVi: 'Tối thiểu', labelEn: 'Minimal' },
    ],
  },
  {
    key: 'graphicsMode',
    category: 'video',
    labelVi: 'Chất lượng đồ họa',
    labelEn: 'Graphics',
    kind: 'segmented',
    defaultValue: '1',
    choices: [
      { value: '0', labelVi: 'Nhanh', labelEn: 'Fast' },
      { value: '1', labelVi: 'Đẹp', labelEn: 'Fancy' },
      { value: '2', labelVi: 'Cực đẹp', labelEn: 'Fabulous' },
    ],
  },
  {
    key: 'renderClouds',
    category: 'video',
    labelVi: 'Mây',
    labelEn: 'Clouds',
    kind: 'segmented',
    defaultValue: '"true"',
    choices: [
      { value: '"false"', labelVi: 'Tắt', labelEn: 'Off' },
      { value: '"fast"', labelVi: 'Nhanh', labelEn: 'Fast' },
      { value: '"true"', labelVi: 'Đẹp', labelEn: 'Fancy' },
    ],
  },
  { key: 'renderDistance', category: 'video', labelVi: 'Tầm nhìn (Chunks)', labelEn: 'Render Distance', kind: 'slider', min: 2, max: 32, step: 1, defaultValue: '12', format: (v) => `${v} ch` },
  { key: 'simulationDistance', category: 'video', labelVi: 'Tầm mô phỏng', labelEn: 'Simulation Distance', kind: 'slider', min: 5, max: 32, step: 1, defaultValue: '12', format: (v) => `${v} ch` },
  { key: 'bobView', category: 'video', labelVi: 'Rung camera khi đi', labelEn: 'View Bobbing', kind: 'toggle', defaultValue: 'true' },
  { key: 'screenEffectScale', category: 'video', labelVi: 'Hiệu ứng méo hình', labelEn: 'Distortion Effects', kind: 'slider', min: 0, max: 1, step: 0.05, defaultValue: '1.0', format: pct },
  {
    key: 'attackIndicator',
    category: 'video',
    labelVi: 'Thanh chỉ báo đánh',
    labelEn: 'Attack Indicator',
    kind: 'segmented',
    defaultValue: '1',
    choices: [
      { value: '0', labelVi: 'Tắt', labelEn: 'Off' },
      { value: '1', labelVi: 'Tâm ngắm', labelEn: 'Crosshair' },
      { value: '2', labelVi: 'Thanh nhanh', labelEn: 'Hotbar' },
    ],
  },

  // Controls
  { key: 'mouseSensitivity', category: 'controls', labelVi: 'Độ nhạy chuột', labelEn: 'Sensitivity', kind: 'slider', min: 0, max: 1, step: 0.02, defaultValue: '0.5', format: (v) => `${Math.round((parseFloat(v) || 0) * 200)}%` },
  { key: 'invertYMouse', category: 'controls', labelVi: 'Đảo trục Y chuột', labelEn: 'Invert Mouse', kind: 'toggle', defaultValue: 'false' },
  { key: 'rawMouseInput', category: 'controls', labelVi: 'Đầu vào chuột thô', labelEn: 'Raw Input', kind: 'toggle', defaultValue: 'true' },
  { key: 'discrete_mouse_scroll', category: 'controls', labelVi: 'Cuộn chuột từng nấc', labelEn: 'Discrete Scrolling', kind: 'toggle', defaultValue: 'false' },
  { key: 'autoJump', category: 'controls', labelVi: 'Tự động nhảy', labelEn: 'Auto-Jump', kind: 'toggle', defaultValue: 'false' },
  { key: 'toggleCrouch', category: 'controls', labelVi: 'Bật/tắt ngồi (Sneak)', labelEn: 'Toggle Sneak', kind: 'toggle', defaultValue: 'false' },
  { key: 'toggleSprint', category: 'controls', labelVi: 'Bật/tắt chạy (Sprint)', labelEn: 'Toggle Sprint', kind: 'toggle', defaultValue: 'false' },

  // Chat
  {
    key: 'chatVisibility',
    category: 'chat',
    labelVi: 'Hiển thị Chat',
    labelEn: 'Chat Visibility',
    kind: 'segmented',
    defaultValue: '0',
    choices: [
      { value: '0', labelVi: 'Hiện', labelEn: 'Shown' },
      { value: '1', labelVi: 'Chỉ lệnh', labelEn: 'Commands' },
      { value: '2', labelVi: 'Ẩn', labelEn: 'Hidden' },
    ],
  },
  { key: 'chatColors', category: 'chat', labelVi: 'Màu sắc chữ Chat', labelEn: 'Colors', kind: 'toggle', defaultValue: 'true' },
  { key: 'chatLinks', category: 'chat', labelVi: 'Liên kết trong Chat', labelEn: 'Web Links', kind: 'toggle', defaultValue: 'true' },
  { key: 'chatOpacity', category: 'chat', labelVi: 'Độ rõ chữ Chat', labelEn: 'Chat Text Opacity', kind: 'slider', min: 0, max: 1, step: 0.05, defaultValue: '1.0', format: pct },
  { key: 'chatScale', category: 'chat', labelVi: 'Kích thước Chat', labelEn: 'Scale', kind: 'slider', min: 0.1, max: 1, step: 0.05, defaultValue: '1.0', format: pct },

  // Audio
  { key: 'soundCategory_master', category: 'audio', labelVi: 'Âm lượng tổng', labelEn: 'Master Volume', kind: 'slider', min: 0, max: 1, step: 0.02, defaultValue: '1.0', format: pct },
  { key: 'soundCategory_music', category: 'audio', labelVi: 'Nhạc nền', labelEn: 'Music', kind: 'slider', min: 0, max: 1, step: 0.02, defaultValue: '1.0', format: pct },
  { key: 'soundCategory_record', category: 'audio', labelVi: 'Đĩa nhạc (Jukebox)', labelEn: 'Jukebox/Note Blocks', kind: 'slider', min: 0, max: 1, step: 0.02, defaultValue: '1.0', format: pct },
  { key: 'soundCategory_weather', category: 'audio', labelVi: 'Thời tiết', labelEn: 'Weather', kind: 'slider', min: 0, max: 1, step: 0.02, defaultValue: '1.0', format: pct },
  { key: 'soundCategory_block', category: 'audio', labelVi: 'Khối (Blocks)', labelEn: 'Blocks', kind: 'slider', min: 0, max: 1, step: 0.02, defaultValue: '1.0', format: pct },
  { key: 'soundCategory_hostile', category: 'audio', labelVi: 'Quái vật', labelEn: 'Hostile Creatures', kind: 'slider', min: 0, max: 1, step: 0.02, defaultValue: '1.0', format: pct },
  { key: 'soundCategory_neutral', category: 'audio', labelVi: 'Sinh vật thân thiện', labelEn: 'Friendly Creatures', kind: 'slider', min: 0, max: 1, step: 0.02, defaultValue: '1.0', format: pct },
  { key: 'soundCategory_player', category: 'audio', labelVi: 'Người chơi', labelEn: 'Players', kind: 'slider', min: 0, max: 1, step: 0.02, defaultValue: '1.0', format: pct },
  { key: 'soundCategory_ambient', category: 'audio', labelVi: 'Môi trường', labelEn: 'Ambient', kind: 'slider', min: 0, max: 1, step: 0.02, defaultValue: '1.0', format: pct },

  // Accessibility
  { key: 'showSubtitles', category: 'accessibility', labelVi: 'Hiển thị phụ đề', labelEn: 'Show Subtitles', kind: 'toggle', defaultValue: 'false' },
  { key: 'highContrast', category: 'accessibility', labelVi: 'Độ tương phản cao', labelEn: 'High Contrast', kind: 'toggle', defaultValue: 'false' },
  { key: 'darkMojangStudiosBackground', category: 'accessibility', labelVi: 'Nền tối khi tải game', labelEn: 'Monochrome Logo', kind: 'toggle', defaultValue: 'false' },
  { key: 'hideSplashTexts', category: 'accessibility', labelVi: 'Ẩn chữ vàng menu', labelEn: 'Hide Splash Texts', kind: 'toggle', defaultValue: 'false' },

  // Skin Customization
  {
    key: 'mainHand',
    category: 'skin',
    labelVi: 'Tay thuận',
    labelEn: 'Main Hand',
    kind: 'segmented',
    defaultValue: '"right"',
    choices: [
      { value: '"left"', labelVi: 'Trái', labelEn: 'Left' },
      { value: '"right"', labelVi: 'Phải', labelEn: 'Right' },
    ],
  },
  { key: 'modelPart_cape', category: 'skin', labelVi: 'Áo choàng (Cape)', labelEn: 'Cape', kind: 'toggle', defaultValue: 'true' },
  { key: 'modelPart_jacket', category: 'skin', labelVi: 'Áo khoác (Jacket)', labelEn: 'Jacket', kind: 'toggle', defaultValue: 'true' },
  { key: 'modelPart_left_sleeve', category: 'skin', labelVi: 'Tay áo trái', labelEn: 'Left Sleeve', kind: 'toggle', defaultValue: 'true' },
  { key: 'modelPart_right_sleeve', category: 'skin', labelVi: 'Tay áo phải', labelEn: 'Right Sleeve', kind: 'toggle', defaultValue: 'true' },
  { key: 'modelPart_left_pants_leg', category: 'skin', labelVi: 'Ống quần trái', labelEn: 'Left Pants Leg', kind: 'toggle', defaultValue: 'true' },
  { key: 'modelPart_right_pants_leg', category: 'skin', labelVi: 'Ống quần phải', labelEn: 'Right Pants Leg', kind: 'toggle', defaultValue: 'true' },
  { key: 'modelPart_hat', category: 'skin', labelVi: 'Mũ (Hat)', labelEn: 'Hat', kind: 'toggle', defaultValue: 'true' },

  // Language
  { key: 'lang', category: 'language', labelVi: 'Mã ngôn ngữ game', labelEn: 'Game Language', kind: 'text', defaultValue: 'en_us' },
  { key: 'forceUnicodeFont', category: 'language', labelVi: 'Bắt buộc font Unicode', labelEn: 'Force Unicode Font', kind: 'toggle', defaultValue: 'false' },
];

const KNOWN_KEY_SET = new Set(KNOWN_OPTIONS.map((o) => o.key));

function humanizeKey(key: string): string {
  const clean = key
    .replace(/^key_key\./, '')
    .replace(/^key_/, '')
    .replace(/^soundCategory_/, '')
    .replace(/^modelPart_/, '')
    .replace(/[._]/g, ' ');
  return clean.replace(/\b\w/g, (c) => c.toUpperCase());
}

function classifyDynamicKey(key: string): OptionCategoryId {
  if (key.startsWith('key_')) return 'keybinds';
  if (key.startsWith('soundCategory_')) return 'audio';
  if (key.startsWith('modelPart_')) return 'skin';
  if (key.startsWith('chat')) return 'chat';
  if (key.includes('narrator') || key.includes('Subtitle') || key.includes('Contrast')) return 'accessibility';
  if (key.startsWith('lang')) return 'language';
  return 'other';
}

export interface InstanceOptionsEditorProps {
  instance: InstanceConfig;
  allInstances: InstanceConfig[];
  mcOptions: MinecraftOptionsSummary | null;
  language: 'vi' | 'en';
  onOptionsUpdated: (next: MinecraftOptionsSummary) => void;
  onNotify: (msg: { type: 'ok' | 'err'; text: string }) => void;
}

export const InstanceOptionsEditor: React.FC<InstanceOptionsEditorProps> = ({
  instance,
  allInstances,
  mcOptions,
  language,
  onOptionsUpdated,
  onNotify,
}) => {
  const vi = language === 'vi';
  const [category, setCategory] = useState<OptionCategoryId>('video');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [keybindSourceId, setKeybindSourceId] = useState('');

  useEffect(() => {
    const base: Record<string, string> = { ...(mcOptions?.raw_entries ?? {}) };
    if (mcOptions) {
      if (base.fov === undefined) base.fov = ((mcOptions.fov - 70) / 40).toFixed(4);
      if (base.gamma === undefined) base.gamma = String(mcOptions.gamma);
      if (base.renderDistance === undefined) base.renderDistance = String(mcOptions.render_distance);
      if (base.simulationDistance === undefined) base.simulationDistance = String(mcOptions.simulation_distance);
      if (base.maxFps === undefined) base.maxFps = String(mcOptions.max_fps);
      if (base.guiScale === undefined) base.guiScale = String(mcOptions.gui_scale);
      if (base.enableVsync === undefined) base.enableVsync = mcOptions.vsync ? 'true' : 'false';
      if (base.soundCategory_master === undefined) base.soundCategory_master = String(mcOptions.master_volume);
    }
    setDraft(base);
    setDirtyKeys(new Set());
  }, [mcOptions, instance.id]);

  const allItems = useMemo<OptionDef[]>(() => {
    const dynamic: OptionDef[] = Object.keys(draft)
      .filter((k) => !KNOWN_KEY_SET.has(k))
      .sort((a, b) => a.localeCompare(b))
      .map((key) => {
        const val = draft[key] ?? '';
        const isBool = val === 'true' || val === 'false';
        const isSound = key.startsWith('soundCategory_');
        return {
          key,
          category: classifyDynamicKey(key),
          labelVi: humanizeKey(key),
          labelEn: humanizeKey(key),
          kind: isSound ? 'slider' : isBool ? 'toggle' : 'text',
          min: isSound ? 0 : undefined,
          max: isSound ? 1 : undefined,
          step: isSound ? 0.02 : undefined,
          defaultValue: val,
          format: isSound ? pct : undefined,
        };
      });
    return [...KNOWN_OPTIONS, ...dynamic];
  }, [draft]);

  const categoryCounts = useMemo(() => {
    const counts = {} as Record<OptionCategoryId, number>;
    for (const c of CATEGORIES) counts[c.id] = 0;
    for (const item of allItems) counts[item.category] += 1;
    return counts;
  }, [allItems]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      return allItems.filter(
        (it) =>
          it.key.toLowerCase().includes(q) ||
          it.labelEn.toLowerCase().includes(q) ||
          it.labelVi.toLowerCase().includes(q),
      );
    }
    return allItems.filter((it) => it.category === category);
  }, [allItems, category, search]);

  const setVal = (key: string, nextVal: string) => {
    setDraft((prev) => ({ ...prev, [key]: nextVal }));
    setDirtyKeys((prev) => {
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  const handleSave = async () => {
    if (dirtyKeys.size === 0) return;
    setSaving(true);
    try {
      const patch: Record<string, string> = {};
      dirtyKeys.forEach((k) => {
        patch[k] = draft[k] ?? '';
      });
      const updated = await tauriClient.writeInstanceOptionsEntries(instance.id, patch);
      onOptionsUpdated(updated);
      setDirtyKeys(new Set());
      onNotify({
        type: 'ok',
        text: vi
          ? `Đã lưu ${Object.keys(patch).length} tùy chọn vào options.txt!`
          : `Saved ${Object.keys(patch).length} options to options.txt!`,
      });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleRevert = async () => {
    if (dirtyKeys.size > 0) {
      setDraft({ ...(mcOptions?.raw_entries ?? {}) });
      setDirtyKeys(new Set());
      return;
    }
    if (mcOptions?.has_backup) {
      try {
        const restored = await tauriClient.restoreInstanceOptionsBackup(instance.id, 'original');
        onOptionsUpdated(restored);
        onNotify({
          type: 'ok',
          text: vi ? 'Đã khôi phục options.txt gốc!' : 'Restored original options.txt!',
        });
      } catch (err) {
        onNotify({ type: 'err', text: err instanceof Error ? err.message : String(err) });
      }
    }
  };

  const applyPreset = async (preset: PerfPresetId, label: string) => {
    try {
      const updated = await tauriClient.applyInstanceOptionsPreset(instance.id, preset);
      onOptionsUpdated(updated);
      onNotify({
        type: 'ok',
        text: vi
          ? `Đã áp dụng preset "${label}" (đã sao lưu gốc, giữ nguyên Keybinds/FOV).`
          : `Applied "${label}" preset (backed up original, kept Keybinds/FOV).`,
      });
    } catch (err) {
      onNotify({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  if (!mcOptions) {
    return (
      <div className="py-12 text-center text-xs" style={{ color: 'var(--ui-text-muted)' }}>
        <SlidersHorizontal className="h-6 w-6 mx-auto mb-2 opacity-50" />
        {vi ? 'Đang đọc options.txt...' : 'Loading options.txt...'}
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-3">
      {/* Top Search + Revert + Save Bar */}
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <div className="flex-1 min-w-[200px]">
          <QuestSearchInput
            value={search}
            onChange={setSearch}
            placeholder={
              vi
                ? `Tìm trong ${allItems.length} tùy chọn...`
                : `Search ${allItems.length} options...`
            }
            shortcutHint=""
          />
        </div>
        <TactileButton
          variant="secondary"
          size="md"
          disabled={dirtyKeys.size === 0 && !mcOptions.has_backup}
          icon={<RotateCcw className="h-3.5 w-3.5" />}
          onClick={handleRevert}
        >
          {dirtyKeys.size > 0
            ? vi
              ? 'Hoàn tác'
              : 'Revert'
            : vi
              ? 'Khôi phục gốc'
              : 'Restore'}
        </TactileButton>
        <TactileButton
          variant="primary"
          size="md"
          loading={saving}
          disabled={dirtyKeys.size === 0}
          icon={<Save className="h-3.5 w-3.5" />}
          onClick={handleSave}
        >
          {dirtyKeys.size > 0
            ? `${vi ? 'Lưu' : 'Save'} (${dirtyKeys.size})`
            : vi
              ? 'Lưu'
              : 'Save'}
        </TactileButton>
      </div>

      {/* Main 2-Column Options Layout */}
      <div className="flex flex-1 min-h-0 gap-3 overflow-hidden">
        {/* Left Category Rail */}
        <nav
          className="w-[164px] xl:w-[184px] shrink-0 rounded-xl p-1.5 flex flex-col gap-0.5 overflow-y-auto"
          style={{
            background: 'var(--ui-bg-elevated)',
            border: '1px solid var(--ui-border-color)',
          }}
        >
          {CATEGORIES.map((cat) => {
            const active = !search.trim() && category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategory(cat.id);
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
                style={{
                  background: active ? 'var(--ui-bg-hover)' : 'transparent',
                  color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
                }}
              >
                <span className="truncate">{vi ? cat.labelVi : cat.labelEn}</span>
                <span
                  className="font-mono-tech text-[10px] shrink-0"
                  style={{ color: active ? 'var(--ui-accent)' : 'var(--ui-text-muted)' }}
                >
                  {categoryCounts[cat.id]}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Right Scrollable Options Rows */}
        <div
          className="flex-1 min-w-0 min-h-0 overflow-y-auto rounded-xl px-4 py-2 flex flex-col"
          style={{
            background: 'var(--ui-bg-elevated)',
            border: '1px solid var(--ui-border-color)',
          }}
        >
          {/* Quick FPS Presets + Keybind Copy inside Video / Key Binds */}
          {!search.trim() && category === 'video' && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 py-2.5 mb-1 border-b"
              style={{ borderColor: 'var(--ui-border-color)' }}
            >
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--ui-text-secondary)' }}>
                <Zap className="h-3.5 w-3.5" style={{ color: 'var(--ui-accent)' }} />
                {vi ? 'Tối ưu nhanh FPS:' : 'Quick FPS Presets:'}
              </span>
              <div className="flex items-center gap-1.5">
                {(['Potato', 'Balanced', 'CompetitivePvp'] as PerfPresetId[]).map((pid) => {
                  const lbl = pid === 'CompetitivePvp' ? 'PvP' : pid;
                  return (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => applyPreset(pid, lbl)}
                      className="rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
                      style={{
                        background: 'var(--ui-bg-surface)',
                        color: 'var(--ui-text-primary)',
                        border: '1px solid var(--ui-border-color)',
                      }}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!search.trim() && category === 'keybinds' && allInstances.length > 1 && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 py-2.5 mb-1 border-b"
              style={{ borderColor: 'var(--ui-border-color)' }}
            >
              <span className="text-xs font-medium" style={{ color: 'var(--ui-text-secondary)' }}>
                {vi ? 'Sao chép toàn bộ phím tắt từ hồ sơ khác:' : 'Copy all keybinds from another profile:'}
              </span>
              <div className="flex items-center gap-2">
                <UiverseSelect
                  ariaLabel="Keybind source"
                  value={keybindSourceId}
                  onChange={setKeybindSourceId}
                  placeholder={vi ? '-- Chọn nguồn --' : '-- Source --'}
                  options={allInstances
                    .filter((i) => i.id !== instance.id)
                    .map((i) => ({ value: i.id, label: i.name }))}
                  className="min-w-[150px]"
                />
                <TactileButton
                  variant="secondary"
                  size="sm"
                  disabled={!keybindSourceId}
                  onClick={async () => {
                    try {
                      const count = await tauriClient.copyInstanceKeybinds(keybindSourceId, instance.id);
                      const refreshed = await tauriClient.readInstanceOptions(instance.id);
                      onOptionsUpdated(refreshed);
                      onNotify({
                        type: 'ok',
                        text: vi ? `Đã chép ${count} phím tắt!` : `Copied ${count} keybinds!`,
                      });
                    } catch (err) {
                      onNotify({ type: 'err', text: err instanceof Error ? err.message : String(err) });
                    }
                  }}
                >
                  {vi ? 'Chép' : 'Copy'}
                </TactileButton>
              </div>
            </div>
          )}

          {visibleItems.length === 0 ? (
            <div className="py-14 text-center text-xs" style={{ color: 'var(--ui-text-muted)' }}>
              {search.trim()
                ? vi
                  ? 'Không tìm thấy tùy chọn phù hợp.'
                  : 'No matching options found.'
                : vi
                  ? 'Chưa có khóa options.txt nào trong nhóm này (hãy mở game ít nhất 1 lần).'
                  : 'No options.txt entries in this category yet (launch the game once to populate).'}
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-[var(--ui-border-color)]">
              {visibleItems.map((opt) => {
                const rawVal = draft[opt.key] ?? opt.defaultValue;
                const isDirty = dirtyKeys.has(opt.key);
                const sliderNum = opt.toSlider ? opt.toSlider(rawVal) : parseFloat(rawVal) || 0;
                const displayText = opt.format ? opt.format(rawVal) : rawVal.replace(/^"|"$/g, '');

                return (
                  <div
                    key={opt.key}
                    className="flex items-center justify-between gap-4 py-3 min-h-[54px]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[13px] font-semibold leading-tight" style={{ color: 'var(--ui-text-primary)' }}>
                        <span className="truncate">{vi ? opt.labelVi : opt.labelEn}</span>
                        {isDirty && (
                          <span
                            className="h-1.5 w-1.5 rounded-full shrink-0"
                            style={{ background: 'var(--ui-accent)' }}
                          />
                        )}
                      </div>
                      <div className="font-mono-tech text-[10.5px] mt-0.5 truncate" style={{ color: 'var(--ui-text-muted)' }}>
                        {opt.key}
                      </div>
                    </div>

                    <div className="shrink-0 flex items-center justify-end gap-3">
                      {opt.kind === 'toggle' && (
                        <UiverseToggle
                          checked={rawVal.toLowerCase() === 'true'}
                          onChange={(checked) => setVal(opt.key, checked ? 'true' : 'false')}
                        />
                      )}

                      {opt.kind === 'slider' && (
                        <div className="flex items-center gap-3">
                          <input
                            type="range"
                            min={opt.min ?? 0}
                            max={opt.max ?? 100}
                            step={opt.step ?? 1}
                            value={Math.min(opt.max ?? 100, Math.max(opt.min ?? 0, sliderNum))}
                            onChange={(e) => {
                              const n = Number(e.target.value);
                              setVal(opt.key, opt.fromSlider ? opt.fromSlider(n) : String(n));
                            }}
                            className="ui-slider w-[150px] sm:w-[200px] xl:w-[240px]"
                          />
                          <span
                            className="font-mono-tech text-xs font-semibold w-[64px] text-right tabular-nums"
                            style={{ color: 'var(--ui-text-primary)' }}
                          >
                            {displayText}
                          </span>
                        </div>
                      )}

                      {opt.kind === 'segmented' && opt.choices && (
                        <div
                          className="inline-flex items-center gap-0.5 rounded-lg p-0.5"
                          style={{
                            background: 'var(--ui-bg-surface)',
                            border: '1px solid var(--ui-border-color)',
                          }}
                        >
                          {opt.choices.map((ch) => {
                            const active =
                              rawVal === ch.value ||
                              rawVal.replace(/^"|"$/g, '') === ch.value.replace(/^"|"$/g, '');
                            return (
                              <button
                                key={ch.value}
                                type="button"
                                onClick={() => setVal(opt.key, ch.value)}
                                className="rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors"
                                style={{
                                  background: active ? 'var(--ui-bg-hover)' : 'transparent',
                                  color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-muted)',
                                }}
                              >
                                {vi ? ch.labelVi : ch.labelEn}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {opt.kind === 'text' && (
                        <input
                          type="text"
                          value={rawVal}
                          onChange={(e) => setVal(opt.key, e.target.value)}
                          className="ui-input h-8 w-[170px] sm:w-[210px] text-xs font-mono-tech"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
