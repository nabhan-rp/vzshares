'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Search,
  X,
} from 'lucide-react';
import {
  filterMirrorHosts,
  HOST_CATALOG_STATS,
  LIVE_CONNECTOR_HOSTS,
  MIRROR_HOSTS,
  type HostSortMode,
  type HostSource,
  type MirrorHost,
} from '@/lib/hosts-registry';
import { computeEffectiveUploadLimit } from '@/lib/upload-router';
import { useApp } from './AppProviders';

type ModalCapabilityTab = 'live' | 'no_api' | 'api_optional_or_req' | 'all';

interface MirrorPickerModalProps {
  open: boolean;
  selectedHostIds: string[];
  maxSelectable?: number;
  onToggleHost: (hostId: string) => void;
  onReplaceSelection: (hostIds: string[]) => void;
  onUseManualLink: (host: MirrorHost) => void;
  onClose: () => void;
}

export function MirrorPickerModal({
  open,
  selectedHostIds,
  maxSelectable = 20,
  onToggleHost,
  onReplaceSelection,
  onUseManualLink,
  onClose,
}: MirrorPickerModalProps) {
  const { t } = useApp();
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<ModalCapabilityTab>('live');
  const [source, setSource] = useState<HostSource | 'all'>('all');
  const [sortBy, setSortBy] = useState<HostSortMode>('default');
  const [pageSize, setPageSize] = useState<number>(15);
  const [page, setPage] = useState<number>(1);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filteredHosts = useMemo(() => {
    const base = filterMirrorHosts(MIRROR_HOSTS, {
      q: query,
      source,
      liveOnly: tab === 'live',
      apiMode: tab === 'no_api' ? 'no' : 'all',
      sortBy,
    });
    if (tab === 'api_optional_or_req') {
      return base.filter((h) => h.apiMode === 'optional' || h.apiMode === 'required');
    }
    return base;
  }, [query, tab, source, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredHosts.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const visibleHosts = filteredHosts.slice(startIdx, startIdx + pageSize);

  const effectiveLimit = useMemo(
    () => computeEffectiveUploadLimit(selectedHostIds),
    [selectedHostIds]
  );

  const noApiCount = useMemo(
    () => MIRROR_HOSTS.filter((h) => h.apiMode === 'no').length,
    []
  );
  const apiKeyCount = useMemo(
    () => MIRROR_HOSTS.filter((h) => h.apiMode === 'optional' || h.apiMode === 'required').length,
    []
  );

  const selectedSet = useMemo(() => new Set(selectedHostIds), [selectedHostIds]);

  const handleSelectPageLive = () => {
    const next = [...selectedHostIds];
    for (const h of visibleHosts) {
      if (!h.liveConnector) continue;
      if (!next.includes(h.id) && next.length < maxSelectable) {
        next.push(h.id);
      }
    }
    onReplaceSelection(next);
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:p-5"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="mirror-picker-modal-title"
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-[#232732] dark:bg-[#101319] dark:text-slate-100"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-[#232732]">
          <div>
            <h2
              id="mirror-picker-modal-title"
              className="font-display text-lg font-bold text-slate-950 dark:text-white"
            >
              {t('Pilih Endpoint Mirror', 'Select Mirror Endpoints')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">{LIVE_CONNECTOR_HOSTS.length}</span>{' '}
              {t('mirror unggah langsung', 'direct-upload mirrors')}
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">{HOST_CATALOG_STATS.total}</span>{' '}
              {t('total katalog terverifikasi', 'total verified catalog')}
              <span aria-hidden="true"> · </span>
              {t(`maks. ${maxSelectable} pilihan paralel`, `max ${maxSelectable} parallel selections`)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Tutup pemilih mirror', 'Close mirror picker')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-[#232732] dark:text-slate-400 dark:hover:bg-[#171B24] dark:hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="space-y-3 border-b border-slate-200 bg-slate-50/70 px-5 py-3.5 dark:border-[#232732] dark:bg-[#0B0E14]/70">
          {/* Capability Tabs */}
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-[#232732] dark:bg-[#101319]">
            {(
              [
                {
                  id: 'live',
                  label: t(`Unggah Langsung (${LIVE_CONNECTOR_HOSTS.length})`, `Direct Upload (${LIVE_CONNECTOR_HOSTS.length})`),
                },
                {
                  id: 'no_api',
                  label: t(`Tanpa API Key (${noApiCount})`, `No API Key (${noApiCount})`),
                },
                {
                  id: 'api_optional_or_req',
                  label: t(`API Opsional / Wajib (${apiKeyCount})`, `Optional / Required API (${apiKeyCount})`),
                },
                {
                  id: 'all',
                  label: t(`Semua Katalog (${HOST_CATALOG_STATS.total})`, `All Catalog (${HOST_CATALOG_STATS.total})`),
                },
              ] as Array<{ id: ModalCapabilityTab; label: string }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setPage(1);
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  tab === item.id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-[#171B24] dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Search + Source + Sort */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="relative sm:col-span-6">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                aria-label={t('Cari mirror berdasarkan nama atau domain', 'Search mirrors by name or domain')}
                placeholder={t(
                  'Cari host, domain, atau retensi (mis. 1fichier, bashupload, gofile)...',
                  'Search host, domain, or retention (e.g. 1fichier, bashupload, gofile)...'
                )}
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-3">
              <select
                aria-label={t('Filter sumber katalog', 'Filter catalog source')}
                value={source}
                onChange={(e) => {
                  setSource(e.target.value as HostSource | 'all');
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100"
              >
                <option value="all">{t('Semua Sumber', 'All Sources')}</option>
                <option value="VZ Ecosystem">VZ Ecosystem ({HOST_CATALOG_STATS.vzEcosystem})</option>
                <option value="Mirrored.to">Mirrored.to ({HOST_CATALOG_STATS.mirroredTo})</option>
                <option value="PolyUploader">PolyUploader ({HOST_CATALOG_STATS.polyUploader})</option>
                <option value="z-o-o-m.eu">z-o-o-m.eu ({HOST_CATALOG_STATS.zoomEu})</option>
              </select>
            </div>

            <div className="sm:col-span-3">
              <select
                aria-label={t('Urutkan daftar mirror', 'Sort mirror list')}
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as HostSortMode);
                  setPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100"
              >
                <option value="default">{t('Urutan Rekomendasi', 'Recommended Order')}</option>
                <option value="size">{t('Kapasitas Terbesar', 'Largest Capacity')}</option>
                <option value="uptime">{t('Rasio Sukses 12 Jam', '12h Success Rate')}</option>
                <option value="name">{t('Nama A–Z', 'Name A–Z')}</option>
              </select>
            </div>
          </div>

          {/* Bulk & Page Controls Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <div className="font-mono tabular-nums">
              {filteredHosts.length === 0
                ? t('0 host cocok', '0 matching hosts')
                : t(
                    `Menampilkan ${startIdx + 1}–${Math.min(startIdx + pageSize, filteredHosts.length)} dari ${filteredHosts.length} host · Hal. ${safePage}/${totalPages}`,
                    `Showing ${startIdx + 1}–${Math.min(startIdx + pageSize, filteredHosts.length)} of ${filteredHosts.length} hosts · Page ${safePage}/${totalPages}`
                  )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleSelectPageLive}
                className="font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                {t('Centang host langsung di halaman ini', 'Check direct hosts on page')}
              </button>
              <button
                type="button"
                onClick={() => onReplaceSelection(['vzfiles'])}
                className="font-medium text-slate-600 hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-slate-200"
              >
                {t('Reset ke VZ Files', 'Reset to VZ Files')}
              </button>
              <label className="inline-flex items-center gap-1.5">
                <span>{t('Per hal:', 'Per page:')}</span>
                <select
                  aria-label={t('Jumlah host per halaman', 'Hosts per page')}
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-xs text-slate-800 dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-200"
                >
                  <option value={15}>15</option>
                  <option value={30}>30</option>
                  <option value={50}>50</option>
                </select>
              </label>
            </div>
          </div>
        </div>

        {/* Scrollable Paginated List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-[#232732]">
          {visibleHosts.length === 0 ? (
            <div className="px-5 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              {t(
                'Tidak ada mirror yang cocok dengan pencarian atau filter ini.',
                'No mirrors match this search or filter.'
              )}
            </div>
          ) : (
            visibleHosts.map((host) => {
              const checked = selectedSet.has(host.id);
              const atLimit = !checked && selectedHostIds.length >= maxSelectable;

              return (
                <div
                  key={host.id}
                  className={`flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-sm transition-colors ${
                    checked
                      ? 'bg-blue-50/40 dark:bg-blue-950/20'
                      : 'hover:bg-slate-50/70 dark:hover:bg-[#171B24]/60'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {host.liveConnector ? (
                      <input
                        id={`modal-host-${host.id}`}
                        type="checkbox"
                        checked={checked}
                        disabled={atLimit}
                        onChange={() => onToggleHost(host.id)}
                        className="mt-1 h-4 w-4 shrink-0 cursor-pointer rounded border-slate-300 accent-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
                      />
                    ) : (
                      <span
                        className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-xs border border-slate-300 dark:border-[#2C3240]"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        {host.liveConnector ? (
                          <label
                            htmlFor={`modal-host-${host.id}`}
                            className="cursor-pointer font-medium text-slate-950 dark:text-white"
                          >
                            {host.name}
                          </label>
                        ) : (
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {host.name}
                          </span>
                        )}
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {host.domain}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{host.retention}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {host.apiMode === 'no'
                            ? t('Tanpa API key', 'No API key')
                            : host.apiMode === 'optional'
                              ? t('API key opsional', 'Optional API key')
                              : t('Perlu API key', 'API key required')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{host.source}</span>
                        {typeof host.uptime12h === 'number' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                              {t(`Sukses 12j: ${host.uptime12h}%`, `12h: ${host.uptime12h}%`)}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-mono text-xs font-medium tabular-nums text-slate-800 dark:text-slate-200">
                      {host.maxSizeLabel}
                    </span>
                    {host.liveConnector ? (
                      <button
                        type="button"
                        disabled={atLimit}
                        onClick={() => onToggleHost(host.id)}
                        className={`inline-flex min-w-[82px] items-center justify-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                          checked
                            ? 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-200 dark:hover:bg-[#171B24]'
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" aria-hidden="true" />}
                        <span>{checked ? t('Dipilih', 'Selected') : t('Pilih', 'Select')}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onUseManualLink(host)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium whitespace-nowrap text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-[#232732] dark:text-slate-300 dark:hover:bg-[#171B24] dark:hover:text-white"
                      >
                        <span>{t('Via Tautan', 'Via URL')}</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Pagination + Selection Summary Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 dark:border-[#232732] dark:bg-[#0B0E14]">
          {/* Pagination Buttons */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-200 dark:hover:bg-[#171B24]"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('Sebelumnya', 'Previous')}</span>
            </button>
            <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400">
              {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-200 dark:hover:bg-[#171B24]"
            >
              <span>{t('Berikutnya', 'Next')}</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Live Dynamic Size Limit + Done CTA */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="text-right text-xs">
              <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {selectedHostIds.length} {t('dipilih', 'selected')} ·{' '}
                {effectiveLimit.isUnlimited
                  ? t('Tanpa batas', 'Unlimited')
                  : t(`Maks. ${effectiveLimit.maxLabel}`, `Max ${effectiveLimit.maxLabel}`)}
              </div>
              {effectiveLimit.limitingHost && (
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t(
                    `Mengikuti batas ${effectiveLimit.limitingHost.name}`,
                    `Limited by ${effectiveLimit.limitingHost.name}`
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-blue-700 dark:hover:bg-blue-500"
            >
              {t('Terapkan Pilihan', 'Apply Selection')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
