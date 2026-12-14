'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Copy,
  Edit3,
  EyeOff,
  FolderSync,
  Globe,
  History,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogIn,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  formatBytes,
  formatDateTimeWib,
  formatInteger,
  type PublicShareBundle,
  type ShareSlugTombstone,
} from '@/lib/shares-core';
import { AccountVaultPanel } from './AccountVaultPanel';
import { useApp } from './AppProviders';
import { AccessKeysModal, ConfirmActionModal, EditLinkModal } from './DashboardModals';

interface DashboardSummary {
  total: number;
  active: number;
  paused: number;
  publicCount: number;
  stealthCount: number;
  privateCount: number;
  tombstonesCount: number;
  totalDownloads: number;
}

type DashboardTab = 'links' | 'history' | 'vault';

function getPrivacyBadge(bundle: PublicShareBundle, t: (id: string, en: string) => string) {
  if (bundle.visibility === 'private') {
    if (bundle.accessMode === 'allowlist') {
      return {
        label: t('Privat · Allowlist', 'Private · Allowlist'),
        cls: 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900/60 dark:bg-violet-950/40 dark:text-violet-300',
        icon: Shield,
      };
    }
    if (bundle.accessMode === 'sso_only') {
      return {
        label: t('Privat · SSO VZ', 'Private · VZ SSO'),
        cls: 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900/60 dark:bg-violet-950/40 dark:text-violet-300',
        icon: Shield,
      };
    }
    return {
      label: t('Privat · Kunci', 'Private · Key'),
      cls: 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900/60 dark:bg-violet-950/40 dark:text-violet-300',
      icon: KeyRound,
    };
  }
  if (bundle.visibility === 'stealth') {
    return bundle.hasPassword
      ? {
          label: t('Stealth · PIN', 'Stealth · PIN'),
          cls: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300',
          icon: EyeOff,
        }
      : {
          label: t('Stealth · Terbuka', 'Stealth · Open'),
          cls: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-[#2C3240] dark:bg-[#171B24] dark:text-slate-300',
          icon: EyeOff,
        };
  }
  return bundle.hasPassword
    ? {
        label: t('Publik · PIN', 'Public · PIN'),
        cls: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300',
        icon: Lock,
      }
    : {
        label: t('Publik · Terbuka', 'Public · Open'),
        cls: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300',
        icon: Globe,
      };
}

export function DashboardWorkspace() {
  const { t, locale, user, setAccountModalOpen } = useApp();
  const [activeTab, setActiveTab] = useState<DashboardTab>('links');
  const [bundles, setBundles] = useState<PublicShareBundle[]>([]);
  const [tombstones, setTombstones] = useState<ShareSlugTombstone[]>([]);
  const [serverSummary, setServerSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused' | 'public' | 'stealth' | 'private'>('all');
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [editingBundle, setEditingBundle] = useState<PublicShareBundle | null>(null);
  const [keysBundle, setKeysBundle] = useState<PublicShareBundle | null>(null);
  const [confirmState, setConfirmState] = useState<{
    type: 'rotate' | 'revoke';
    bundle: PublicShareBundle;
  } | null>(null);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (!user) {
      setLoading(false);
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/v1/dashboard/links', { cache: 'no-store' });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        setErrorMsg(err.error || t('Gagal memuat data dashboard.', 'Failed to load dashboard data.'));
        return;
      }
      const data = (await res.json()) as {
        bundles?: PublicShareBundle[];
        tombstones?: ShareSlugTombstone[];
        summary?: DashboardSummary;
      };
      setBundles(data.bundles || []);
      setTombstones(data.tombstones || []);
      setServerSummary(data.summary ?? null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDashboard(false);
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDashboard]);

  // Always compute fresh KPI summary locally as fallback & keep in sync with mutations
  const summary: DashboardSummary = useMemo(() => {
    const computed: DashboardSummary = {
      total: bundles.length,
      active: bundles.filter((b) => b.isActive !== false && !b.isRevoked).length,
      paused: bundles.filter((b) => b.isActive === false && !b.isRevoked).length,
      publicCount: bundles.filter((b) => (b.visibility ?? 'public') === 'public').length,
      stealthCount: bundles.filter((b) => b.visibility === 'stealth').length,
      privateCount: bundles.filter((b) => b.visibility === 'private').length,
      tombstonesCount: tombstones.filter((tb) => !tb.reclaimedAt).length,
      totalDownloads: bundles.reduce((sum, b) => sum + (Number(b.downloads) || 0), 0),
    };
    if (serverSummary && bundles.length === serverSummary.total && tombstones.filter((tb) => !tb.reclaimedAt).length === serverSummary.tombstonesCount) {
      return serverSummary;
    }
    return computed;
  }, [bundles, tombstones, serverSummary]);

  const filteredBundles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bundles.filter((b) => {
      if (statusFilter === 'active' && b.isActive === false) return false;
      if (statusFilter === 'paused' && b.isActive !== false) return false;
      if (statusFilter === 'public' && (b.visibility ?? 'public') !== 'public') return false;
      if (statusFilter === 'stealth' && b.visibility !== 'stealth') return false;
      if (statusFilter === 'private' && b.visibility !== 'private') return false;
      if (q) {
        const hay = `${b.title} ${b.slug} ${b.fileName} ${b.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bundles, searchQuery, statusFilter]);

  const handleCopy = async (bundle: PublicShareBundle) => {
    try {
      await navigator.clipboard.writeText(bundle.canonicalUrl);
      setCopiedSlug(bundle.slug);
      setTimeout(() => setCopiedSlug(null), 1600);
    } catch {
      // ignore
    }
  };

  const handleTogglePause = async (bundle: PublicShareBundle) => {
    setBusySlug(bundle.slug);
    setNotice(null);
    setErrorMsg(null);
    const nextActive = bundle.isActive === false;
    try {
      const res = await fetch(`/api/v1/dashboard/links/${encodeURIComponent(bundle.slug)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const data = (await res.json()) as { bundle?: PublicShareBundle; error?: string };
      if (!res.ok || !data.bundle) {
        setErrorMsg(data.error || t('Gagal mengubah status jeda.', 'Failed to toggle pause status.'));
        return;
      }
      setBundles((prev) => prev.map((b) => (b.slug === bundle.slug ? data.bundle! : b)));
      setNotice(
        nextActive
          ? t(`Tautan /s/${bundle.slug} diaktifkan kembali.`, `Link /s/${bundle.slug} resumed.`)
          : t(`Tautan /s/${bundle.slug} dijeda sementara.`, `Link /s/${bundle.slug} paused.`)
      );
    } finally {
      setBusySlug(null);
    }
  };

  const handleConfirmModalAction = async () => {
    if (!confirmState) return;
    const { type, bundle } = confirmState;
    setBusySlug(bundle.slug);
    setNotice(null);
    setErrorMsg(null);
    try {
      if (type === 'rotate') {
        const res = await fetch(`/api/v1/dashboard/links/${encodeURIComponent(bundle.slug)}/rotate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        const data = (await res.json()) as {
          bundle?: PublicShareBundle;
          oldSlug?: string;
          tombstone?: ShareSlugTombstone;
          error?: string;
        };
        if (!res.ok || !data.bundle) {
          setErrorMsg(data.error || t('Gagal merotasi slug.', 'Failed to rotate slug.'));
          return;
        }
        setBundles((prev) => prev.map((b) => (b.slug === bundle.slug ? data.bundle! : b)));
        if (data.tombstone) {
          setTombstones((prev) => [data.tombstone!, ...prev.filter((tb) => tb.slug !== data.tombstone!.slug)]);
        }
        setNotice(
          t(
            `Slug dirotasi: /s/${bundle.slug} dicabut permanen (Tombstone 410) → slug baru /s/${data.bundle.slug}.`,
            `Slug rotated: /s/${bundle.slug} tombstoned (HTTP 410) → new slug /s/${data.bundle.slug}.`
          )
        );
      } else {
        const res = await fetch(`/api/v1/dashboard/links/${encodeURIComponent(bundle.slug)}/revoke`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'revoke', reason: 'revoked_by_owner' }),
        });
        const data = (await res.json()) as { tombstone?: ShareSlugTombstone; error?: string };
        if (!res.ok) {
          setErrorMsg(data.error || t('Gagal mencabut tautan.', 'Failed to revoke link.'));
          return;
        }
        setBundles((prev) => prev.filter((b) => b.slug !== bundle.slug));
        if (data.tombstone) {
          setTombstones((prev) => [data.tombstone!, ...prev.filter((tb) => tb.slug !== data.tombstone!.slug)]);
        }
        setNotice(
          t(
            `Tautan /s/${bundle.slug} dicabut permanen dan masuk daftar Tombstone anti-reuse.`,
            `Link /s/${bundle.slug} permanently revoked and added to the Tombstone anti-reuse list.`
          )
        );
      }
      setConfirmState(null);
    } finally {
      setBusySlug(null);
    }
  };

  const handleReclaimTombstone = async (slug: string) => {
    setBusySlug(slug);
    setNotice(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/dashboard/links/${encodeURIComponent(slug)}/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reclaim' }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setErrorMsg(data.error || t('Gagal memulihkan slug.', 'Failed to reclaim slug.'));
        return;
      }
      const nowIso = new Date().toISOString();
      setTombstones((prev) =>
        prev.map((tb) => (tb.slug === slug ? { ...tb, reclaimedAt: nowIso } : tb))
      );
      setNotice(
        t(
          `Slug "${slug}" berhasil dipulihkan (Reclaimed) dan kini dapat Anda pakai ulang.`,
          `Slug "${slug}" reclaimed and can now be reused by your account.`
        )
      );
    } finally {
      setBusySlug(null);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-600 dark:border-[#232732] dark:bg-[#171B24] dark:text-blue-400">
          <LayoutDashboard className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
          {t('Dashboard Kelola Tautan Pemilik', 'Owner Link Management Dashboard')}
        </h1>
        <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          {t(
            'Masuk dengan Akun VZ untuk mengelola tautan Publik, Stealth, dan Privat, merotasi slug dengan Tombstone anti-reuse, menjeda tautan, dan membuat kunci undangan pribadi (?key=...).',
            'Sign in with VZ Accounts to manage Public, Stealth, and Private links, rotate slugs with anti-reuse Tombstones, pause links, and issue personal invite keys (?key=...).'
          )}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setAccountModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            <span>{t('Masuk dengan Akun VZ', 'Sign in with VZ Accounts')}</span>
          </button>
          <Link
            href="/bundles"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
          >
            <FolderSync className="h-4 w-4" aria-hidden="true" />
            <span>{t('Lihat Direktori Publik', 'View Public Directory')}</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="font-mono text-xs text-blue-600 dark:text-blue-400">
            {t('Kontrol Tautan Gaya VZ RTC', 'VZ RTC-Style Link Controls')} · {user.email || user.name}
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
            {t('Dashboard Kelola Tautan', 'Link Management Dashboard')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t(
              'Kelola tautan Publik, Stealth (tersembunyi dari beranda), Privat SSO/Allowlist, kunci undangan (?key=...), jeda, rotasi slug, dan Tombstone anti-reuse.',
              'Manage Public, Stealth (hidden from directory), Private SSO/Allowlist links, personal invite keys (?key=...), pausing, slug rotation, and anti-reuse Tombstones.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadDashboard(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-200 dark:hover:bg-[#171B24]"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{t('Segarkan', 'Refresh')}</span>
          </button>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0 dark:hover:bg-blue-500"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{t('Buat Tautan Baru', 'Create New Link')}</span>
          </Link>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="mt-6 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4 sm:p-5 dark:border-[#232732] dark:bg-[#101319]">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {t('Aktif / Total Tautan', 'Active / Total Links')}
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
            {summary.active} / {summary.total}
          </div>
          {summary.paused > 0 && (
            <div className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-400">
              {summary.paused} {t('dijeda', 'paused')}
            </div>
          )}
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {t('Stealth & Privat', 'Stealth & Private')}
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
            {summary.stealthCount + summary.privateCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Stealth: {summary.stealthCount} · {t('Privat', 'Private')}: {summary.privateCount}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {t('Tombstone Dicabut', 'Revoked Tombstones')}
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-red-600 dark:text-red-400">
            {summary.tombstonesCount}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {t('Anti-reuse HTTP 410', 'Anti-reuse HTTP 410')}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {t('Total Unduhan', 'Total Downloads')}
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatInteger(summary.totalDownloads, locale)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {t('Publik', 'Public')}: {summary.publicCount}
          </div>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}

      {/* Navigation Tabs + Filters */}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label={t('Tab dashboard', 'Dashboard tabs')}
          className="inline-flex w-full overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium sm:w-auto dark:border-[#232732] dark:bg-[#101319]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'links'}
            onClick={() => setActiveTab('links')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'links'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-[#171B24] dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <LayoutDashboard className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {t('Tautan Saya', 'My Links')} ({bundles.length})
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            onClick={() => setActiveTab('history')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'history'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-[#171B24] dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {t('Riwayat & Tombstone', 'History & Tombstones')} ({tombstones.length})
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'vault'}
            onClick={() => setActiveTab('vault')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 whitespace-nowrap transition-colors ${
              activeTab === 'vault'
                ? 'bg-white text-slate-950 shadow-xs dark:bg-[#171B24] dark:text-white'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('Token API & Kunci Host', 'API Tokens & Host Keys')}</span>
          </button>
        </div>

        {activeTab === 'links' && (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-52">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label={t('Cari judul atau slug tautan', 'Search link title or slug')}
                placeholder={t('Cari judul / slug...', 'Search title / slug...')}
                className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100"
              />
            </div>
            <select
              aria-label={t('Filter status atau privasi tautan', 'Filter link status or privacy')}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 sm:w-auto dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-200"
            >
              <option value="all">{t('Semua Mode', 'All Modes')}</option>
              <option value="active">{t('Aktif', 'Active')}</option>
              <option value="paused">{t('Dijeda (Pause)', 'Paused')}</option>
              <option value="public">{t('Publik', 'Public')}</option>
              <option value="stealth">{t('Stealth (Tersembunyi)', 'Stealth (Hidden)')}</option>
              <option value="private">{t('Privat (SSO / Allowlist / Kunci)', 'Private (SSO / Allowlist / Key)')}</option>
            </select>
          </div>
        )}
      </div>

      {/* Tab Content */}
      {activeTab === 'vault' ? (
        <AccountVaultPanel />
      ) : activeTab === 'history' ? (
        <div className="mt-4">
          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-400">
              <Loader2 className="mx-auto h-5 w-5 animate-spin text-blue-600" />
              <div className="mt-2">{t('Memuat riwayat Tombstone...', 'Loading Tombstone history...')}</div>
            </div>
          ) : tombstones.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-[#232732] dark:bg-[#101319]">
              <History className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                {t('Belum Ada Slug Dicabut / Tombstone', 'No Revoked Slugs / Tombstones Yet')}
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'Saat Anda merotasi slug atau mencabut tautan secara permanen, slug lama dikunci di sini (HTTP 410) agar tidak bisa diambil alih orang lain.',
                  'When you rotate a slug or permanently revoke a link, the old slug is locked here (HTTP 410) so no one else can claim it.'
                )}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#101319]">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-[#232732] dark:text-slate-400">
                    <th className="px-4 py-3">{t('Slug Lama (Tombstone)', 'Revoked Slug')}</th>
                    <th className="px-4 py-3">{t('Alasan & Pengganti', 'Reason & Replacement')}</th>
                    <th className="px-4 py-3">{t('Waktu Dicabut', 'Revoked At')}</th>
                    <th className="px-4 py-3 text-right">{t('Aksi Pemilik', 'Owner Action')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#232732]">
                  {tombstones.map((tb) => {
                    const isBusy = busySlug === tb.slug;
                    return (
                      <tr key={tb.slug} className="hover:bg-slate-50/70 dark:hover:bg-[#171B24]/60">
                        <td className="px-4 py-3.5">
                          <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                            /s/{tb.slug}
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {tb.bundleTitle}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs">
                          <span
                            className={`inline-flex rounded border px-2 py-0.5 font-medium ${
                              tb.reclaimedAt
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
                                : 'border-red-200 bg-red-50 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300'
                            }`}
                          >
                            {tb.reclaimedAt
                              ? t('Dipulihkan (Reclaimed)', 'Reclaimed')
                              : tb.reason === 'rotated'
                                ? t('Dirotasi (HTTP 410)', 'Rotated (HTTP 410)')
                                : t('Dicabut Permanen (HTTP 410)', 'Revoked (HTTP 410)')}
                          </span>
                          {tb.replacedBySlug && (
                            <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              →{' '}
                              <Link
                                href={`/s/${tb.replacedBySlug}`}
                                className="text-blue-600 hover:underline dark:text-blue-400"
                              >
                                /s/{tb.replacedBySlug}
                              </Link>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                          {formatDateTimeWib(tb.revokedAt, locale, true)}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {tb.reclaimedAt ? (
                            <span className="text-xs text-slate-400">{t('Dapat dipakai ulang', 'Reusable')}</span>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleReclaimTombstone(tb.slug)}
                              aria-label={t(`Pulihkan slug ${tb.slug}`, `Reclaim slug ${tb.slug}`)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RotateCcw className="h-3.5 w-3.5" />
                              )}
                              <span>{t('Pulihkan Slug', 'Reclaim Slug')}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4">
          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-white py-12 text-center text-sm text-slate-500 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-400">
              <Loader2 className="mx-auto h-5 w-5 animate-spin text-blue-600" />
              <div className="mt-2">{t('Memuat daftar tautan Anda...', 'Loading your links...')}</div>
            </div>
          ) : filteredBundles.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center dark:border-[#232732] dark:bg-[#101319]">
              <LayoutDashboard className="mx-auto h-7 w-7 text-slate-400" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                {bundles.length === 0
                  ? t('Belum Ada Tautan Milik Akun Anda', 'No Links Owned by Your Account Yet')
                  : t('Tidak Ada Tautan yang Cocok dengan Filter', 'No Links Match Current Filter')}
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                {bundles.length === 0
                  ? t(
                      'Unggah berkas atau gabungkan tautan mirror dengan mode Publik, Stealth, atau Privat untuk mulai mengelola dari sini.',
                      'Upload a file or combine mirror links in Public, Stealth, or Private mode to manage them here.'
                    )
                  : t(
                      'Coba ubah kata kunci pencarian atau pilih filter status lain.',
                      'Try clearing your search query or switching to another status filter.'
                    )}
              </p>
              {bundles.length === 0 && (
                <Link
                  href="/"
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t('Buat Tautan Pertama', 'Create Your First Link')}</span>
                </Link>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#101319]">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-[#232732] dark:text-slate-400">
                    <th className="px-4 py-3">{t('Tautan & Berkas', 'Link & File')}</th>
                    <th className="px-4 py-3">{t('Mode Privasi', 'Privacy Mode')}</th>
                    <th className="px-4 py-3">{t('Status & Mirror', 'Status & Mirrors')}</th>
                    <th className="px-4 py-3 text-right">{t('Unduhan', 'Downloads')}</th>
                    <th className="px-4 py-3 text-right">{t('Aksi Kelola', 'Manage')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#232732]">
                  {filteredBundles.map((bundle) => {
                    const badge = getPrivacyBadge(bundle, t);
                    const BadgeIcon = badge.icon;
                    const isPaused = bundle.isActive === false;
                    const isBusy = busySlug === bundle.slug;
                    const mirrorUncheckedOnly =
                      bundle.health.alive === 0 && bundle.health.dead === 0 && bundle.health.degraded === 0;
                    return (
                      <tr
                        key={bundle.slug}
                        className={`transition-colors ${
                          isPaused
                            ? 'bg-amber-50/30 dark:bg-amber-950/10'
                            : 'hover:bg-slate-50/70 dark:hover:bg-[#171B24]/60'
                        }`}
                      >
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                            <Link
                              href={`/s/${bundle.slug}`}
                              className="max-w-[240px] truncate hover:text-blue-600 dark:hover:text-blue-400"
                            >
                              {bundle.title}
                            </Link>
                            {bundle.requireKey && (
                              <span className="rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-blue-700 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-300">
                                ?key=
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                            /s/{bundle.slug} · {formatBytes(bundle.fileSizeBytes)}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium whitespace-nowrap ${badge.cls}`}
                          >
                            <BadgeIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{badge.label}</span>
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-xs">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 font-semibold ${
                                isPaused
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-emerald-600 dark:text-emerald-400'
                              }`}
                            >
                              {isPaused ? t('Dijeda', 'Paused') : t('Aktif', 'Active')}
                            </span>
                            <span className="text-slate-300 dark:text-slate-700">·</span>
                            {mirrorUncheckedOnly ? (
                              <span className="font-mono text-slate-500 dark:text-slate-400">
                                {bundle.health.total} {t('belum dicek', 'unchecked')}
                              </span>
                            ) : (
                              <span
                                className={`font-mono tabular-nums ${
                                  bundle.health.alive > 0
                                    ? 'text-slate-700 dark:text-slate-300'
                                    : 'text-red-600 dark:text-red-400'
                                }`}
                              >
                                {bundle.health.alive}/{bundle.health.total} {t('aktif', 'alive')}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          {formatInteger(bundle.downloads, locale)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => void handleCopy(bundle)}
                              aria-label={t(`Salin tautan ${bundle.title}`, `Copy link ${bundle.title}`)}
                              title={t('Salin tautan', 'Copy link')}
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-300 dark:hover:bg-[#171B24]"
                            >
                              {copiedSlug === bundle.slug ? (
                                <Check className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingBundle(bundle)}
                              aria-label={t(`Edit ${bundle.title}`, `Edit ${bundle.title}`)}
                              title={t('Edit judul, slug & privasi', 'Edit title, slug & privacy')}
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-300 dark:hover:bg-[#171B24]"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setKeysBundle(bundle)}
                              aria-label={t(`Kunci undangan ${bundle.title}`, `Invite keys ${bundle.title}`)}
                              title={t('Kunci undangan (?key=...)', 'Invite keys (?key=...)')}
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-300 dark:hover:bg-[#171B24]"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleTogglePause(bundle)}
                              aria-label={
                                isPaused
                                  ? t(`Aktifkan kembali ${bundle.title}`, `Resume ${bundle.title}`)
                                  : t(`Jeda sementara ${bundle.title}`, `Pause ${bundle.title}`)
                              }
                              title={isPaused ? t('Aktifkan kembali', 'Resume') : t('Jeda sementara', 'Pause')}
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-[#2C3240] dark:text-slate-300 dark:hover:bg-[#171B24]"
                            >
                              {isPaused ? (
                                <PlayCircle className="h-3.5 w-3.5 text-emerald-500" />
                              ) : (
                                <PauseCircle className="h-3.5 w-3.5 text-amber-500" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmState({ type: 'rotate', bundle })}
                              aria-label={t(`Rotasi slug ${bundle.title}`, `Rotate slug ${bundle.title}`)}
                              title={t('Rotasi slug baru (tombstone lama)', 'Rotate new slug (tombstone old)')}
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-[#2C3240] dark:text-slate-300 dark:hover:bg-[#171B24]"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmState({ type: 'revoke', bundle })}
                              aria-label={t(`Cabut permanen ${bundle.title}`, `Revoke permanently ${bundle.title}`)}
                              title={t('Cabut permanen (Tombstone 410)', 'Revoke permanently (Tombstone 410)')}
                              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-500 hover:border-red-300 hover:text-red-600 disabled:opacity-50 dark:border-[#2C3240] dark:text-slate-400 dark:hover:border-red-800 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                            <Link
                              href={`/s/${bundle.slug}`}
                              aria-label={t(`Buka tautan ${bundle.title}`, `Open link ${bundle.title}`)}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-100 dark:hover:bg-[#171B24]"
                            >
                              <span>{t('Buka', 'Open')}</span>
                              <ArrowRight className="h-3 w-3" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {editingBundle && (
        <EditLinkModal
          bundle={editingBundle}
          onClose={() => setEditingBundle(null)}
          onSaved={(updated) => {
            setBundles((prev) =>
              prev.map((b) => (b.slug === editingBundle.slug ? updated : b))
            );
            setEditingBundle(null);
            setNotice(
              t(`Perubahan untuk /s/${updated.slug} disimpan.`, `Saved changes for /s/${updated.slug}.`)
            );
          }}
        />
      )}

      {keysBundle && (
        <AccessKeysModal bundle={keysBundle} onClose={() => setKeysBundle(null)} />
      )}

      {confirmState && (
        <ConfirmActionModal
          title={
            confirmState.type === 'rotate'
              ? t('Rotasi Slug & Cabut Slug Lama?', 'Rotate Slug & Tombstone Old Slug?')
              : t('Cabut Permanen Tautan Ini?', 'Permanently Revoke This Link?')
          }
          description={
            confirmState.type === 'rotate'
              ? t(
                  `Tautan lama /s/${confirmState.bundle.slug} akan langsung dimatikan (HTTP 410 Tombstone anti-reuse) dan bundel dipindahkan ke slug baru tanpa mengunggah ulang mirror.`,
                  `Old link /s/${confirmState.bundle.slug} will immediately return HTTP 410 (anti-reuse Tombstone) and the bundle will move to a fresh slug without re-uploading mirrors.`
                )
              : t(
                  `Tautan /s/${confirmState.bundle.slug} akan dicabut permanen dan masuk daftar Tombstone anti-reuse sehingga tidak dapat dibuka lagi atau diklaim orang lain.`,
                  `Link /s/${confirmState.bundle.slug} will be permanently revoked and locked in the Tombstone anti-reuse registry.`
                )
          }
          confirmLabel={
            confirmState.type === 'rotate'
              ? t('Ya, Rotasi Slug', 'Yes, Rotate Slug')
              : t('Ya, Cabut Permanen', 'Yes, Revoke Permanently')
          }
          danger={confirmState.type === 'revoke'}
          busy={busySlug === confirmState.bundle.slug}
          onCancel={() => setConfirmState(null)}
          onConfirm={() => void handleConfirmModalAction()}
        />
      )}
    </div>
  );
}
