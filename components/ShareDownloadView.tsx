'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  formatBytes,
  formatMirrorExports,
  type ExportFormat,
  type PublicShareBundle,
} from '@/lib/shares-core';
import { useApp } from './AppProviders';

export function ShareDownloadView({
  initialBundle,
  initiallyLocked,
}: {
  initialBundle: PublicShareBundle;
  initiallyLocked: boolean;
}) {
  const { t, locale } = useApp();
  const [bundle, setBundle] = useState<PublicShareBundle>(initialBundle);
  const [locked, setLocked] = useState<boolean>(initiallyLocked);
  const [passInput, setPassInput] = useState('');
  const [unlockedPass, setUnlockedPass] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const [checking, setChecking] = useState(false);
  const [checkNotice, setCheckNotice] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('bundle');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const primaryMirror = useMemo(
    () => bundle.mirrors.find((m) => m.id === bundle.primaryMirrorId) ?? null,
    [bundle]
  );

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    if (!passInput.trim()) {
      setUnlockError(t('Masukkan kata sandi bundel terlebih dahulu.', 'Please enter the bundle password.'));
      return;
    }

    setUnlocking(true);
    try {
      const res = await fetch(`/api/v1/shares/${encodeURIComponent(bundle.slug)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passInput }),
      });
      const data = (await res.json()) as { bundle?: PublicShareBundle; error?: string };
      if (!res.ok || !data.bundle) {
        setUnlockError(data.error || t('Kata sandi salah.', 'Incorrect password.'));
        return;
      }
      setBundle(data.bundle);
      setUnlockedPass(passInput);
      setLocked(false);
    } finally {
      setUnlocking(false);
    }
  };

  const handleCheckMirrors = async () => {
    setChecking(true);
    setCheckNotice(null);
    try {
      const res = await fetch(`/api/v1/shares/${encodeURIComponent(bundle.slug)}/check`, {
        method: 'POST',
      });
      if (res.ok) {
        // Re-fetch with password if unlocked so URLs remain visible
        const detailUrl = unlockedPass
          ? `/api/v1/shares/${encodeURIComponent(bundle.slug)}?password=${encodeURIComponent(unlockedPass)}`
          : `/api/v1/shares/${encodeURIComponent(bundle.slug)}`;
        const detailRes = await fetch(detailUrl, { cache: 'no-store' });
        if (detailRes.ok) {
          const detailData = (await detailRes.json()) as { bundle?: PublicShareBundle };
          if (detailData.bundle) setBundle(detailData.bundle);
        }
        setCheckNotice(
          t(
            'Pemeriksaan HTTP selesai — mirror tercepat yang aktif dipilih otomatis.',
            'Live HTTP check completed — fastest healthy mirror selected automatically.'
          )
        );
      }
    } finally {
      setChecking(false);
    }
  };

  const handleCopy = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // ignore
    }
  };

  const resolveDownloadHref = unlockedPass
    ? `/api/v1/shares/${encodeURIComponent(bundle.slug)}/resolve?redirect=1&password=${encodeURIComponent(unlockedPass)}`
    : `/api/v1/shares/${encodeURIComponent(bundle.slug)}/resolve?redirect=1`;

  const formattedCheckedAt = bundle.lastCheckedAt
    ? new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(bundle.lastCheckedAt))
    : t('Belum diperiksa', 'Not checked');

  const exportOutput = useMemo(
    () => formatMirrorExports(bundle, exportFormat),
    [bundle, exportFormat]
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-5 flex items-center justify-between gap-4">
        <Link
          href="/bundles"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t('Kembali ke Daftar Bundel', 'Back to Bundles')}</span>
        </Link>

        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
          shares.vz.gay/s/{bundle.slug}
        </span>
      </div>

      {/* Main File & Auto-Failover Header Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#232732] dark:bg-[#101319]">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>{bundle.fileName}</span>
              <span>·</span>
              <span className="font-mono tabular-nums">{formatBytes(bundle.fileSizeBytes)}</span>
              <span>·</span>
              <span className="font-mono tabular-nums">
                {bundle.downloads.toLocaleString()} {t('unduhan', 'downloads')}
              </span>
            </div>

            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
              {bundle.title}
            </h1>

            {bundle.notes && (
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{bundle.notes}</p>
            )}

            {bundle.sha256 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                <span className="font-semibold text-slate-700 dark:text-slate-300">SHA-256:</span>
                <span className="truncate max-w-[320px] sm:max-w-md">{bundle.sha256}</span>
                <button
                  type="button"
                  onClick={() => void handleCopy(bundle.sha256!, 'sha256')}
                  aria-label={t('Salin hash SHA-256', 'Copy SHA-256 hash')}
                  className="text-blue-600 hover:underline dark:text-blue-400"
                >
                  {copiedId === 'sha256' ? t('Tersalin', 'Copied') : t('Salin', 'Copy')}
                </button>
              </div>
            )}
          </div>

          {/* Primary Auto-Failover Action */}
          {!locked && (
            <div className="flex flex-col gap-2 lg:min-w-[270px]">
              {primaryMirror ? (
                <a
                  href={resolveDownloadHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 dark:hover:bg-blue-500"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{t('Unduh dari Mirror Tercepat', 'Download from Fastest Mirror')}</span>
                </a>
              ) : (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-center text-sm font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
                  {t('Semua mirror saat ini tidak aktif', 'All mirrors are currently offline')}
                </div>
              )}

              {primaryMirror && (
                <div className="text-center font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  Auto-Failover → {primaryMirror.hostName}
                  {primaryMirror.httpStatus ? ` (HTTP ${primaryMirror.httpStatus})` : ''}
                  {primaryMirror.latencyMs !== null ? ` · ${primaryMirror.latencyMs} ms` : ''}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleCheckMirrors()}
                disabled={checking}
                className="mt-1 inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
              >
                {checking ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {checking
                    ? t('Memeriksa Status HTTP...', 'Checking HTTP Status...')
                    : t('Periksa Semua Mirror', 'Check All Mirrors')}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Inline Health Summary Bar */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-[#232732] dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono tabular-nums">
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              {bundle.health.alive} {t('Aktif', 'Alive')}
            </span>
            <span>·</span>
            <span className="text-amber-600 dark:text-amber-400">
              {bundle.health.degraded} {t('Terbatas', 'Degraded')}
            </span>
            <span>·</span>
            <span className="text-red-600 dark:text-red-400">
              {bundle.health.dead} {t('Mati (Dilewati)', 'Dead (Skipped)')}
            </span>
          </div>
          <div>
            {t('Pemeriksaan terakhir:', 'Last checked:')}{' '}
            <span className="font-medium text-slate-800 dark:text-slate-200">{formattedCheckedAt}</span>
          </div>
        </div>
      </section>

      {checkNotice && (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>{checkNotice}</span>
        </div>
      )}

      {/* Password Gate OR Full Mirror Table + Share Exports */}
      {locked ? (
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-center dark:border-[#232732] dark:bg-[#101319]">
          <Lock className="mx-auto h-7 w-7 text-amber-500" aria-hidden="true" />
          <h2 className="mt-3 font-display text-lg font-bold text-slate-950 dark:text-white">
            {t('Bundel Ini Dilindungi Kata Sandi', 'This Bundle is Password Protected')}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
            {t(
              'Masukkan kata sandi untuk membuka tautan mirror dan tombol unduh auto-failover.',
              'Enter the passphrase to unlock mirror URLs and auto-failover downloads.'
            )}
          </p>

          <form onSubmit={handleUnlock} className="mx-auto mt-5 flex max-w-sm flex-col gap-3 sm:flex-row">
            <label htmlFor="unlock-pass" className="sr-only">
              {t('Kata sandi bundel', 'Bundle password')}
            </label>
            <input
              id="unlock-pass"
              type="password"
              value={passInput}
              onChange={(e) => setPassInput(e.target.value)}
              placeholder={t('Masukkan kata sandi...', 'Enter password...')}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={unlocking}
              className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 dark:hover:bg-blue-500"
            >
              {unlocking ? t('Membuka...', 'Unlocking...') : t('Buka Bundel', 'Unlock')}
            </button>
          </form>

          {unlockError && (
            <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
              {unlockError}
            </p>
          )}
        </section>
      ) : (
        <>
          {/* Mirrors Health Table */}
          <section className="mt-6">
            <h2 className="mb-3 font-display text-base font-bold text-slate-950 dark:text-white">
              {t('Daftar Mirror & Status Kesehatan', 'Mirror Endpoints & Health Status')}
            </h2>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#101319]">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-[#232732] dark:text-slate-400">
                    <th className="px-4 py-3">{t('Host Mirror', 'Mirror Host')}</th>
                    <th className="px-4 py-3">{t('Status HTTP', 'HTTP Status')}</th>
                    <th className="px-4 py-3 text-right">{t('Latensi', 'Latency')}</th>
                    <th className="px-4 py-3">{t('Retensi', 'Retention')}</th>
                    <th className="px-4 py-3 text-right">{t('Tautan', 'Link')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#232732]">
                  {bundle.mirrors.map((mirror) => {
                    const isDead = mirror.status === 'dead';
                    return (
                      <tr
                        key={mirror.id}
                        className={`transition-colors ${
                          isDead
                            ? 'bg-slate-50/50 opacity-75 dark:bg-[#0B0E14]/50'
                            : 'hover:bg-slate-50/70 dark:hover:bg-[#171B24]/60'
                        }`}
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                            <span>{mirror.hostName}</span>
                            {mirror.isPrimaryFailover && (
                              <span className="font-mono text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                                · {t('Prioritas #1', 'Primary #1')}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                            {mirror.domain}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-1.5 text-xs font-medium">
                            {mirror.status === 'alive' ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  {t('Aktif', 'Alive')} {mirror.httpStatus ? `(${mirror.httpStatus})` : ''}
                                </span>
                              </>
                            ) : mirror.status === 'degraded' ? (
                              <>
                                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                                <span className="text-amber-700 dark:text-amber-400">
                                  {t('Terbatas', 'Degraded')} {mirror.httpStatus ? `(${mirror.httpStatus})` : ''}
                                </span>
                              </>
                            ) : mirror.status === 'dead' ? (
                              <>
                                <XCircle className="h-3.5 w-3.5 text-red-500" />
                                <span className="text-red-600 dark:text-red-400">
                                  {t('Mati — Dilewati', 'Dead — Skipped')}{' '}
                                  {mirror.httpStatus ? `(${mirror.httpStatus})` : ''}
                                </span>
                              </>
                            ) : (
                              <span className="text-slate-500">{t('Belum dicek', 'Unchecked')}</span>
                            )}
                          </div>
                          {mirror.errorMessage && (
                            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {mirror.errorMessage}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {mirror.latencyMs !== null ? `${mirror.latencyMs} ms` : '—'}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                          {mirror.retention}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleCopy(mirror.url, mirror.id)}
                              aria-label={t(`Salin URL ${mirror.hostName}`, `Copy ${mirror.hostName} URL`)}
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-300 dark:hover:bg-[#171B24]"
                            >
                              {copiedId === mirror.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <a
                              href={mirror.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex h-8 items-center gap-1 rounded-md px-3 text-xs font-medium transition-colors ${
                                isDead
                                  ? 'border border-slate-200 text-slate-500 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-400'
                                  : 'border border-slate-300 text-slate-900 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-100 dark:hover:bg-[#171B24]'
                              }`}
                            >
                              <span>{t('Unduh', 'Download')}</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Share & Export Snippets */}
          <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#101319]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                {t('Bagikan & Ekspor Daftar Tautan', 'Share & Export Mirror Links')}
              </h2>
              <div className="flex flex-wrap items-center gap-1">
                {(['bundle', 'links', 'markdown', 'bbcode', 'html'] as ExportFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setExportFormat(fmt)}
                    className={`rounded px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                      exportFormat === fmt
                        ? 'bg-slate-900 text-white dark:bg-blue-600'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-[#171B24]'
                    }`}
                  >
                    {fmt === 'bundle' ? t('Tautan Bundel', 'Bundle URL') : fmt}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-start">
              <pre className="flex-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:border-[#232732] dark:bg-[#0B0E14] dark:text-slate-200">
                {exportOutput}
              </pre>
              <button
                type="button"
                onClick={() => void handleCopy(exportOutput, 'share-export')}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
              >
                {copiedId === 'share-export' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-500" />
                    <span>{t('Tersalin', 'Copied')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>{t('Salin', 'Copy')}</span>
                  </>
                )}
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
