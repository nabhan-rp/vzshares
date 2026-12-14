'use client';

import React from 'react';
import {
  ArrowUpCircle,
  CheckCircle2,
  Clock,
  Gauge,
  HardDrive,
  Loader2,
  RefreshCw,
  Server,
  XCircle,
} from 'lucide-react';
import { formatBytes } from '@/lib/shares-core';
import {
  buildAggregateTransferSnapshot,
  formatEtaDuration,
  formatTransferByteSummary,
  formatTransferSpeed,
  type HostTransferRoute,
  type HostUploadTelemetry,
} from '@/lib/upload-telemetry';
import { useApp } from './AppProviders';

interface UploadProgressPanelProps {
  hosts: HostUploadTelemetry[];
  stageText: string | null;
  fileName?: string | null;
}

function getRouteBadgeLabel(route: HostTransferRoute, t: (id: string, en: string) => string): string {
  if (route === 'direct_browser') return t('Langsung', 'Direct');
  if (route === 'r2_multipart_transit') return t('Transit R2', 'R2 Transit');
  return t('Relay Server', 'Server Relay');
}

export function UploadProgressPanel({ hosts, stageText, fileName }: UploadProgressPanelProps) {
  const { locale, t } = useApp();
  const snapshot = buildAggregateTransferSnapshot(hosts);
  const byteSummary = formatTransferByteSummary(snapshot.loadedBytes, snapshot.totalBytes, locale);

  const activeSummaryText = (() => {
    if (snapshot.activeHostNames.length > 0) {
      const list = snapshot.activeHostNames.slice(0, 3).join(', ');
      const more =
        snapshot.activeHostNames.length > 3 ? ` +${snapshot.activeHostNames.length - 3}` : '';
      return t(`Sedang mengunggah ke ${list}${more}`, `Uploading to ${list}${more}`);
    }
    if (snapshot.distributingHostNames.length > 0) {
      const list = snapshot.distributingHostNames.slice(0, 3).join(', ');
      const more =
        snapshot.distributingHostNames.length > 3
          ? ` +${snapshot.distributingHostNames.length - 3}`
          : '';
      return t(`Menyebarkan paralel ke ${list}${more}`, `Distributing in parallel to ${list}${more}`);
    }
    return stageText || t('Memproses unggahan mirror...', 'Processing mirror upload...');
  })();

  const doneCount = snapshot.completedCount + snapshot.failedCount;

  return (
    <div
      data-testid="upload-progress-panel"
      className="space-y-3 rounded-xl border border-blue-200 bg-slate-50/90 p-4 dark:border-blue-500/30 dark:bg-[#0B0E14]"
    >
      {/* Top Status Row */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2 text-xs font-semibold leading-snug text-slate-900 dark:text-white">
            <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span className="break-words">{activeSummaryText}</span>
          </div>
          {(stageText || fileName) && (
            <p className="mt-1 break-words text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {fileName ? `${fileName} · ` : ''}
              {stageText || t('Transfer paralel aktif', 'Parallel transfer active')}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0 font-mono text-xs tabular-nums">
          <span className="text-slate-500 dark:text-slate-400">
            {doneCount}/{snapshot.totalHostCount} {t('mirror', 'mirrors')}
          </span>
          <span className="rounded bg-blue-600/10 px-2 py-0.5 font-bold text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
            {snapshot.percent}%
          </span>
        </div>
      </div>

      {/* Aggregate Progress Bar */}
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1E2330]">
        <div
          className="h-full rounded-full bg-blue-600 transition-all duration-150 dark:bg-blue-500"
          style={{ width: `${Math.max(3, Math.min(100, snapshot.percent))}%` }}
        />
      </div>

      {/* Detailed Transfer Metrics Strip (Transferred / Total, Remaining, Speed, ETA) */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-[#1E2330] dark:bg-[#101319]">
          <div className="flex items-center gap-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
            <ArrowUpCircle className="h-3 w-3 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <span>{t('Terkirim / Total', 'Uploaded / Total')}</span>
          </div>
          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {byteSummary.transferredLabel}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-[#1E2330] dark:bg-[#101319]">
          <div className="flex items-center gap-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
            <HardDrive className="h-3 w-3 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
            <span>{t('Sisa Data', 'Remaining')}</span>
          </div>
          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {byteSummary.remainingLabel}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-[#1E2330] dark:bg-[#101319]">
          <div className="flex items-center gap-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
            <Gauge className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span>{t('Kecepatan', 'Speed')}</span>
          </div>
          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatTransferSpeed(snapshot.bytesPerSecond)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 dark:border-[#1E2330] dark:bg-[#101319]">
          <div className="flex items-center gap-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
            <Clock className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span>{t('Estimasi Selesai', 'Est. Time Left')}</span>
          </div>
          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {snapshot.distributingHostNames.length > 0 && snapshot.activeHostNames.length === 0
              ? t('Menyebarkan...', 'Distributing...')
              : formatEtaDuration(snapshot.etaSeconds, locale)}
          </div>
        </div>
      </div>

      {/* Per-Host Live Transfer Rows */}
      {hosts.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>{t('Progres Per Host Mirror', 'Per-Mirror Transfer Progress')}</span>
            <span className="font-mono tabular-nums">
              {snapshot.completedCount} {t('berhasil', 'done')}
              {snapshot.failedCount > 0 ? ` · ${snapshot.failedCount} ${t('gagal', 'failed')}` : ''}
            </span>
          </div>
          <ul className="divide-y divide-slate-200/80 rounded-lg border border-slate-200 bg-white dark:divide-[#1E2330] dark:border-[#1E2330] dark:bg-[#101319]">
            {hosts.map((host) => {
              const hostBytes = formatTransferByteSummary(host.loadedBytes, host.totalBytes, locale);
              const barPct =
                host.status === 'completed'
                  ? 100
                  : host.status === 'distributing'
                    ? Math.max(92, host.percent)
                    : host.percent;
              const barColor =
                host.status === 'completed'
                  ? 'bg-emerald-500'
                  : host.status === 'failed'
                    ? 'bg-red-500'
                    : host.status === 'fallback_relay'
                      ? 'bg-amber-500'
                      : 'bg-blue-600 dark:bg-blue-500';

              return (
                <li key={host.hostId} className="px-3 py-2.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      {host.status === 'completed' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      ) : host.status === 'failed' ? (
                        <XCircle className="h-3.5 w-3.5 shrink-0 text-red-500 dark:text-red-400" aria-hidden="true" />
                      ) : host.status === 'fallback_relay' ? (
                        <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-amber-500" aria-hidden="true" />
                      ) : host.status === 'uploading' || host.status === 'distributing' ? (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600 dark:text-blue-400" aria-hidden="true" />
                      ) : (
                        <Server className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                      )}
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {host.hostName}
                      </span>
                      <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-[#232732] dark:bg-[#171B24] dark:text-slate-400">
                        {getRouteBadgeLabel(host.route, t)}
                      </span>
                      {host.partIndex && host.totalParts && host.totalParts > 1 && host.status === 'uploading' && (
                        <span className="font-mono text-[10px] text-blue-600 tabular-nums dark:text-blue-400">
                          {t(`Bagian ${host.partIndex}/${host.totalParts}`, `Part ${host.partIndex}/${host.totalParts}`)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300">
                      {host.status === 'uploading' ? (
                        <>
                          <span>{hostBytes.transferredLabel}</span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="text-slate-500 dark:text-slate-400">{hostBytes.remainingLabel}</span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatTransferSpeed(host.bytesPerSecond)}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <span>{formatEtaDuration(host.etaSeconds, locale)}</span>
                          <span className="font-bold text-blue-600 dark:text-blue-400">{host.percent}%</span>
                        </>
                      ) : host.status === 'distributing' ? (
                        <span className="text-blue-600 dark:text-blue-400">
                          {t(`Meneruskan ke ${host.hostName}...`, `Forwarding to ${host.hostName}...`)}
                        </span>
                      ) : host.status === 'fallback_relay' ? (
                        <span className="text-amber-600 dark:text-amber-400">
                          {t('Dialihkan ke relay server...', 'Switching to server relay...')}
                        </span>
                      ) : host.status === 'completed' ? (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {t('Selesai', 'Done')} · {formatBytes(host.totalBytes)}
                          {typeof host.latencyMs === 'number' ? ` · ${host.latencyMs} ms` : ''}
                        </span>
                      ) : host.status === 'failed' ? (
                        <span className="max-w-[260px] truncate text-red-600 dark:text-red-400">
                          {host.error || t('Gagal mengunggah', 'Upload failed')}
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500">
                          {t('Mengantre', 'Queued')} · 0 B / {formatBytes(host.totalBytes)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Per-host slim bar */}
                  <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#1E2330]">
                    <div
                      className={`h-full rounded-full transition-all duration-150 ${barColor}`}
                      style={{
                        width: `${
                          host.status === 'queued' ? 0 : Math.max(4, Math.min(100, barPct))
                        }%`,
                      }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
