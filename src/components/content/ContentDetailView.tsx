import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2,
  ExternalLink,
  FileArchive,
  Heart,
  Image as ImageIcon,
  Layers,
  Loader2,
  MessageSquare,
  Monitor,
  Plus,
  Scale,
  ShieldAlert,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { AetheriumIcon } from '../common/AetheriumIcon';
import { tauriClient } from '../../services/tauriClient';
import type {
  ContentItem,
  ContentProjectDetails,
  ContentProjectVersion,
  InstalledModFile,
  InstanceConfig,
} from '../../types';
import {
  TactileButton,
  UiverseBadge,
  UiverseCard,
  UiverseSelect,
} from '../common/UiverseComponents';

export interface ContentDetailViewProps {
  item: ContentItem;
  language: 'vi' | 'en';
  instances: InstanceConfig[];
  targetInstance: InstanceConfig | null;
  onChangeTargetInstance: (id: string) => void;
  modpackMode: 'new' | 'existing';
  onChangeModpackMode: (mode: 'new' | 'existing') => void;
  installedMods: InstalledModFile[];
  installingVersionId: string | null;
  statusBanner?: {
    type: 'ok' | 'info' | 'err';
    text: string;
    instanceId?: string;
  } | null;
  onDismissBanner: () => void;
  onOpenInstance: (instanceId: string) => void;
  onBack: () => void;
  onInstallVersion: (
    item: ContentItem,
    version?: ContentProjectVersion,
  ) => Promise<void>;
  categoryLabelMap: Map<string, string>;
}

type DetailTab = 'description' | 'versions' | 'gallery';

function formatCompactCount(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function formatDate(iso?: string | null, lang: 'vi' | 'en' = 'vi'): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function buildProjectPageUrl(
  source: string,
  projectType: string,
  slug: string,
): string {
  if (source === 'CurseForge') {
    const segment =
      projectType === 'modpack'
        ? 'modpacks'
        : projectType === 'resourcepack'
          ? 'texture-packs'
          : projectType === 'shader'
            ? 'shaders'
            : 'mc-mods';
    return `https://www.curseforge.com/minecraft/${segment}/${encodeURIComponent(slug)}`;
  }
  return `https://modrinth.com/${encodeURIComponent(projectType)}/${encodeURIComponent(slug)}`;
}

function isSafeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function decodeBasicHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

function normalizeBodyHtmlToMarkdown(raw: string): string {
  const cleaned = raw
    .replace(/\r\n/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<hr\s*\/?>/gi, '\n---\n')
    .replace(/<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
    .replace(/<img[^>]+src=["'](https?:\/\/[^"']+)["'][^>]*alt=["']([^"']*)["'][^>]*\/?>/gi, '![$2]($1)')
    .replace(/<img[^>]+src=["'](https?:\/\/[^"']+)["'][^>]*\/?>/gi, '![image]($1)')
    .replace(/<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl, text) => `${'#'.repeat(Number(lvl))} ${text}\n`)
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n')
    .replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<\/?(p|div|span|center|ul|ol|details|summary|blockquote|table|thead|tbody|tr|td|th)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeBasicHtmlEntities(cleaned);
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const tokenRegex =
    /(\[!\[([^\]]*)\]\(([^)]+)\)\]\(([^)]+)\)|!\[([^\]]*)\]\(([^)]+)\)|\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    if (match[1].startsWith('[![') && match[3] && match[4]) {
      const safeImg = isSafeHttpUrl(match[3]);
      const safeHref = isSafeHttpUrl(match[4]);
      if (safeImg && safeHref) {
        parts.push(
          <button
            key={`badgelink-${keyIdx++}`}
            type="button"
            onClick={() => {
              void tauriClient.openExternalUrl(safeHref).catch(() => {});
            }}
            className="inline-block mr-1.5 my-1 cursor-pointer hover:opacity-85"
            title={match[2] || safeHref}
          >
            <img
              src={safeImg}
              alt={match[2] || 'Badge'}
              className="max-h-10 object-contain"
              loading="lazy"
            />
          </button>,
        );
      } else if (safeImg) {
        parts.push(
          <img
            key={`img-${keyIdx++}`}
            src={safeImg}
            alt={match[2] || 'Project image'}
            className="inline-block max-w-full max-h-96 my-2 object-contain"
            loading="lazy"
          />,
        );
      }
    } else if (match[1].startsWith('![') && match[6]) {
      const safeImg = isSafeHttpUrl(match[6]);
      if (safeImg) {
        parts.push(
          <img
            key={`img-${keyIdx++}`}
            src={safeImg}
            alt={match[5] || 'Project image'}
            className="inline-block max-w-full max-h-96 my-2 object-contain"
            style={{
              borderRadius: 'var(--ui-radius-control)',
              border: '1px solid var(--ui-border-color)',
            }}
            loading="lazy"
          />,
        );
      }
    } else if (match[7] && match[8]) {
      const safeLink = isSafeHttpUrl(match[8]);
      if (safeLink) {
        parts.push(
          <button
            key={`lnk-${keyIdx++}`}
            type="button"
            onClick={() => {
              void tauriClient.openExternalUrl(safeLink).catch(() => {});
            }}
            className="underline font-medium inline items-center gap-1 hover:opacity-80 cursor-pointer text-left"
            style={{ color: 'var(--ui-accent)' }}
          >
            {match[7]}
          </button>,
        );
      } else {
        parts.push(match[7]);
      }
    } else if (match[9]) {
      parts.push(
        <code
          key={`code-${keyIdx++}`}
          className="font-mono-tech text-[11px] px-1.5 py-0.5"
          style={{
            background: 'var(--ui-bg-elevated)',
            border: '1px solid var(--ui-border-color)',
            borderRadius: 'var(--ui-radius-control)',
            color: 'var(--ui-accent)',
          }}
        >
          {match[9]}
        </code>,
      );
    } else if (match[10]) {
      parts.push(
        <strong key={`b-${keyIdx++}`} className="font-bold" style={{ color: 'var(--ui-text-primary)' }}>
          {match[10]}
        </strong>,
      );
    } else if (match[11]) {
      parts.push(
        <em key={`i-${keyIdx++}`} className="italic">
          {match[11]}
        </em>,
      );
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

const SafeMarkdownRenderer: React.FC<{ content: string }> = ({ content }) => {
  const blocks = useMemo(() => {
    const cleaned = normalizeBodyHtmlToMarkdown(content);
    const lines = cleaned.split('\n');
    const out: React.ReactNode[] = [];
    let i = 0;
    let key = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      if (trimmed.startsWith('```')) {
        const codeLines: string[] = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        i++;
        out.push(
          <pre
            key={`pre-${key++}`}
            className="ui-panel p-3 font-mono-tech text-xs overflow-x-auto my-2"
            style={{ borderRadius: 'var(--ui-radius-control)' }}
          >
            <code>{codeLines.join('\n')}</code>
          </pre>,
        );
        continue;
      }

      if (/^---+$/.test(trimmed)) {
        out.push(
          <hr
            key={`hr-${key++}`}
            className="my-3"
            style={{ borderColor: 'var(--ui-border-color)' }}
          />,
        );
        i++;
        continue;
      }

      const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const sizeCls =
          level === 1
            ? 'text-base font-bold mt-4 mb-1.5'
            : level === 2
              ? 'text-sm font-bold mt-3.5 mb-1'
              : 'text-xs font-bold uppercase tracking-wide mt-3 mb-1';
        out.push(
          <h3
            key={`h-${key++}`}
            className={sizeCls}
            style={{
              fontFamily: 'var(--ui-font-display)',
              color: 'var(--ui-text-primary)',
            }}
          >
            {renderInlineMarkdown(headingMatch[2])}
          </h3>,
        );
        i++;
        continue;
      }

      if (trimmed.startsWith('>')) {
        const quoteLines: string[] = [];
        while (i < lines.length && lines[i].trim().startsWith('>')) {
          quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
          i++;
        }
        out.push(
          <blockquote
            key={`bq-${key++}`}
            className="pl-3 py-1 my-2 text-xs italic"
            style={{
              borderLeft: '3px solid var(--ui-accent)',
              color: 'var(--ui-text-secondary)',
            }}
          >
            {renderInlineMarkdown(quoteLines.join(' '))}
          </blockquote>,
        );
        continue;
      }

      if (/^[-*+]\s+/.test(trimmed)) {
        const items: string[] = [];
        while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
          i++;
        }
        out.push(
          <ul key={`ul-${key++}`} className="list-disc pl-5 my-1.5 flex flex-col gap-1 text-xs">
            {items.map((it, idx) => (
              <li key={idx} style={{ color: 'var(--ui-text-secondary)' }}>
                {renderInlineMarkdown(it)}
              </li>
            ))}
          </ul>,
        );
        continue;
      }

      const paraLines: string[] = [trimmed];
      i++;
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !lines[i].trim().startsWith('#') &&
        !lines[i].trim().startsWith('```') &&
        !lines[i].trim().startsWith('>') &&
        !/^[-*+]\s+/.test(lines[i].trim()) &&
        !/^---+$/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i].trim());
        i++;
      }
      out.push(
        <p
          key={`p-${key++}`}
          className="text-xs sm:text-[13px] leading-relaxed my-1.5 break-words"
          style={{ color: 'var(--ui-text-secondary)' }}
        >
          {renderInlineMarkdown(paraLines.join(' '))}
        </p>,
      );
    }

    return out;
  }, [content]);

  return <div className="flex flex-col gap-1 min-w-0">{blocks}</div>;
};

export const ContentDetailView: React.FC<ContentDetailViewProps> = ({
  item,
  language,
  instances,
  targetInstance,
  onChangeTargetInstance,
  modpackMode,
  onChangeModpackMode,
  installedMods,
  installingVersionId,
  statusBanner,
  onDismissBanner,
  onOpenInstance,
  onBack,
  onInstallVersion,
  categoryLabelMap,
}) => {
  const [activeTab, setActiveTab] = useState<DetailTab>('description');
  const [details, setDetails] = useState<ContentProjectDetails | null>(null);
  const [versions, setVersions] = useState<ContentProjectVersion[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(true);
  const [loadingVersions, setLoadingVersions] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [versionsError, setVersionsError] = useState<string | null>(null);

  // Version filtering controls
  const [verGameFilter, setVerGameFilter] = useState<string>('all');
  const [verLoaderFilter, setVerLoaderFilter] = useState<string>('all');
  const [verChannelFilter, setVerChannelFilter] = useState<string>('all');
  const [verSearch, setVerSearch] = useState('');
  const [visibleVersionLimit, setVisibleVersionLimit] = useState(30);
  const [expandedChangelogId, setExpandedChangelogId] = useState<string | null>(
    null,
  );
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [lightboxLoaded, setLightboxLoaded] = useState(false);
  const [lightboxUseFallback, setLightboxUseFallback] = useState(false);

  const isModpack = item.project_type.toLowerCase() === 'modpack';

  useEffect(() => {
    setVisibleVersionLimit(30);
  }, [verGameFilter, verLoaderFilter, verChannelFilter, verSearch]);

  useEffect(() => {
    let active = true;
    setLoadingDetails(true);
    setLoadingVersions(true);
    setLoadError(null);
    setVersionsError(null);
    setVerGameFilter('all');
    setVerLoaderFilter('all');
    setVerChannelFilter('all');
    setVerSearch('');
    setVisibleVersionLimit(30);
    setExpandedChangelogId(null);
    setLightboxIndex(null);

    tauriClient
      .getContentProjectDetails(item.id, item)
      .then((res) => {
        if (active) setDetails(res);
      })
      .catch((err) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (active) setLoadingDetails(false);
      });

    tauriClient
      .listContentProjectVersions(item.id, item)
      .then((list) => {
        if (active) setVersions(list);
      })
      .catch((err) => {
        if (active) {
          setVersions([]);
          setVersionsError(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (active) setLoadingVersions(false);
      });

    return () => {
      active = false;
    };
  }, [item]);

  const availableGameVersions = useMemo(() => {
    const set = new Set<string>();
    for (const v of versions) {
      for (const gv of v.game_versions) set.add(gv);
    }
    return Array.from(set);
  }, [versions]);

  const availableLoaders = useMemo(() => {
    const set = new Set<string>();
    for (const v of versions) {
      for (const l of v.loaders) set.add(l.toLowerCase());
    }
    return Array.from(set);
  }, [versions]);

  const filteredVersions = useMemo(() => {
    const q = verSearch.trim().toLowerCase();
    return versions.filter((v) => {
      if (verGameFilter !== 'all' && !v.game_versions.includes(verGameFilter)) {
        return false;
      }
      if (
        verLoaderFilter !== 'all' &&
        !v.loaders.some((l) => l.toLowerCase() === verLoaderFilter)
      ) {
        return false;
      }
      if (
        verChannelFilter !== 'all' &&
        v.version_type.toLowerCase() !== verChannelFilter
      ) {
        return false;
      }
      if (q) {
        const primary = v.files.find((f) => f.primary) ?? v.files[0];
        const hay =
          `${v.name} ${v.version_number} ${primary?.filename ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [versions, verGameFilter, verLoaderFilter, verChannelFilter, verSearch]);

  const recommendedVersion = useMemo(() => {
    if (versions.length === 0) return undefined;
    const sorted = versions
      .map((v, idx) => {
        const ts = Date.parse(v.date_published || '');
        return { v, idx, ts: Number.isFinite(ts) ? ts : 0 };
      })
      .sort((a, b) => b.ts - a.ts || a.idx - b.idx)
      .map((entry) => entry.v);

    const pickNewestByChannel = (list: ContentProjectVersion[]) =>
      list.find((v) => v.version_type.toLowerCase() === 'release') ??
      list.find((v) => v.version_type.toLowerCase() === 'beta') ??
      list[0];

    if (targetInstance && !isModpack) {
      const targetMc = targetInstance.mc_version;
      const targetLdr = targetInstance.loader.toLowerCase();
      const matching = sorted.filter(
        (v) =>
          v.game_versions.includes(targetMc) &&
          (targetLdr === 'vanilla' ||
            v.loaders.length === 0 ||
            v.loaders.some((l) => l.toLowerCase() === targetLdr)),
      );
      if (matching.length > 0) return pickNewestByChannel(matching);
    }
    return pickNewestByChannel(sorted);
  }, [versions, targetInstance, isModpack]);

  const projectTitle = details?.title ?? item.title;
  const projectIcon = details?.icon_url ?? item.icon_url;
  const projectDownloads = details?.downloads ?? item.downloads;
  const projectFollowers = details?.followers ?? item.follows ?? 0;
  const projectLoaders =
    details && details.loaders.length > 0 ? details.loaders : item.loaders ?? [];
  const projectCategories =
    details && details.categories.length > 0
      ? details.categories
      : item.categories;
  const projectClient = details?.client_side ?? item.client_side;
  const projectServer = details?.server_side ?? item.server_side;
  const galleryImages = details?.gallery ?? [];
  const validGalleryImages = useMemo(() => {
    return galleryImages
      .map((img) => {
        const thumbUrl = isSafeHttpUrl(img.url);
        if (!thumbUrl) return null;
        const rawUrl = isSafeHttpUrl(img.raw_url);
        return {
          thumbUrl,
          fullUrl: rawUrl || thumbUrl,
          title: img.title,
          description: img.description,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [galleryImages]);

  useEffect(() => {
    if (lightboxIndex === null || validGalleryImages.length === 0) return;
    const total = validGalleryImages.length;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setLightboxIndex(null);
      } else if (e.key === 'ArrowLeft' && total > 1) {
        e.preventDefault();
        setLightboxLoaded(false);
        setLightboxUseFallback(false);
        setLightboxIndex((prev) => (prev === null ? 0 : (prev - 1 + total) % total));
      } else if (e.key === 'ArrowRight' && total > 1) {
        e.preventDefault();
        setLightboxLoaded(false);
        setLightboxUseFallback(false);
        setLightboxIndex((prev) => (prev === null ? 0 : (prev + 1) % total));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, validGalleryImages.length]);

  const isFileInstalled = (filename?: string): boolean => {
    if (!filename || isModpack) return false;
    return installedMods.some(
      (m) => m.file_name.toLowerCase() === filename.toLowerCase(),
    );
  };

  const applyInstanceMatchFilter = () => {
    if (!targetInstance) return;
    if (availableGameVersions.includes(targetInstance.mc_version)) {
      setVerGameFilter(targetInstance.mc_version);
    }
    const ldrLower = targetInstance.loader.toLowerCase();
    if (availableLoaders.includes(ldrLower)) {
      setVerLoaderFilter(ldrLower);
    }
  };

  const channelTone = (
    vt: string,
  ): 'success' | 'warning' | 'danger' | 'neutral' => {
    switch (vt.toLowerCase()) {
      case 'release':
        return 'success';
      case 'beta':
        return 'warning';
      case 'alpha':
        return 'danger';
      default:
        return 'neutral';
    }
  };

  const projectLinks = [
    {
      label: item.source === 'CurseForge' ? 'CurseForge' : 'Modrinth',
      url: buildProjectPageUrl(
        item.source,
        details?.project_type ?? item.project_type,
        details?.slug ?? item.slug,
      ),
      icon: <ExternalLink className="h-3.5 w-3.5" />,
    },
    ...(isSafeHttpUrl(details?.source_url)
      ? [
          {
            label: language === 'vi' ? 'Mã nguồn' : 'Source',
            url: details!.source_url!,
            icon: <Code2 className="h-3.5 w-3.5" />,
          },
        ]
      : []),
    ...(isSafeHttpUrl(details?.issues_url)
      ? [
          {
            label: language === 'vi' ? 'Báo lỗi (Issues)' : 'Issues',
            url: details!.issues_url!,
            icon: <ShieldAlert className="h-3.5 w-3.5" />,
          },
        ]
      : []),
    ...(isSafeHttpUrl(details?.wiki_url)
      ? [
          {
            label: 'Wiki',
            url: details!.wiki_url!,
            icon: <Layers className="h-3.5 w-3.5" />,
          },
        ]
      : []),
    ...(isSafeHttpUrl(details?.discord_url)
      ? [
          {
            label: 'Discord',
            url: details!.discord_url!,
            icon: <MessageSquare className="h-3.5 w-3.5" />,
          },
        ]
      : []),
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto pr-1 min-w-0">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TactileButton
          variant="secondary"
          size="sm"
          onClick={onBack}
          icon={<ArrowLeft className="h-3.5 w-3.5" />}
        >
          {language === 'vi' ? 'Quay lại Danh sách' : 'Back to Browse'}
        </TactileButton>

        <div className="flex flex-wrap items-center gap-2">
          {isModpack && (
            <div className="flex items-center gap-1.5">
              <TactileButton
                variant={modpackMode === 'new' ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => onChangeModpackMode('new')}
                icon={<Plus className="h-3.5 w-3.5" />}
              >
                {language === 'vi' ? 'Tạo Instance mới' : 'New Instance'}
              </TactileButton>
              <TactileButton
                variant={modpackMode === 'existing' ? 'primary' : 'secondary'}
                size="sm"
                disabled={instances.length === 0}
                onClick={() => onChangeModpackMode('existing')}
              >
                {language === 'vi' ? 'Instance có sẵn' : 'Existing'}
              </TactileButton>
            </div>
          )}

          {(!isModpack || modpackMode === 'existing') && instances.length > 0 && (
            <div className="flex items-center gap-2 w-full sm:w-auto sm:min-w-[200px]">
              <UiverseSelect
                ariaLabel="Target Instance Detail"
                value={targetInstance?.id ?? ''}
                onChange={onChangeTargetInstance}
                options={instances.map((inst) => ({
                  value: inst.id,
                  label: `${inst.name} (${inst.mc_version})`,
                }))}
                className="w-full sm:w-auto sm:min-w-[190px]"
              />
            </div>
          )}
        </div>
      </div>

      {/* Status Banner */}
      {statusBanner && (
        <UiverseCard
          padding="sm"
          className="flex flex-wrap items-center justify-between gap-3"
          style={{
            borderColor:
              statusBanner.type === 'err'
                ? 'var(--ui-danger)'
                : statusBanner.type === 'info'
                  ? 'var(--ui-accent)'
                  : 'var(--ui-success)',
          }}
        >
          <span className="text-xs font-medium">{statusBanner.text}</span>
          <div className="flex items-center gap-2">
            {statusBanner.instanceId && (
              <TactileButton
                variant="primary"
                size="sm"
                onClick={() => onOpenInstance(statusBanner.instanceId!)}
              >
                {language === 'vi' ? 'Mở Instance vừa cài →' : 'Open Instance →'}
              </TactileButton>
            )}
            <button
              type="button"
              onClick={onDismissBanner}
              className="text-xs font-mono-tech underline"
            >
              OK
            </button>
          </div>
        </UiverseCard>
      )}

      {/* Modrinth Project Header Card */}
      <UiverseCard padding="lg" className="flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="flex items-start gap-4 min-w-0 flex-1">
            {projectIcon ? (
              <img
                src={projectIcon}
                alt={projectTitle}
                className="h-16 w-16 sm:h-20 sm:w-20 shrink-0 object-cover"
                style={{
                  borderRadius: 'var(--ui-radius-card)',
                  border: '1px solid var(--ui-border-color)',
                  background: 'var(--ui-bg-elevated)',
                }}
              />
            ) : (
              <div
                className="flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 items-center justify-center"
                style={{
                  borderRadius: 'var(--ui-radius-card)',
                  border: '1px solid var(--ui-border-color)',
                  background: 'var(--ui-bg-elevated)',
                  color: 'var(--ui-accent)',
                }}
              >
                <Sparkles className="h-7 w-7" />
              </div>
            )}

            <div className="min-w-0 flex-1 flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-lg sm:text-xl font-bold break-words">
                  {projectTitle}
                </h1>
                <UiverseBadge tone="accent" className="uppercase text-[10px]">
                  {item.project_type}
                </UiverseBadge>
                <UiverseBadge tone="secondary">{item.source}</UiverseBadge>
              </div>

              <p
                className="text-xs sm:text-sm leading-relaxed"
                style={{ color: 'var(--ui-text-secondary)' }}
              >
                {details?.description ?? item.description}
              </p>

              <div
                className="font-mono-tech text-xs flex flex-wrap items-center gap-3 pt-1"
                style={{ color: 'var(--ui-text-muted)' }}
              >
                <span>by {item.author}</span>
                <span className="inline-flex items-center gap-1">
                  <AetheriumIcon name="download" className="h-3.5 w-3.5" />
                  {formatCompactCount(projectDownloads)}
                </span>
                {projectFollowers > 0 && (
                  <span className="inline-flex items-center gap-1">
                    <Heart className="h-3.5 w-3.5" />
                    {formatCompactCount(projectFollowers)}
                  </span>
                )}
                {details?.updated && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {formatDate(details.updated, language)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap md:flex-col items-stretch sm:items-center md:items-end gap-2 shrink-0">
            <TactileButton
              variant="primary"
              size="md"
              loading={
                installingVersionId === (recommendedVersion?.id ?? item.id)
              }
              disabled={
                isModpack
                  ? modpackMode === 'existing' && !targetInstance
                  : !targetInstance
              }
              onClick={() =>
                onInstallVersion(
                  { ...item, icon_url: item.icon_url || details?.icon_url || null },
                  recommendedVersion,
                )
              }
              icon={
                isModpack && modpackMode === 'new' ? (
                  <Plus className="h-4 w-4" />
                ) : (
                  <AetheriumIcon name="download" className="h-4 w-4" />
                )
              }
            >
              {isModpack
                ? modpackMode === 'new'
                  ? language === 'vi'
                    ? 'Tạo Instance & Tải'
                    : 'Create & Download'
                  : language === 'vi'
                    ? 'Cài Modpack'
                    : 'Install Modpack'
                : recommendedVersion
                  ? `${language === 'vi' ? 'Cài nhanh' : 'Install'} (${recommendedVersion.version_number})`
                  : language === 'vi'
                    ? 'Cài bản mới nhất'
                    : 'Install Latest'}
            </TactileButton>

            <TactileButton
              variant="secondary"
              size="sm"
              onClick={() => setActiveTab('versions')}
              icon={<Layers className="h-3.5 w-3.5" />}
            >
              {language === 'vi'
                ? `Chọn phiên bản (${versions.length})`
                : `Pick Version (${versions.length})`}
            </TactileButton>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--ui-border-color)]">
          <TactileButton
            variant={activeTab === 'description' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setActiveTab('description')}
          >
            {language === 'vi' ? 'Mô tả chi tiết' : 'Description'}
          </TactileButton>

          <TactileButton
            variant={activeTab === 'versions' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setActiveTab('versions')}
          >
            {language === 'vi'
              ? `Phiên bản (${versions.length})`
              : `Versions (${versions.length})`}
          </TactileButton>

          {galleryImages.length > 0 && (
            <TactileButton
              variant={activeTab === 'gallery' ? 'primary' : 'secondary'}
              size="sm"
              icon={<ImageIcon className="h-3.5 w-3.5" />}
              onClick={() => setActiveTab('gallery')}
            >
              {language === 'vi'
                ? `Thư viện ảnh (${galleryImages.length})`
                : `Gallery (${galleryImages.length})`}
            </TactileButton>
          )}
        </div>
      </UiverseCard>

      {/* Main Content + Right Metadata Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 8 Cols: Description / Versions / Gallery */}
        <div className="lg:col-span-8 flex flex-col gap-4 min-w-0">
          {loadError && (
            <UiverseCard padding="sm" style={{ borderColor: 'var(--ui-warning)' }}>
              <span className="text-xs" style={{ color: 'var(--ui-warning)' }}>
                {loadError}
              </span>
            </UiverseCard>
          )}

          {activeTab === 'description' && (
            <UiverseCard padding="lg" className="min-w-0">
              {loadingDetails ? (
                <div className="flex flex-col gap-3 animate-pulse py-4">
                  <div className="h-5 w-1/3 rounded bg-[var(--ui-bg-elevated)]" />
                  <div className="h-3 w-full rounded bg-[var(--ui-bg-elevated)]" />
                  <div className="h-3 w-5/6 rounded bg-[var(--ui-bg-elevated)]" />
                  <div className="h-3 w-2/3 rounded bg-[var(--ui-bg-elevated)]" />
                </div>
              ) : (
                <SafeMarkdownRenderer
                  content={details?.body || details?.description || item.description}
                />
              )}
            </UiverseCard>
          )}

          {activeTab === 'versions' && (
            <div className="flex flex-col gap-3 min-w-0">
              {/* Version Filters Bar */}
              <UiverseCard padding="md" className="flex flex-col gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
                  <input
                    id="detail-version-search"
                    name="detailVersionSearch"
                    type="text"
                    value={verSearch}
                    onChange={(e) => setVerSearch(e.target.value)}
                    placeholder={
                      language === 'vi'
                        ? 'Tìm số phiên bản, tên file...'
                        : 'Filter version number...'
                    }
                    aria-label={
                      language === 'vi' ? 'Tìm phiên bản' : 'Filter versions'
                    }
                    className="ui-input text-xs font-mono-tech"
                  />

                  <UiverseSelect
                    ariaLabel="Filter by Minecraft Version"
                    value={verGameFilter}
                    onChange={setVerGameFilter}
                    options={[
                      {
                        value: 'all',
                        label:
                          language === 'vi' ? 'Mọi phiên bản MC' : 'All MC Versions',
                      },
                      ...availableGameVersions.map((gv) => ({
                        value: gv,
                        label: `MC ${gv}`,
                      })),
                    ]}
                  />

                  <UiverseSelect
                    ariaLabel="Filter by Loader"
                    value={verLoaderFilter}
                    onChange={setVerLoaderFilter}
                    options={[
                      {
                        value: 'all',
                        label:
                          language === 'vi' ? 'Mọi trình nạp' : 'All Loaders',
                      },
                      ...availableLoaders.map((ldr) => ({
                        value: ldr,
                        label: ldr.charAt(0).toUpperCase() + ldr.slice(1),
                      })),
                    ]}
                  />

                  <UiverseSelect
                    ariaLabel="Filter by Release Channel"
                    value={verChannelFilter}
                    onChange={setVerChannelFilter}
                    options={[
                      {
                        value: 'all',
                        label: language === 'vi' ? 'Mọi kênh' : 'All Channels',
                      },
                      { value: 'release', label: 'Release' },
                      { value: 'beta', label: 'Beta' },
                      { value: 'alpha', label: 'Alpha' },
                    ]}
                  />
                </div>

                {targetInstance && !isModpack && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span style={{ color: 'var(--ui-text-muted)' }}>
                      {language === 'vi'
                        ? `Đang hiển thị ${filteredVersions.length}/${versions.length} phiên bản`
                        : `Showing ${filteredVersions.length}/${versions.length} version(s)`}
                    </span>
                    <button
                      type="button"
                      onClick={applyInstanceMatchFilter}
                      className="font-mono-tech text-xs underline cursor-pointer"
                      style={{ color: 'var(--ui-accent)' }}
                    >
                      {language === 'vi'
                        ? `Lọc khớp ${targetInstance.name} (${targetInstance.mc_version} • ${targetInstance.loader})`
                        : `Match ${targetInstance.name} (${targetInstance.mc_version} • ${targetInstance.loader})`}
                    </button>
                  </div>
                )}
              </UiverseCard>

              {/* Versions List */}
              {versionsError && (
                <UiverseCard padding="sm" style={{ borderColor: 'var(--ui-danger)' }}>
                  <span className="text-xs" style={{ color: 'var(--ui-danger)' }}>
                    {versionsError}
                  </span>
                </UiverseCard>
              )}
              {loadingVersions ? (
                <UiverseCard padding="lg" className="text-center py-10 text-xs">
                  {language === 'vi'
                    ? `Đang tải danh sách phiên bản từ ${item.source}...`
                    : `Loading versions from ${item.source}...`}
                </UiverseCard>
              ) : filteredVersions.length > 0 ? (
                <div className="flex flex-col gap-2.5">
                  {filteredVersions.slice(0, visibleVersionLimit).map((ver) => {
                    const primaryFile =
                      ver.files.find((f) => f.primary) ?? ver.files[0];
                    const alreadyInstalled = isFileInstalled(
                      primaryFile?.filename,
                    );
                    const isChangelogOpen = expandedChangelogId === ver.id;
                    const requiredDeps = ver.dependencies.filter(
                      (d) => d.dependency_type === 'required',
                    );

                    return (
                      <UiverseCard
                        key={ver.id}
                        padding="md"
                        className="flex flex-col gap-2.5 min-w-0"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <UiverseBadge
                                tone={channelTone(ver.version_type)}
                                className="uppercase text-[10px]"
                              >
                                {ver.version_type}
                              </UiverseBadge>
                              <span className="font-semibold text-sm break-words">
                                {ver.name}
                              </span>
                              <span
                                className="font-mono-tech text-xs"
                                style={{ color: 'var(--ui-text-muted)' }}
                              >
                                ({ver.version_number})
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {ver.loaders.map((ldr) => (
                                <UiverseBadge
                                  key={ldr}
                                  tone="secondary"
                                  className="text-[10px] capitalize"
                                >
                                  {ldr}
                                </UiverseBadge>
                              ))}
                              {ver.game_versions.slice(0, 6).map((gv) => (
                                <UiverseBadge
                                  key={gv}
                                  tone="neutral"
                                  className="text-[10px]"
                                >
                                  {gv}
                                </UiverseBadge>
                              ))}
                              {ver.game_versions.length > 6 && (
                                <span
                                  className="font-mono-tech text-[10px]"
                                  style={{ color: 'var(--ui-text-muted)' }}
                                >
                                  +{ver.game_versions.length - 6}
                                </span>
                              )}
                            </div>

                            <div
                              className="font-mono-tech text-[11px] flex flex-wrap items-center gap-3"
                              style={{ color: 'var(--ui-text-muted)' }}
                            >
                              {primaryFile && (
                                <span className="inline-flex items-center gap-1 truncate max-w-full">
                                  <FileArchive className="h-3 w-3 shrink-0" />
                                  <span className="truncate">
                                    {primaryFile.filename}
                                  </span>
                                  <span>({formatBytes(primaryFile.size)})</span>
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                {formatDate(ver.date_published, language)}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <AetheriumIcon name="download" className="h-3 w-3" />
                                {formatCompactCount(ver.downloads)}
                              </span>
                              {requiredDeps.length > 0 && (
                                <span style={{ color: 'var(--ui-accent)' }}>
                                  {requiredDeps.length}{' '}
                                  {language === 'vi'
                                    ? 'phụ thuộc bắt buộc'
                                    : 'required dep(s)'}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {ver.changelog && (
                              <TactileButton
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setExpandedChangelogId(
                                    isChangelogOpen ? null : ver.id,
                                  )
                                }
                                icon={
                                  isChangelogOpen ? (
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  )
                                }
                              >
                                Changelog
                              </TactileButton>
                            )}

                            {alreadyInstalled ? (
                              <UiverseBadge
                                tone="success"
                                icon={<Check className="h-3 w-3" />}
                                className="h-9 px-3"
                              >
                                {language === 'vi' ? 'Đã cài' : 'Installed'}
                              </UiverseBadge>
                            ) : (
                              <TactileButton
                                variant="primary"
                                size="sm"
                                loading={installingVersionId === ver.id}
                                disabled={
                                  isModpack
                                    ? modpackMode === 'existing' &&
                                      !targetInstance
                                    : !targetInstance
                                }
                                onClick={() =>
                                  onInstallVersion(
                                    { ...item, icon_url: item.icon_url || details?.icon_url || null },
                                    ver,
                                  )
                                }
                                icon={
                                  isModpack && modpackMode === 'new' ? (
                                    <Plus className="h-3.5 w-3.5" />
                                  ) : (
                                    <AetheriumIcon name="download" className="h-3.5 w-3.5" />
                                  )
                                }
                              >
                                {isModpack
                                  ? modpackMode === 'new'
                                    ? language === 'vi'
                                      ? 'Tạo Instance bản này'
                                      : 'Create Instance'
                                    : language === 'vi'
                                      ? 'Cài bản này'
                                      : 'Install Version'
                                  : language === 'vi'
                                    ? 'Cài bản này'
                                    : 'Install Version'}
                              </TactileButton>
                            )}
                          </div>
                        </div>

                        {isChangelogOpen && ver.changelog && (
                          <div className="pt-2.5 border-t border-[var(--ui-border-color)]">
                            <SafeMarkdownRenderer content={ver.changelog} />
                          </div>
                        )}
                      </UiverseCard>
                    );
                  })}
                  {filteredVersions.length > visibleVersionLimit && (
                    <div className="flex justify-center pt-1">
                      <TactileButton
                        variant="secondary"
                        size="sm"
                        onClick={() => setVisibleVersionLimit((n) => n + 30)}
                      >
                        {language === 'vi'
                          ? `Hiển thị thêm (${filteredVersions.length - visibleVersionLimit} phiên bản nữa)`
                          : `Show more (${filteredVersions.length - visibleVersionLimit} remaining)`}
                      </TactileButton>
                    </div>
                  )}
                </div>
              ) : (
                <UiverseCard padding="lg" className="text-center py-8 text-xs">
                  {language === 'vi'
                    ? 'Không có phiên bản nào khớp bộ lọc đã chọn.'
                    : 'No versions match the active version filters.'}
                </UiverseCard>
              )}
            </div>
          )}

          {activeTab === 'gallery' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {validGalleryImages.map((img, idx) => (
                <UiverseCard
                  key={`${img.thumbUrl}-${idx}`}
                  padding="sm"
                  className="flex flex-col gap-2"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setLightboxLoaded(false);
                      setLightboxUseFallback(false);
                      setLightboxIndex(idx);
                    }}
                    className="block w-full overflow-hidden cursor-zoom-in"
                    style={{ borderRadius: 'var(--ui-radius-control)' }}
                  >
                    <img
                      src={img.thumbUrl}
                      alt={img.title ?? projectTitle}
                      className="w-full h-48 object-cover transition-transform duration-200 hover:scale-[1.03]"
                      loading="lazy"
                    />
                  </button>
                  {(img.title || img.description) && (
                    <div className="px-1">
                      {img.title && (
                        <div className="text-xs font-semibold truncate">
                          {img.title}
                        </div>
                      )}
                      {img.description && (
                        <div
                          className="text-[11px] line-clamp-2"
                          style={{ color: 'var(--ui-text-secondary)' }}
                        >
                          {img.description}
                        </div>
                      )}
                    </div>
                  )}
                </UiverseCard>
              ))}
            </div>
          )}
        </div>

        {/* Right 4 Cols: Modrinth Metadata Sidebar */}
        <div className="lg:col-span-4 flex flex-col gap-4 min-w-0">
          {/* Compatibility */}
          <UiverseCard padding="md" className="flex flex-col gap-3">
            <h2 className="font-display text-xs font-bold uppercase tracking-wide">
              {language === 'vi' ? 'Tương thích' : 'Compatibility'}
            </h2>

            <div className="flex flex-col gap-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--ui-text-muted)' }}>
                  {language === 'vi' ? 'Môi trường:' : 'Environment:'}
                </span>
                <div className="flex items-center gap-1.5">
                  {projectClient && projectClient !== 'unsupported' && (
                    <UiverseBadge
                      tone="accent"
                      icon={<Monitor className="h-3 w-3" />}
                    >
                      Client ({projectClient})
                    </UiverseBadge>
                  )}
                  {projectServer && projectServer !== 'unsupported' && (
                    <UiverseBadge
                      tone="secondary"
                      icon={<AetheriumIcon name="servers" className="h-3 w-3" />}
                    >
                      Server ({projectServer})
                    </UiverseBadge>
                  )}
                </div>
              </div>

              {projectLoaders.length > 0 && (
                <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--ui-border-color)]">
                  <span style={{ color: 'var(--ui-text-muted)' }}>
                    {language === 'vi' ? 'Trình nạp (Loaders):' : 'Loaders:'}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {projectLoaders.map((ldr) => (
                      <UiverseBadge
                        key={ldr}
                        tone="secondary"
                        className="capitalize text-[10px]"
                      >
                        {ldr}
                      </UiverseBadge>
                    ))}
                  </div>
                </div>
              )}

              {projectCategories.length > 0 && (
                <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--ui-border-color)]">
                  <span
                    className="inline-flex items-center gap-1"
                    style={{ color: 'var(--ui-text-muted)' }}
                  >
                    <Tag className="h-3 w-3" />
                    {language === 'vi' ? 'Danh mục:' : 'Categories:'}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {projectCategories.map((cat) => (
                      <UiverseBadge key={cat} tone="neutral" className="text-[10px]">
                        {categoryLabelMap.get(cat.toLowerCase()) ?? cat}
                      </UiverseBadge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </UiverseCard>

          {/* Links */}
          <UiverseCard padding="md" className="flex flex-col gap-2.5">
            <h2 className="font-display text-xs font-bold uppercase tracking-wide">
              {language === 'vi' ? 'Liên kết' : 'Links'}
            </h2>
            <div className="flex flex-col gap-1.5">
              {projectLinks.map((lnk) => (
                <button
                  key={lnk.label}
                  type="button"
                  onClick={() => {
                    void tauriClient.openExternalUrl(lnk.url).catch(() => {});
                  }}
                  className="ui-panel px-3 py-2 flex items-center justify-between gap-2 text-xs hover:border-[var(--ui-accent)] transition-colors cursor-pointer"
                  style={{ borderRadius: 'var(--ui-radius-control)' }}
                >
                  <span className="inline-flex items-center gap-2 font-medium">
                    {lnk.icon}
                    {lnk.label}
                  </span>
                  <ExternalLink
                    className="h-3 w-3 opacity-65"
                    style={{ color: 'var(--ui-text-muted)' }}
                  />
                </button>
              ))}
            </div>
          </UiverseCard>

          {/* Details */}
          <UiverseCard padding="md" className="flex flex-col gap-2 text-xs">
            <h2 className="font-display text-xs font-bold uppercase tracking-wide mb-1">
              {language === 'vi' ? 'Thông tin dự án' : 'Details'}
            </h2>

            {(details?.license_name || details?.license_id) && (
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1"
                  style={{ color: 'var(--ui-text-muted)' }}
                >
                  <Scale className="h-3.5 w-3.5" />
                  {language === 'vi' ? 'Giấy phép:' : 'License:'}
                </span>
                <span className="font-mono-tech truncate">
                  {details.license_name || details.license_id}
                </span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span
                className="inline-flex items-center gap-1"
                style={{ color: 'var(--ui-text-muted)' }}
              >
                <AetheriumIcon name="mods" className="h-3.5 w-3.5" />
                Project ID:
              </span>
              <span className="font-mono-tech truncate">
                {details?.id ?? item.id}
              </span>
            </div>

            {details?.published && (
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--ui-text-muted)' }}>
                  {language === 'vi' ? 'Ngày đăng:' : 'Published:'}
                </span>
                <span className="font-mono-tech">
                  {formatDate(details.published, language)}
                </span>
              </div>
            )}

            {details?.updated && (
              <div className="flex items-center justify-between gap-2">
                <span style={{ color: 'var(--ui-text-muted)' }}>
                  {language === 'vi' ? 'Cập nhật:' : 'Updated:'}
                </span>
                <span className="font-mono-tech">
                  {formatDate(details.updated, language)}
                </span>
              </div>
            )}
          </UiverseCard>
        </div>
      </div>

      {/* Full-Viewport Original-Quality Gallery Lightbox */}
      {lightboxIndex !== null &&
        validGalleryImages[lightboxIndex] &&
        (() => {
          const activeImg = validGalleryImages[lightboxIndex];
          const activeSrc = lightboxUseFallback
            ? activeImg.thumbUrl
            : activeImg.fullUrl;
          const total = validGalleryImages.length;
          const goPrev = () => {
            setLightboxLoaded(false);
            setLightboxUseFallback(false);
            setLightboxIndex((prev) =>
              prev === null ? 0 : (prev - 1 + total) % total,
            );
          };
          const goNext = () => {
            setLightboxLoaded(false);
            setLightboxUseFallback(false);
            setLightboxIndex((prev) => (prev === null ? 0 : (prev + 1) % total));
          };

          return (
            <div
              className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/92 backdrop-blur-md p-4 sm:p-8"
              role="dialog"
              aria-modal="true"
              aria-label={activeImg.title ?? projectTitle}
              onClick={() => setLightboxIndex(null)}
            >
              {/* Top Bar */}
              <div
                className="w-full max-w-[92vw] flex items-center justify-between gap-3 mb-3 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="rounded-full bg-white/10 border border-white/15 px-3 py-1 font-mono-tech text-xs font-bold text-white shrink-0">
                    {lightboxIndex + 1} / {total}
                  </span>
                  {activeImg.title && (
                    <span className="text-sm font-semibold text-white truncate">
                      {activeImg.title}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      void tauriClient
                        .openExternalUrl(activeImg.fullUrl)
                        .catch(() => {});
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 px-3 text-xs font-semibold text-white transition-colors"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">
                      {language === 'vi' ? 'Mở ảnh gốc' : 'Open original'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(null)}
                    aria-label="Close image preview"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Prev / Next Navigation Arrows */}
              {total > 1 && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      goPrev();
                    }}
                    aria-label={language === 'vi' ? 'Ảnh trước' : 'Previous image'}
                    className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-[101] flex h-12 w-12 items-center justify-center rounded-full bg-black/65 hover:bg-white/20 border border-white/20 text-white shadow-2xl transition-colors"
                  >
                    <ChevronLeft className="h-6 w-6" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      goNext();
                    }}
                    aria-label={language === 'vi' ? 'Ảnh tiếp theo' : 'Next image'}
                    className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-[101] flex h-12 w-12 items-center justify-center rounded-full bg-black/65 hover:bg-white/20 border border-white/20 text-white shadow-2xl transition-colors"
                  >
                    <ChevronRight className="h-6 w-6" />
                  </button>
                </>
              )}

              {/* Center Image Stage */}
              <div
                className="relative w-[86vw] h-[78vh] flex items-center justify-center"
                onClick={(e) => e.stopPropagation()}
              >
                {!lightboxLoaded && (
                  <Loader2 className="absolute h-8 w-8 animate-spin text-white/60 pointer-events-none" />
                )}
                <img
                  key={activeSrc}
                  src={activeSrc}
                  alt={activeImg.title ?? projectTitle}
                  onLoad={() => setLightboxLoaded(true)}
                  onError={() => {
                    if (
                      !lightboxUseFallback &&
                      activeImg.thumbUrl !== activeImg.fullUrl
                    ) {
                      setLightboxUseFallback(true);
                    } else {
                      setLightboxLoaded(true);
                    }
                  }}
                  className="w-full h-full object-contain rounded-lg select-none"
                />
              </div>

              {/* Bottom Caption */}
              {activeImg.description && (
                <div
                  className="mt-3 max-w-[78vw] text-center text-xs text-white/80 line-clamp-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  {activeImg.description}
                </div>
              )}
            </div>
          );
        })()}
    </div>
  );
};
