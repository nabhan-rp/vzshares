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
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogIn,
  PauseCircle,
  RefreshCw,
  Shield,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { ShareAccessEvaluationResult } from '@/lib/access-policy';
import {
  formatBytes,
  formatDateTimeWib,
  formatInteger,
  formatMirrorExports,
  type ExportFormat,
  type PublicShareBundle,
} from '@/lib/shares-core';
import { useApp } from './AppProviders';

export function ShareDownloadView({
  initialBundle,
  initiallyLocked,
  initialAccess,
  initialKey,
}: {
  initialBundle: PublicShareBundle;
  initiallyLocked: boolean;
  initialAccess?: ShareAccessEvaluationResult | null;
  initialKey?: string;
}) {
  const { t, locale, setAccountModalOpen } = useApp();
  const [bundle, setBundle] = useState<PublicShareBundle>(initialBundle);
  const [locked, setLocked] = useState<boolean>(initiallyLocked);
  const [accessState, setAccessState] = useState<ShareAccessEvaluationResult | null>(
    initialAccess ?? null
  );
  const [passInput, setPassInput] = useState('');
  const [keyInput, setKeyInput] = useState(initialKey || '');
  const [unlockedPass, setUnlockedPass] = useState('');
  const [unlockedKey, setUnlockedKey] = useState(initialKey || '');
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

  const isOwnerBypass = accessState?.code === 'owner_bypass';
  const isPausedGate = locked && accessState?.code === 'paused';
  const isExpiredGate = locked && accessState?.code === 'expired';
  const isSsoGate = locked && accessState?.code === 'sso_required';
  const isAllowlistDenied = locked && accessState?.code === 'email_not_allowed';
  const needsKeyInput = Boolean(locked && (accessState?.needsKey || bundle.requireKey));
  const needsPinInput = Boolean(locked && (accessState?.needsPin || bundle.hasPassword));

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    if (needsKeyInput && !keyInput.trim()) {
      setUnlockError(
        t('Masukkan Kunci Undangan (?key=...) terlebih dahulu.', 'Please enter the Personal Invite Key (?key=...).')
      );
      return;
    }
    if (needsPinInput && !passInput.trim()) {
      setUnlockError(t('Masukkan PIN / kata sandi bundel terlebih dahulu.', 'Please enter the bundle PIN / password.'));
      return;
    }

    setUnlocking(true);
    try {
      const res = await fetch(`/api/v1/shares/${encodeURIComponent(bundle.slug)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: passInput,
          key: keyInput.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        bundle?: PublicShareBundle;
        access?: ShareAccessEvaluationResult;
        error?: string;
      };
      if (!res.ok || !data.bundle) {
        if (data.access) setAccessState(data.access);
        setUnlockError(data.error || t('Akses ditolak. Periksa PIN atau kunci undangan Anda.', 'Access denied. Check your PIN or invite key.'));
        return;
      }
      setBundle(data.bundle);
      setAccessState(data.access ?? null);
      setUnlockedPass(passInput);
      setUnlockedKey(keyInput.trim());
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
        const params = new URLSearchParams();
        if (unlockedPass) params.set('password', unlockedPass);
        if (unlockedKey) params.set('key', unlockedKey);
        const qs = params.toString();
        const detailUrl = `/api/v1/shares/${encodeURIComponent(bundle.slug)}${qs ? `?${qs}` : ''}`;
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

  const resolveDownloadHref = useMemo(() => {
    const params = new URLSearchParams({ redirect: '1' });
    if (unlockedPass) params.set('password', unlockedPass);
    if (unlockedKey) params.set('key', unlockedKey);
    return `/api/v1/shares/${encodeURIComponent(bundle.slug)}/resolve?${params.toString()}`;
  }, [bundle.slug, unlockedPass, unlockedKey]);

  const formattedCheckedAt = formatDateTimeWib(bundle.lastCheckedAt, locale, true);

  const exportOutput = useMemo(
    () => formatMirrorExports(bundle, exportFormat),
    [bundle, exportFormat]
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-5 flex items-center justify-between gap-4">
        <Link
          href={isOwnerBypass ? '/dashboard' : '/bundles'}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>
            {isOwnerBypass
              ? t('Kembali ke Dashboard Pemilik', 'Back to Owner Dashboard')
              : t('Kembali ke Direktori Publik', 'Back to Public Directory')}
          </span>
        </Link>

        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
          shares.vz.gay/s/{bundle.slug}
        </span>
      </div>

      {/* Owner Bypass Banner */}
      {isOwnerBypass && (
        <div
          role="status"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>
              {t(
                'Mode Pemilik Aktif — gerbang privasi/PIN/jeda dilewati otomatis untuk akun Anda.',
                'Owner Mode Active — privacy, PIN, and pause gates are bypassed automatically for your account.'
              )}
              {bundle.isActive === false && (
                <strong className="ml-1.5 text-amber-700 dark:text-amber-300">
                  ({t('Sedang Dijeda untuk Pengunjung', 'Currently Paused for Visitors')})
                </strong>
              )}
            </span>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700"
          >
            <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('Kelola di Dashboard', 'Manage in Dashboard')}</span>
          </Link>
        </div>
      )}

      {/* Main File & Auto-Failover Header Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-[#232732] dark:bg-[#101319]">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>{bundle.fileName}</span>
              <span>·</span>
              <span className="font-mono tabular-nums">{formatBytes(bundle.fileSizeBytes)}</span>
              <span>·</span>
              <span className="font-mono tabular-nums">
                {formatInteger(bundle.downloads, locale)} {t('unduhan', 'downloads')}
              </span>
              {bundle.visibility === 'stealth' && (
                <>
                  <span>·</span>
                  <span className="font-mono text-amber-600 dark:text-amber-400">Stealth</span>
                </>
              )}
              {bundle.visibility === 'private' && (
                <>
                  <span>·</span>
                  <span className="font-mono text-violet-600 dark:text-violet-400">
                    {t('Privat', 'Private')}
                  </span>
                </>
              )}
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
                <span className="max-w-[320px] truncate sm:max-w-md">{bundle.sha256}</span>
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

      {/* Access Policy Gates OR Full Mirror Table + Share Exports */}
      {isPausedGate ? (
        <section className="mt-6 rounded-xl border border-amber-200 bg-white p-8 text-center dark:border-amber-900/50 dark:bg-[#101319]">
          <PauseCircle className="mx-auto h-8 w-8 text-amber-500" aria-hidden="true" />
          <h2 className="mt-3 font-display text-lg font-bold text-slate-950 dark:text-white">
            {t('Tautan Sedang Dijeda Sementara', 'Link Temporarily Paused')}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
            {t(
              'Pemilik menonaktifkan tautan ini untuk sementara waktu. Silakan coba kembali nanti.',
              'The owner has temporarily paused this link. Please check back later.'
            )}
          </p>
        </section>
      ) : isExpiredGate ? (
        <section className="mt-6 rounded-xl border border-red-200 bg-white p-8 text-center dark:border-red-900/50 dark:bg-[#101319]">
          <XCircle className="mx-auto h-8 w-8 text-red-500" aria-hidden="true" />
          <h2 className="mt-3 font-display text-lg font-bold text-slate-950 dark:text-white">
            {t('Masa Aktif Tautan Telah Berakhir', 'Share Link Expired')}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
            {t(
              'Tautan bundel ini melewati batas masa aktif yang ditetapkan pemiliknya.',
              'This bundle link has passed the expiration date set by its owner.'
            )}
          </p>
        </section>
      ) : isSsoGate ? (
        <section className="mt-6 rounded-xl border border-violet-200 bg-white p-8 text-center dark:border-violet-900/50 dark:bg-[#101319]">
          <Shield className="mx-auto h-8 w-8 text-violet-600 dark:text-violet-400" aria-hidden="true" />
          <h2 className="mt-3 font-display text-lg font-bold text-slate-950 dark:text-white">
            {t('Tautan Privat — Wajib Masuk Akun VZ', 'Private Link — VZ Account Required')}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
            {t(
              'Tautan ini dibatasi khusus pengguna yang masuk dengan Akun VZ (accounts.vz.gay).',
              'This link is restricted to signed-in VZ Accounts users.'
            )}
          </p>
          <button
            type="button"
            onClick={() => setAccountModalOpen(true)}
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>{t('Masuk dengan Akun VZ', 'Sign in with VZ Accounts')}</span>
          </button>
        </section>
      ) : isAllowlistDenied ? (
        <section className="mt-6 rounded-xl border border-red-200 bg-white p-8 text-center dark:border-red-900/50 dark:bg-[#101319]">
          <Shield className="mx-auto h-8 w-8 text-red-500" aria-hidden="true" />
          <h2 className="mt-3 font-display text-lg font-bold text-slate-950 dark:text-white">
            {t('Email Tidak Terdaftar di Allowlist', 'Email Not on Allowlist')}
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
            {t(
              'Akun VZ yang sedang Anda gunakan tidak termasuk dalam daftar email yang diizinkan pemilik bundel ini.',
              'Your current VZ Account email is not on the allowlist configured by the bundle owner.'
            )}
          </p>
        </section>
      ) : locked ? (
        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-6 text-center dark:border-[#232732] dark:bg-[#101319]">
          {needsKeyInput && !needsPinInput ? (
            <KeyRound className="mx-auto h-7 w-7 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          ) : (
            <Lock className="mx-auto h-7 w-7 text-amber-500" aria-hidden="true" />
          )}
          <h2 className="mt-3 font-display text-lg font-bold text-slate-950 dark:text-white">
            {needsKeyInput && needsPinInput
              ? t('Bundel Ini Memerlukan Kunci Undangan & PIN', 'Invite Key & PIN Required')
              : needsKeyInput
                ? t('Bundel Ini Memerlukan Kunci Undangan Pribadi', 'Personal Invite Key Required')
                : t('Bundel Ini Dilindungi PIN / Sandi', 'This Bundle is PIN / Password Protected')}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
            {accessState
              ? locale === 'en'
                ? accessState.messageEn
                : accessState.messageId
              : t(
                  'Masukkan kredensial untuk membuka daftar mirror dan tombol unduh auto-failover.',
                  'Enter credentials to unlock mirror URLs and auto-failover downloads.'
                )}
          </p>

          <form onSubmit={handleUnlock} className="mx-auto mt-5 flex max-w-md flex-col gap-3">
            {needsKeyInput && (
              <div>
                <label htmlFor="unlock-key" className="sr-only">
                  {t('Kunci undangan pribadi', 'Personal invite key')}
                </label>
                <input
                  id="unlock-key"
                  type="text"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder={t('Tempel kunci undangan (pk_...)', 'Paste invite key (pk_...)')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
                />
              </div>
            )}
            {needsPinInput && (
              <div>
                <label htmlFor="unlock-pass" className="sr-only">
                  {t('PIN atau kata sandi bundel', 'Bundle PIN or password')}
                </label>
                <input
                  id="unlock-pass"
                  type="password"
                  value={passInput}
                  onChange={(e) => setPassInput(e.target.value)}
                  placeholder={t('Masukkan PIN / kata sandi...', 'Enter PIN / password...')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={unlocking}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 dark:hover:bg-blue-500"
            >
              {unlocking ? t('Membuka...', 'Unlocking...') : t('Buka Bundel', 'Unlock Bundle')}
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
