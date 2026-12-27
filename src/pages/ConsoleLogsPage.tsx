import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Layers,
  PackageSearch,
  ShieldAlert,
} from 'lucide-react';
import { AetheriumIcon } from '../components/common/AetheriumIcon';
import { translate } from '../i18n';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type { CrashAnalysisReport } from '../types';
import {
  TactileButton,
  UiverseBadge,
  UiverseCard,
  UiverseToggle,
} from '../components/common/UiverseComponents';

type LogLevelFilter = 'ALL' | 'INFO' | 'WARN' | 'ERROR';

function detectLogLevel(line: string): 'INFO' | 'WARN' | 'ERROR' {
  const upper = line.toUpperCase();
  if (
    upper.includes('/ERROR') ||
    upper.includes('[ERROR]') ||
    upper.includes('EXCEPTION') ||
    upper.includes('FATAL') ||
    upper.includes('OUTOFMEMORYERROR')
  ) {
    return 'ERROR';
  }
  if (upper.includes('/WARN') || upper.includes('[WARN]')) {
    return 'WARN';
  }
  return 'INFO';
}

export const ConsoleLogsPage: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const logs = useLauncherStore((s) => s.logs);
  const latestCrash = useLauncherStore((s) => s.latestCrash);
  const clearLogs = useLauncherStore((s) => s.clearLogs);
  const simulateCrashTest = useLauncherStore((s) => s.simulateCrashTest);
  const selectedInstanceId = useLauncherStore((s) => s.selectedInstanceId);
  const instances = useLauncherStore((s) => s.instances);
  const updateInstance = useLauncherStore((s) => s.updateInstance);
  const clearSafeFallback = useLauncherStore((s) => s.clearSafeFallback);
  const settings = useLauncherStore((s) => s.settings);
  const updateSettings = useLauncherStore((s) => s.updateSettings);
  const installJava = useLauncherStore((s) => s.installJava);
  const setGlobalSearchQuery = useLauncherStore((s) => s.setGlobalSearchQuery);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);

  const [levelFilter, setLevelFilter] = useState<LogLevelFilter>('ALL');
  const [logSearch, setLogSearch] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [manualReport, setManualReport] = useState<CrashAnalysisReport | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const [showAllLogs, setShowAllLogs] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);

  const activeReport = manualReport ?? latestCrash;

  useEffect(() => {
    setManualReport(null);
  }, [latestCrash]);

  const parsedLogs = useMemo(() => {
    let info = 0;
    let warn = 0;
    let error = 0;
    const entries = logs.map((line, idx) => {
      const level = detectLogLevel(line);
      if (level === 'ERROR') error += 1;
      else if (level === 'WARN') warn += 1;
      else info += 1;
      return { id: idx, line, level };
    });
    return { entries, counts: { all: logs.length, info, warn, error } };
  }, [logs]);

  const counts = parsedLogs.counts;

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return parsedLogs.entries
      .filter((entry) => {
        if (levelFilter !== 'ALL' && entry.level !== levelFilter) return false;
        if (q && !entry.line.toLowerCase().includes(q)) return false;
        return true;
      })
      .map((entry) => entry.line);
  }, [parsedLogs, levelFilter, logSearch]);

  useEffect(() => {
    if (autoScroll && viewportRef.current) {
      viewportRef.current.scrollTop = viewportRef.current.scrollHeight;
    }
  }, [filteredLogs, autoScroll]);

  const handleCopyLogs = () => {
    navigator.clipboard?.writeText(filteredLogs.join('\n')).catch(() => {});
    setCopiedLogs(true);
    setTimeout(() => setCopiedLogs(false), 1600);
  };

  const handleAnalyzeLogs = async () => {
    setAnalyzing(true);
    try {
      const report = await tauriClient.analyzeLatestCrash(
        selectedInstanceId ?? 'default',
        logs,
      );
      setManualReport(report);
    } catch (err) {
      setActionStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setAnalyzing(false);
    }
  };

  const handleQuickAction = async (category: string, offendingMods: string[]) => {
    if (category === 'JAVA_VERSION_MISMATCH') {
      setActionStatus(
        language === 'vi'
          ? 'Đang tải và cài đặt Java 21 Runtime...'
          : 'Installing Java 21 Runtime...',
      );
      try {
        await installJava(21);
        setActionStatus(
          language === 'vi'
            ? 'Đã cài đặt Java 21 thành công!'
            : 'Java 21 installed successfully!',
        );
      } catch (err) {
        setActionStatus(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    if (category === 'OUT_OF_MEMORY') {
      const nextRam = Math.min(32768, Math.max(6144, settings.default_ram_mb + 2048));
      try {
        await updateSettings({ default_ram_mb: nextRam });
        setActionStatus(
          language === 'vi'
            ? `Đã tăng RAM mặc định lên ${nextRam} MB.`
            : `Increased default RAM allocation to ${nextRam} MB.`,
        );
      } catch (err) {
        setActionStatus(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    if (category === 'JVM_FLAG_ERROR') {
      const targetInst = instances.find((i) => i.id === selectedInstanceId) ?? instances[0];
      if (targetInst) {
        try {
          await updateInstance({
            instanceId: targetInst.id,
            jvmPreset: 'PvpLowLatency',
            customJvmArgs: [],
          });
          await clearSafeFallback(targetInst.id);
          setActionStatus(
            language === 'vi'
              ? `Đã đặt lại cờ JVM của "${targetInst.name}" về PvpLowLatency và xóa Custom Args xung đột.`
              : `Reset "${targetInst.name}" JVM preset to PvpLowLatency and cleared conflicting custom args.`,
          );
        } catch (err) {
          setActionStatus(err instanceof Error ? err.message : String(err));
        }
      }
      return;
    }

    if (category === 'MOD_DEPENDENCY_ERROR') {
      const modQuery = offendingMods[0] || 'fabric-api';
      setGlobalSearchQuery(modQuery);
      setActiveTab('content');
      return;
    }

    setActiveTab('instances');
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* Header */}
      <div className="flex shrink-0 flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <AetheriumIcon name="console" className="h-5 w-5" />
          <h1 className="font-display text-lg font-bold">
            {translate(language, 'console.title')}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TactileButton
            variant="secondary"
            size="sm"
            loading={analyzing}
            onClick={handleAnalyzeLogs}
            icon={<AetheriumIcon name="refresh" className="h-3.5 w-3.5" />}
          >
            {language === 'vi' ? 'Phân tích Log hiện tại' : 'Analyze Current Logs'}
          </TactileButton>
          <TactileButton
            variant="secondary"
            size="sm"
            onClick={handleCopyLogs}
            icon={
              copiedLogs ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <AetheriumIcon name="copy" className="h-3.5 w-3.5" />
              )
            }
          >
            {copiedLogs ? 'Copied' : translate(language, 'console.copyLogs')}
          </TactileButton>
          <TactileButton
            variant="danger"
            size="sm"
            onClick={() => {
              clearLogs();
              setManualReport(null);
            }}
            icon={<AetheriumIcon name="trash" className="h-3.5 w-3.5" />}
          >
            {translate(language, 'console.clearLogs')}
          </TactileButton>
        </div>
      </div>

      {/* Main Split: Log Console (7 cols) + Crash Analyzer (5 cols) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden">
        {/* Console Log Viewer */}
        <UiverseCard padding="md" className="lg:col-span-7 flex flex-col gap-2.5 min-w-0 min-h-0 h-full overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: `ALL (${counts.all})` },
                  { id: 'INFO', label: `INFO (${counts.info})` },
                  { id: 'WARN', label: `WARN (${counts.warn})` },
                  { id: 'ERROR', label: `ERROR (${counts.error})` },
                ] as Array<{ id: LogLevelFilter; label: string }>
              ).map((lvl) => (
                <TactileButton
                  key={lvl.id}
                  variant={levelFilter === lvl.id ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => setLevelFilter(lvl.id)}
                >
                  {lvl.label}
                </TactileButton>
              ))}
            </div>

            <UiverseToggle
              checked={autoScroll}
              onChange={setAutoScroll}
              label={translate(language, 'console.autoScroll')}
            />
          </div>

          <div className="ui-search-quest">
            <AetheriumIcon name="search" className="h-3.5 w-3.5" />
            <input
              id="console-log-filter"
              name="logSearch"
              type="text"
              aria-label={language === 'vi' ? 'Lọc dòng log' : 'Filter log lines'}
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder={
                language === 'vi' ? 'Lọc dòng log...' : 'Filter log lines...'
              }
              className="w-full bg-transparent border-0 outline-none text-xs font-mono-tech"
              style={{ color: 'var(--ui-text-primary)' }}
            />
          </div>

          <div
            ref={viewportRef}
            className="flex-1 min-h-0 overflow-y-auto p-3 font-mono-tech text-xs leading-relaxed flex flex-col gap-1 select-text"
            style={{
              background: 'var(--ui-bg-canvas)',
              border: 'var(--ui-border-width) solid var(--ui-border-color)',
              borderRadius: 'var(--ui-radius-control)',
              contain: 'content',
            }}
          >
            {filteredLogs.length === 0 ? (
              <div className="m-auto text-center" style={{ color: 'var(--ui-text-muted)' }}>
                {language === 'vi'
                  ? 'Không có dòng log nào phù hợp.'
                  : 'No log lines match the current filter.'}
              </div>
            ) : (
              <>
                {!showAllLogs && filteredLogs.length > 1500 && (
                  <button
                    type="button"
                    onClick={() => setShowAllLogs(true)}
                    className="mb-1 self-start rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors hover:brightness-110"
                    style={{
                      background: 'var(--ui-bg-elevated)',
                      color: 'var(--ui-accent)',
                      border: '1px solid var(--ui-border-color)',
                    }}
                  >
                    {language === 'vi'
                      ? `Đang hiển thị 1.500 dòng mới nhất — Nhấn để xem tất cả (${filteredLogs.length})`
                      : `Showing latest 1,500 lines — Click to show all (${filteredLogs.length})`}
                  </button>
                )}
                {(showAllLogs ? filteredLogs : filteredLogs.slice(-1500)).map((line, index) => {
                  const lvl = detectLogLevel(line);
                  const color =
                    lvl === 'ERROR'
                      ? 'var(--ui-danger)'
                      : lvl === 'WARN'
                        ? 'var(--ui-warning)'
                        : line.startsWith('[Launcher]') || line.startsWith('[CrashAnalyzer]')
                          ? 'var(--ui-accent)'
                          : 'var(--ui-text-secondary)';
                  return (
                    <div key={`${index}-${line.slice(0, 16)}`} className="break-all" style={{ color }}>
                      {line}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </UiverseCard>

        {/* Automated Crash Analyzer Panel */}
        <UiverseCard
          prismatic
          padding="md"
          className="lg:col-span-5 flex flex-col gap-3 min-w-0 min-h-0 h-full overflow-y-auto"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
              <h2 className="font-display text-xs font-bold uppercase tracking-wide">
                {translate(language, 'console.crashAnalyzer')}
              </h2>
            </div>
            {activeReport && activeReport.error_code !== 0 && (
              <UiverseBadge tone="danger">
                Exit {activeReport.error_code}
              </UiverseBadge>
            )}
          </div>

          {/* Test Crash Analyzer Scenario Buttons */}
          <div
            className="ui-panel p-3 flex flex-col gap-2"
            style={{ borderRadius: 'var(--ui-radius-control)' }}
          >
            <span
              className="font-mono-tech text-[11px] font-semibold"
              style={{ color: 'var(--ui-text-secondary)' }}
            >
              {translate(language, 'console.testCrash')}:
            </span>
            <div className="grid grid-cols-2 gap-2">
              <TactileButton
                variant="secondary"
                size="sm"
                fullWidth
                onClick={() => simulateCrashTest('java')}
              >
                Java Mismatch
              </TactileButton>
              <TactileButton
                variant="secondary"
                size="sm"
                fullWidth
                onClick={() => simulateCrashTest('oom')}
              >
                OutOfMemory
              </TactileButton>
              <TactileButton
                variant="secondary"
                size="sm"
                fullWidth
                onClick={() => simulateCrashTest('dependency')}
              >
                Missing Dependency
              </TactileButton>
              <TactileButton
                variant="secondary"
                size="sm"
                fullWidth
                onClick={() => simulateCrashTest('mixin')}
              >
                Mixin Conflict
              </TactileButton>
              <TactileButton
                variant="secondary"
                size="sm"
                fullWidth
                className="col-span-2"
                onClick={() => simulateCrashTest('jvm')}
              >
                JVM Flag Error (Safe Fallback)
              </TactileButton>
            </div>
          </div>

          {actionStatus && (
            <div
              className="p-2.5 text-xs font-mono-tech"
              style={{
                background: 'var(--ui-bg-elevated)',
                border: '1px solid var(--ui-success)',
                borderRadius: 'var(--ui-radius-control)',
                color: 'var(--ui-success)',
              }}
            >
              {actionStatus}
            </div>
          )}

          {/* Diagnosis Report */}
          {activeReport && activeReport.category !== 'NORMAL_EXIT' ? (
            <div className="flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <UiverseBadge
                  tone="danger"
                  icon={<AetheriumIcon name="alert" className="h-3.5 w-3.5" />}
                >
                  {activeReport.category}
                </UiverseBadge>
              </div>

              <div
                className="ui-panel p-3 flex flex-col gap-1.5"
                style={{
                  borderRadius: 'var(--ui-radius-control)',
                  borderColor: 'var(--ui-danger)',
                }}
              >
                <div className="text-xs font-bold leading-relaxed">
                  {language === 'vi'
                    ? activeReport.summary_vi
                    : activeReport.summary_en}
                </div>
                <div
                  className="text-[11px] leading-relaxed"
                  style={{ color: 'var(--ui-text-muted)' }}
                >
                  {language === 'vi'
                    ? activeReport.summary_en
                    : activeReport.summary_vi}
                </div>
              </div>

              {activeReport.offending_mods.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold">
                    {translate(language, 'console.offendingMods')}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {activeReport.offending_mods.map((mod) => (
                      <UiverseBadge key={mod} tone="warning">
                        {mod}
                      </UiverseBadge>
                    ))}
                  </div>
                </div>
              )}

              {activeReport.causes.length > 0 && (
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold">
                    {translate(language, 'console.causes')}
                  </span>
                  <ul
                    className="list-disc pl-4 text-xs space-y-1"
                    style={{ color: 'var(--ui-text-secondary)' }}
                  >
                    {activeReport.causes.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}

              {activeReport.recommendations.length > 0 && (
                <div className="flex flex-col gap-1">
                  <span className="text-xs font-semibold">
                    {translate(language, 'console.recommendations')}
                  </span>
                  <ul
                    className="list-disc pl-4 text-xs space-y-1"
                    style={{ color: 'var(--ui-text-secondary)' }}
                  >
                    {activeReport.recommendations.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* 1-Click Fix Action */}
              <div className="pt-2 border-t border-[var(--ui-border-color)] flex flex-wrap gap-2">
                {activeReport.category === 'JAVA_VERSION_MISMATCH' && (
                  <TactileButton
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      handleQuickAction(
                        activeReport.category,
                        activeReport.offending_mods,
                      )
                    }
                    icon={<AetheriumIcon name="ram-cpu" className="h-3.5 w-3.5" />}
                  >
                    {language === 'vi'
                      ? 'Cài & Chuyển sang Java 21'
                      : 'Install & Switch to Java 21'}
                  </TactileButton>
                )}
                {activeReport.category === 'OUT_OF_MEMORY' && (
                  <TactileButton
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      handleQuickAction(
                        activeReport.category,
                        activeReport.offending_mods,
                      )
                    }
                    icon={<AetheriumIcon name="storage" className="h-3.5 w-3.5" />}
                  >
                    {language === 'vi'
                      ? 'Tăng RAM (+2048 MB)'
                      : 'Increase RAM (+2048 MB)'}
                  </TactileButton>
                )}
                {activeReport.category === 'MOD_DEPENDENCY_ERROR' && (
                  <TactileButton
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      handleQuickAction(
                        activeReport.category,
                        activeReport.offending_mods,
                      )
                    }
                    icon={<PackageSearch className="h-3.5 w-3.5" />}
                  >
                    {language === 'vi'
                      ? 'Tìm Mod thiếu trên Modrinth'
                      : 'Search Missing Mod on Modrinth'}
                  </TactileButton>
                )}
                {activeReport.category === 'JVM_FLAG_ERROR' && (
                  <TactileButton
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      handleQuickAction(
                        activeReport.category,
                        activeReport.offending_mods,
                      )
                    }
                    icon={<AetheriumIcon name="console" className="h-3.5 w-3.5" />}
                  >
                    {language === 'vi'
                      ? 'Đặt lại cờ JVM an toàn'
                      : 'Reset Safe JVM Flags'}
                  </TactileButton>
                )}
                {activeReport.category === 'MIXIN_CONFLICT' && (
                  <TactileButton
                    variant="primary"
                    size="sm"
                    onClick={() =>
                      handleQuickAction(
                        activeReport.category,
                        activeReport.offending_mods,
                      )
                    }
                    icon={<Layers className="h-3.5 w-3.5" />}
                  >
                    {language === 'vi'
                      ? 'Kiểm tra danh sách Mods'
                      : 'Inspect Instance Mods'}
                  </TactileButton>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-10 text-center gap-2.5">
              <CheckCircle2
                className="h-9 w-9"
                style={{ color: 'var(--ui-success)' }}
              />
              <div className="text-xs font-medium" style={{ color: 'var(--ui-text-secondary)' }}>
                {translate(language, 'console.noCrash')}
              </div>
              <p className="text-[11px]" style={{ color: 'var(--ui-text-muted)' }}>
                {language === 'vi'
                  ? 'Nhấn một nút "Thử Phân tích Crash" ở trên để xem chẩn đoán mẫu.'
                  : 'Click any "Test Crash Analyzer" scenario above to preview diagnostics.'}
              </p>
            </div>
          )}
        </UiverseCard>
      </div>
    </div>
  );
};
