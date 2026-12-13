'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  KeyRound,
  Search,
  Server,
  X,
  Zap,
} from 'lucide-react';
import {
  filterMirrorHosts,
  HOST_CATALOG_STATS,
  MIRROR_HOSTS,
  type ApiKeyMode,
  type HostCategory,
  type HostSortMode,
  type HostSource,
  type MirrorHost,
} from '@/lib/hosts-registry';
import { useApp } from './AppProviders';

const API_KEYS_STORAGE_KEY = 'vzshares_host_api_keys';

type PageSizeOption = 25 | 50 | 100 | 'all';

export function HostsDirectory() {
  const { t, user } = useApp();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<HostCategory | 'all'>('all');
  const [apiMode, setApiMode] = useState<ApiKeyMode | 'all'>('all');
  const [sourceFilter, setSourceFilter] = useState<HostSource | 'all'>('all');
  const [sortBy, setSortBy] = useState<HostSortMode>('default');
  const [liveOnly, setLiveOnly] = useState(false);
  const [withUptimeOnly, setWithUptimeOnly] = useState(false);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>(25);

  const [apiKeys, setApiKeys] = useState<Record<string, string>>({});
  const [accountKeyHashes, setAccountKeyHashes] = useState<Record<string, string>>({});
  const [editingHost, setEditingHost] = useState<MirrorHost | null>(null);
  const [draftKey, setDraftKey] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const raw = localStorage.getItem(API_KEYS_STORAGE_KEY);
        if (raw) setApiKeys(JSON.parse(raw) as Record<string, string>);
      } catch {
        // ignore
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!user) {
      Promise.resolve().then(() => {
        if (active) setAccountKeyHashes({});
      });
      return () => {
        active = false;
      };
    }
    fetch('/api/v1/account/host-keys', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { credentials?: Array<{ hostId: string; keyHashPreview: string }> } | null) => {
        if (!active || !data?.credentials) return;
        const map: Record<string, string> = {};
        for (const c of data.credentials) map[c.hostId] = c.keyHashPreview;
        setAccountKeyHashes(map);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const filteredHosts = useMemo(
    () =>
      filterMirrorHosts(MIRROR_HOSTS, {
        q: query,
        category,
        apiMode,
        source: sourceFilter,
        liveOnly,
        withUptimeOnly,
        sortBy,
      }),
    [query, category, apiMode, sourceFilter, liveOnly, withUptimeOnly, sortBy]
  );

  const totalPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(filteredHosts.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const visibleHosts = useMemo(() => {
    if (pageSize === 'all') return filteredHosts;
    const start = (safePage - 1) * pageSize;
    return filteredHosts.slice(start, start + pageSize);
  }, [filteredHosts, pageSize, safePage]);

  const rangeStart = filteredHosts.length === 0 ? 0 : pageSize === 'all' ? 1 : (safePage - 1) * pageSize + 1;
  const rangeEnd =
    pageSize === 'all' ? filteredHosts.length : Math.min(filteredHosts.length, safePage * pageSize);

  const resetPageAndSet = <T,>(setter: (val: T) => void) => (val: T) => {
    setPage(1);
    setter(val);
  };

  const openKeyModal = (host: MirrorHost) => {
    setEditingHost(host);
    setDraftKey(apiKeys[host.id] || '');
  };

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHost) return;
    const host = editingHost;
    const clean = draftKey.trim();

    if (user) {
      const res = await fetch('/api/v1/account/host-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hostId: host.id, secret: clean }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          deleted?: boolean;
          credential?: { hostId: string; keyHashPreview: string };
        };
        setAccountKeyHashes((prev) => {
          const next = { ...prev };
          if (data.deleted || !data.credential) delete next[host.id];
          else next[host.id] = data.credential.keyHashPreview;
          return next;
        });
      }
      setSavedNotice(
        t(
          `Kunci API untuk ${host.name} disimpan terenkripsi & ter-hash di akun VZ Anda.`,
          `API key for ${host.name} saved encrypted & hashed to your VZ account.`
        )
      );
    } else {
      const next = { ...apiKeys };
      if (clean) next[host.id] = clean;
      else delete next[host.id];
      setApiKeys(next);
      try {
        localStorage.setItem(API_KEYS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      setSavedNotice(
        t(
          `Kunci API untuk ${host.name} diperbarui di peramban Anda.`,
          `API key for ${host.name} saved locally in your browser.`
        )
      );
    }

    setEditingHost(null);
    setTimeout(() => setSavedNotice(null), 3200);
  };

  const categoryLabels: Record<HostCategory | 'all', string> = {
    all: t('Semua Kategori', 'All Categories'),
    file: t('Berkas Umum', 'General File'),
    temp: t('Sementara', 'Temporary'),
    image: t('Gambar', 'Image'),
    video: t('Video', 'Video'),
    multi: t('Multi-Mirror', 'Multi-Mirror'),
  };

  const sourceTabs: Array<{ key: HostSource | 'all'; label: string; count: number }> = [
    { key: 'all', label: t('Semua Sumber', 'All Sources'), count: HOST_CATALOG_STATS.total },
    { key: 'VZ Ecosystem', label: 'VZ Ecosystem', count: HOST_CATALOG_STATS.vzEcosystem },
    { key: 'Mirrored.to', label: 'Mirrored.to', count: HOST_CATALOG_STATS.mirroredTo },
    { key: 'PolyUploader', label: 'PolyUploader', count: HOST_CATALOG_STATS.polyUploader },
    { key: 'z-o-o-m.eu', label: 'z-o-o-m.eu', count: HOST_CATALOG_STATS.zoomEu },
  ];

  const totalSavedKeys = new Set([
    ...Object.keys(apiKeys),
    ...Object.keys(accountKeyHashes),
  ]).size;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
            {t('Direktori Endpoint Mirror Publik', 'Public Mirror Endpoint Directory')}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            {t(
              `Katalog gabungan terverifikasi dari VZ Files, PolyUploader (${HOST_CATALOG_STATS.polyUploader}), z-o-o-m.eu (${HOST_CATALOG_STATS.zoomEu}), dan Mirrored.to (${HOST_CATALOG_STATS.mirroredTo}) — total ${HOST_CATALOG_STATS.total} endpoint unik.`,
              `Verified merged directory from VZ Files, PolyUploader (${HOST_CATALOG_STATS.polyUploader}), z-o-o-m.eu (${HOST_CATALOG_STATS.zoomEu}), and Mirrored.to (${HOST_CATALOG_STATS.mirroredTo}) — ${HOST_CATALOG_STATS.total} unique endpoints.`
            )}
          </p>
        </div>

        <div className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
          {HOST_CATALOG_STATS.liveConnectors} {t('unggah langsung', 'direct upload')} · {totalSavedKeys}{' '}
          {t('kunci tersimpan', 'keys saved')}
        </div>
      </div>

      {/* Source Tabs Strip — clean segmented tabs matching vz.gay directory */}
      <div
        role="tablist"
        aria-label={t('Filter sumber katalog mirror', 'Filter mirror catalog source')}
        className="mt-5 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-4 dark:border-[#232732]"
      >
        {sourceTabs.map((tab) => {
          const active = sourceFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setPage(1);
                setSourceFilter(tab.key);
              }}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-300 dark:hover:bg-[#171B24]'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  active ? 'text-blue-100' : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Category SEO Directory Links */}
      <nav
        aria-label={t('Jelajahi halaman kategori mirror', 'Browse mirror category pages')}
        className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-400"
      >
        <span className="font-medium text-slate-500 dark:text-slate-500">
          {t('Halaman Kategori:', 'Category Pages:')}
        </span>
        {(['file', 'temp', 'image', 'video', 'multi'] as HostCategory[]).map((catKey) => (
          <Link
            key={catKey}
            href={`/hosts/category/${catKey}`}
            className="font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            {categoryLabels[catKey]}
          </Link>
        ))}
      </nav>

      {savedNotice && (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
        >
          <Check className="h-4 w-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="mt-5 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:flex-wrap sm:items-center dark:border-[#232732] dark:bg-[#101319]">
        <div className="relative flex-1 min-w-[220px]">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <label htmlFor="host-search" className="sr-only">
            {t('Cari nama atau domain mirror', 'Search mirror name or domain')}
          </label>
          <input
            id="host-search"
            type="search"
            value={query}
            onChange={(e) => resetPageAndSet(setQuery)(e.target.value)}
            placeholder={t(
              'Cari 841 host (misal: vz files, fileditch, byse.sx, vidara, gofile, 1fichier)...',
              'Search 841 hosts (e.g. vz files, fileditch, byse.sx, vidara, gofile, 1fichier)...'
            )}
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="host-category" className="sr-only">
            {t('Filter kategori', 'Filter category')}
          </label>
          <select
            id="host-category"
            value={category}
            onChange={(e) => resetPageAndSet(setCategory)(e.target.value as HostCategory | 'all')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-200"
          >
            {(Object.keys(categoryLabels) as Array<HostCategory | 'all'>).map((cat) => (
              <option key={cat} value={cat}>
                {categoryLabels[cat]}
              </option>
            ))}
          </select>

          <label htmlFor="host-apimode" className="sr-only">
            {t('Filter mode API', 'Filter API key mode')}
          </label>
          <select
            id="host-apimode"
            value={apiMode}
            onChange={(e) => resetPageAndSet(setApiMode)(e.target.value as ApiKeyMode | 'all')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-200"
          >
            <option value="all">{t('Semua Mode Kunci', 'All Key Modes')}</option>
            <option value="no">{t('Tanpa Kunci API', 'No API Key')}</option>
            <option value="optional">{t('Kunci API Opsional', 'Optional API Key')}</option>
            <option value="required">{t('Perlu Kunci API', 'API Key Required')}</option>
          </select>

          <label htmlFor="host-sort" className="sr-only">
            {t('Urutkan daftar mirror', 'Sort mirror list')}
          </label>
          <select
            id="host-sort"
            value={sortBy}
            onChange={(e) => resetPageAndSet(setSortBy)(e.target.value as HostSortMode)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-200"
          >
            <option value="default">{t('Urutan Prioritas', 'Priority Order')}</option>
            <option value="uptime">{t('Rasio Sukses 12 Jam', '12h Success Rate')}</option>
            <option value="size">{t('Ukuran Maksimal', 'Max File Size')}</option>
            <option value="name">{t('Nama A–Z', 'Name A–Z')}</option>
          </select>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 dark:border-[#2C3240] dark:text-slate-200">
            <input
              type="checkbox"
              checked={liveOnly}
              onChange={(e) => resetPageAndSet(setLiveOnly)(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-blue-600"
            />
            <span>{t('Unggah Langsung', 'Direct Upload')}</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 dark:border-[#2C3240] dark:text-slate-200">
            <input
              type="checkbox"
              checked={withUptimeOnly}
              onChange={(e) => resetPageAndSet(setWithUptimeOnly)(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-blue-600"
            />
            <span>{t('Ada Statistik Uptime', 'With Uptime Stats')}</span>
          </label>
        </div>
      </div>

      {/* Pagination & Count Row */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600 dark:text-slate-400">
        <div className="font-mono tabular-nums">
          {t(
            `Menampilkan ${rangeStart}–${rangeEnd} dari ${filteredHosts.length} host · Halaman ${safePage} / ${totalPages}`,
            `Showing ${rangeStart}–${rangeEnd} of ${filteredHosts.length} hosts · Page ${safePage} / ${totalPages}`
          )}
        </div>

        <div className="flex items-center gap-2">
          <span>{t('Per halaman:', 'Per page:')}</span>
          {([25, 50, 100, 'all'] as PageSizeOption[]).map((opt) => (
            <button
              key={String(opt)}
              type="button"
              onClick={() => {
                setPage(1);
                setPageSize(opt);
              }}
              className={`rounded-md px-2 py-1 font-mono text-xs transition-colors ${
                pageSize === opt
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                  : 'border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-[#232732] dark:text-slate-300 dark:hover:bg-[#171B24]'
              }`}
            >
              {opt === 'all' ? t('Semua', 'All') : opt}
            </button>
          ))}
        </div>
      </div>

      {/* Host Table */}
      <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#101319]">
        <table className="w-full min-w-[840px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-[#232732] dark:text-slate-400">
              <th className="px-4 py-3">{t('Endpoint Mirror & Sumber', 'Mirror Endpoint & Source')}</th>
              <th className="px-4 py-3">{t('Kategori', 'Category')}</th>
              <th className="px-4 py-3 text-right">{t('Maks. Ukuran', 'Max Size')}</th>
              <th className="px-4 py-3">{t('Retensi', 'Retention')}</th>
              <th className="px-4 py-3">{t('Status Sukses (12j / 1j)', 'Upload Status (12h / 1h)')}</th>
              <th className="px-4 py-3">{t('Kunci API', 'API Key')}</th>
              <th className="px-4 py-3 text-right">{t('Pengaturan', 'Configure')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-[#232732]">
            {visibleHosts.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  {t('Tidak ada host yang cocok dengan pencarian Anda.', 'No mirror hosts match your current filter.')}
                </td>
              </tr>
            ) : (
              visibleHosts.map((host) => {
                const hasSavedKey = Boolean(accountKeyHashes[host.id] || apiKeys[host.id]);
                const isVz = host.sources.includes('VZ Ecosystem');
                const hasUptime = typeof host.uptime12h === 'number';
                const uptimeColor =
                  (host.uptime12h ?? 0) >= 90
                    ? 'bg-emerald-500'
                    : (host.uptime12h ?? 0) >= 65
                      ? 'bg-amber-500'
                      : 'bg-rose-500';
                return (
                  <tr
                    key={host.id}
                    className="transition-colors hover:bg-slate-50/70 dark:hover:bg-[#171B24]/60"
                  >
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium text-slate-900 dark:text-white">
                        <Link
                          href={`/hosts/${host.id}`}
                          className="hover:text-blue-600 hover:underline dark:hover:text-blue-400"
                        >
                          {host.name}
                        </Link>
                        {isVz && (
                          <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            · {t('Ekosistem VZ', 'VZ Ecosystem')}
                          </span>
                        )}
                        {host.liveConnector && (
                          <span
                            title={t('Mendukung unggah paralel langsung', 'Supports direct parallel upload')}
                            className="inline-flex items-center gap-0.5 text-xs font-medium text-blue-600 dark:text-blue-400"
                          >
                            <Zap className="h-3 w-3" aria-hidden="true" />
                            <span>{t('Langsung', 'Direct')}</span>
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                        <a
                          href={host.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 hover:text-blue-600 hover:underline dark:hover:text-blue-400"
                        >
                          <span>{host.domain}</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                        <span className="text-slate-400 dark:text-slate-500">· {host.source}</span>
                        {host.unstable && (
                          <span className="text-amber-600 dark:text-amber-400">
                            · {t('Sering terbatas', 'Often rate-limited')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs capitalize text-slate-600 dark:text-slate-300">
                      {categoryLabels[host.category]}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      {host.maxSizeLabel}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {host.retention}
                    </td>
                    <td className="px-4 py-3">
                      {hasUptime ? (
                        <div className="min-w-[130px]">
                          <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
                            <span>{host.uptime12h}%</span>
                            <span className="text-slate-400 dark:text-slate-500">
                              1j: {host.uptime1h ?? 0}%
                            </span>
                          </div>
                          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#232732]">
                            <div
                              className={`h-full rounded-full ${uptimeColor}`}
                              style={{ width: `${Math.max(4, Math.min(100, host.uptime12h ?? 0))}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                          <Activity className="h-3 w-3 text-slate-400" aria-hidden="true" />
                          <span>{host.reliability}/100</span>
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {host.apiMode === 'no' ? (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {t('Tidak perlu', 'Not required')}
                        </span>
                      ) : host.apiMode === 'optional' ? (
                        <span className="text-slate-600 dark:text-slate-300">
                          {hasSavedKey ? t('Tersimpan', 'Configured') : t('Opsional', 'Optional')}
                        </span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">
                          {hasSavedKey ? t('Tersimpan', 'Configured') : t('Diperlukan', 'Required')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {host.apiMode !== 'no' ? (
                        <button
                          type="button"
                          onClick={() => openKeyModal(host)}
                          aria-label={t(`Atur kunci API untuk ${host.name}`, `Configure API key for ${host.name}`)}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
                        >
                          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{hasSavedKey ? t('Ubah Kunci', 'Edit Key') : t('Atur Kunci', 'Set Key')}</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                          <Server className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t('Siap', 'Ready')}</span>
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom Pagination Controls */}
      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-200 dark:hover:bg-[#171B24]"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t('Sebelumnya', 'Previous')}</span>
          </button>

          <span className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {safePage} / {totalPages}
          </span>

          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-200 dark:hover:bg-[#171B24]"
          >
            <span>{t('Berikutnya', 'Next')}</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Host API Key Modal */}
      {editingHost && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="host-key-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingHost(null);
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#232732] dark:bg-[#101319]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="host-key-modal-title"
                  className="font-display text-lg font-bold text-slate-900 dark:text-white"
                >
                  {t(`Kunci API ${editingHost.name}`, `${editingHost.name} API Key`)}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {user
                    ? t(
                        'Disimpan terenkripsi & ter-hash di akun VZ Anda untuk autentikasi saat mengunggah ke host ini.',
                        'Stored encrypted & hashed in your VZ account for authentication when uploading to this host.'
                      )
                    : t(
                        'Disimpan secara lokal di peramban Anda untuk autentikasi saat mengunggah ke host ini.',
                        'Stored locally in your browser and sent only when uploading to this specific host.'
                      )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingHost(null)}
                aria-label={t('Tutup dialog kunci API', 'Close API key dialog')}
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#171B24]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveKey} className="mt-4 space-y-4">
              <div>
                <label htmlFor="host-key-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('Token / Userhash / Kunci API', 'Token / Userhash / API Key')}
                </label>
                <input
                  id="host-key-input"
                  type="password"
                  value={draftKey}
                  onChange={(e) => setDraftKey(e.target.value)}
                  placeholder={t('Tempel kunci API dari akun host Anda...', 'Paste your host API key...')}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingHost(null)}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
                >
                  {t('Batal', 'Cancel')}
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500"
                >
                  {t('Simpan Kunci', 'Save Key')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
