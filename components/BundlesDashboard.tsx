'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Clock,
  Copy,
  LayoutDashboard,
  Loader2,
  Lock,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { formatBytes, formatDateTimeWib, formatInteger, type PublicShareBundle } from '@/lib/shares-core';
import type { CronRunSnapshot } from '@/lib/shares-store';
import { AccountVaultPanel } from './AccountVaultPanel';
import { useApp } from './AppProviders';

function formatTime(iso: string | null, locale: 'id' | 'en'): string {
  return formatDateTimeWib(iso, locale, true);
}

export function BundlesDashboard({
  initialBundles,
  initialCron,
}: {
  initialBundles: PublicShareBundle[];
  initialCron: CronRunSnapshot;
}) {
  const { t, locale, user } = useApp();
  const [bundles, setBundles] = useState<PublicShareBundle[]>(initialBundles);
  const [cron, setCron] = useState<CronRunSnapshot>(initialCron);
  const [runningCron, setRunningCron] = useState(false);
  const [checkingSlug, setCheckingSlug] = useState<string | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [filterScope, setFilterScope] = useState<'all' | 'mine' | 'tokens'>('all');
  const [feedback, setFeedback] = useState<string | null>(null);

  const visibleBundles =
    filterScope === 'mine' && user
      ? bundles.filter((b) => b.ownerSub === user.sub)
      : bundles;

  const handleRunBatchCron = async () => {
    setRunningCron(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/cron/check-links', {
        method: 'POST',
        headers: { 'x-vz-manual-check': '1' },
      });
      if (res.ok) {
        const cronData = (await res.json()) as { cron?: CronRunSnapshot };
        if (cronData.cron) setCron(cronData.cron);
        const listRes = await fetch('/api/v1/shares', { cache: 'no-store' });
        if (listRes.ok) {
          const listJson = (await listRes.json()) as { bundles?: PublicShareBundle[] };
          if (listJson.bundles) setBundles(listJson.bundles);
        }
        setFeedback(
          t(
            'Pemeriksaan massal selesai — status seluruh mirror dan peringkat failover diperbarui.',
            'Batch health check complete — all mirror statuses and failover rankings refreshed.'
          )
        );
      }
    } finally {
      setRunningCron(false);
    }
  };

  const handleCheckSingle = async (slug: string) => {
    setCheckingSlug(slug);
    try {
      const res = await fetch(`/api/v1/shares/${encodeURIComponent(slug)}/check`, {
        method: 'POST',
      });
      if (res.ok) {
        const data = (await res.json()) as { bundle?: PublicShareBundle };
        if (data.bundle) {
          setBundles((prev) => prev.map((b) => (b.slug === slug ? data.bundle! : b)));
        }
      }
    } finally {
      setCheckingSlug(null);
    }
  };

  const handleDelete = async (slug: string) => {
    const res = await fetch(`/api/v1/shares/${encodeURIComponent(slug)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setBundles((prev) => prev.filter((b) => b.slug !== slug));
    }
  };

  const handleCopyLink = async (bundle: PublicShareBundle) => {
    try {
      await navigator.clipboard.writeText(bundle.canonicalUrl);
      setCopiedSlug(bundle.slug);
      setTimeout(() => setCopiedSlug(null), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Header & Batch Cron Trigger */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
            {t('Direktori Publik & Cron Link-Checker', 'Public Directory & Cron Link-Checker')}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {t(
              'Hanya menampilkan bundel berstatus Publik. Tautan Stealth & Privat dikelola secara terpisah di Dashboard Pemilik.',
              'Displays Public bundles only. Stealth & Private links are managed separately in the Owner Dashboard.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100 dark:hover:bg-[#171B24]"
          >
            <LayoutDashboard className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>{t('Dashboard Pemilik', 'Owner Dashboard')}</span>
          </Link>
          <button
            type="button"
            onClick={() => void handleRunBatchCron()}
            disabled={runningCron}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap dark:hover:bg-blue-500"
          >
            {runningCron ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {runningCron
                ? t('Memeriksa Semua Mirror...', 'Checking All Mirrors...')
                : t('Cek Kesehatan Sekarang', 'Run Health Check Now')}
            </span>
          </button>
        </div>
      </div>

      {/* Cron Link-Checker Summary Strip */}
      <div className="mt-6 grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-4 dark:border-[#232732] dark:bg-[#101319]">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {t('Pemeriksaan Terakhir', 'Last Scheduled Check')}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
            <Clock className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span className="truncate">{formatTime(cron.lastRunAt, locale)}</span>
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {t('Interval Jadwal', 'Check Interval')}
          </div>
          <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
            {t(`Setiap ${cron.intervalMinutes} menit`, `Every ${cron.intervalMinutes} min`)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {t('Mirror Aktif (200 OK)', 'Alive Mirrors (200 OK)')}
          </div>
          <div className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {cron.aliveCount} / {cron.checkedMirrors}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {t('Mirror Mati Dilewati', 'Dead Links Skipped')}
          </div>
          <div className="mt-1 font-mono text-lg font-bold tabular-nums text-red-600 dark:text-red-400">
            {cron.deadCount}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          {feedback}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="mt-6 flex items-center justify-between gap-4">
        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium dark:border-[#232732] dark:bg-[#101319]">
          <button
            type="button"
            onClick={() => setFilterScope('all')}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              filterScope === 'all'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-[#171B24] dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t('Semua Bundel', 'All Bundles')} ({bundles.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterScope('mine')}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              filterScope === 'mine'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-[#171B24] dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t('Bundel Saya', 'My Bundles')}
          </button>
          <button
            type="button"
            onClick={() => setFilterScope('tokens')}
            className={`rounded-md px-3 py-1.5 transition-colors ${
              filterScope === 'tokens'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-[#171B24] dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t('Token API & Kunci Host', 'API Tokens & Host Keys')}
          </button>
        </div>

        <Link
          href="/"
          className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
        >
          + {t('Buat Bundel Baru', 'Create New Bundle')}
        </Link>
      </div>

      {filterScope === 'tokens' ? (
        <AccountVaultPanel />
      ) : (
      /* Bundles List */
      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#101319]">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-[#232732] dark:text-slate-400">
              <th className="px-4 py-3">{t('Bundel', 'Bundle')}</th>
              <th className="px-4 py-3">{t('Status Mirror', 'Mirror Status')}</th>
              <th className="px-4 py-3">{t('Terakhir Diperiksa', 'Last Checked')}</th>
              <th className="px-4 py-3 text-right">{t('Unduhan', 'Downloads')}</th>
              <th className="px-4 py-3 text-right">{t('Aksi', 'Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-[#232732]">
            {visibleBundles.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  {filterScope === 'mine' && !user
                    ? t('Masuk dengan Akun VZ untuk melihat bundel milik Anda.', 'Sign in with VZ Accounts to view your personal bundles.')
                    : t('Belum ada bundel di daftar ini.', 'No bundles found in this view.')}
                </td>
              </tr>
            ) : (
              visibleBundles.map((bundle) => {
                const isChecking = checkingSlug === bundle.slug;
                return (
                  <tr
                    key={bundle.slug}
                    className="transition-colors hover:bg-slate-50/70 dark:hover:bg-[#171B24]/60"
                  >
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                        <Link href={`/s/${bundle.slug}`} className="hover:text-blue-600 dark:hover:text-blue-400">
                          {bundle.title}
                        </Link>
                        {bundle.hasPassword && <Lock className="h-3.5 w-3.5 text-amber-500" />}
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                        /s/{bundle.slug} · {formatBytes(bundle.fileSizeBytes)} · {bundle.ownerLabel}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs tabular-nums">
                      <span
                        className={
                          bundle.health.alive > 0
                            ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                            : 'font-semibold text-red-600 dark:text-red-400'
                        }
                      >
                        {bundle.health.alive}/{bundle.health.total} {t('aktif', 'alive')}
                      </span>
                      <span className="ml-2 text-slate-500 dark:text-slate-400">
                        ({bundle.health.availabilityPct}%)
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                      {formatTime(bundle.lastCheckedAt, locale)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      {formatInteger(bundle.downloads, locale)}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCheckSingle(bundle.slug)}
                          disabled={isChecking}
                          aria-label={t(`Periksa mirror untuk ${bundle.title}`, `Check mirrors for ${bundle.title}`)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
                        >
                          {isChecking ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                          <span>{t('Cek', 'Check')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyLink(bundle)}
                          aria-label={t(`Salin tautan ${bundle.title}`, `Copy link for ${bundle.title}`)}
                          className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-300 dark:hover:bg-[#171B24]"
                        >
                          {copiedSlug === bundle.slug ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <Link
                          href={`/s/${bundle.slug}`}
                          aria-label={t(`Buka halaman unduh ${bundle.title}`, `Open download page for ${bundle.title}`)}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-100 dark:hover:bg-[#171B24]"
                        >
                          <span>{t('Buka', 'Open')}</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                        {bundle.ownerSub !== 'vz-public' && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(bundle.slug)}
                            aria-label={t(`Hapus bundel ${bundle.title}`, `Delete bundle ${bundle.title}`)}
                            className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:border-red-300 hover:text-red-600 dark:border-[#2C3240] dark:text-slate-400 dark:hover:border-red-800 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
