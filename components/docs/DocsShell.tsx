'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  Check,
  Code2,
  Copy,
  Loader2,
  Play,
  Search,
  Terminal,
  X,
} from 'lucide-react';
import {
  PUBLIC_DOCS_PAGES,
  type DocCodeExample,
  type DocPage,
} from '@/lib/public-docs';
import { useApp } from '@/components/AppProviders';

function CodeTabs({ examples }: { examples: DocCodeExample[] }) {
  const [activeLang, setActiveLang] = useState<DocCodeExample['lang']>(examples[0].lang);
  const [copied, setCopied] = useState(false);

  const current = examples.find((e) => e.lang === activeLang) ?? examples[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(current.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-[#232732]">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <div className="flex items-center gap-1">
          {examples.map((ex) => (
            <button
              key={ex.lang}
              type="button"
              onClick={() => setActiveLang(ex.lang)}
              className={`rounded-md px-2.5 py-1 font-mono text-xs font-medium transition-colors ${
                ex.lang === current.lang
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {ex.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={`Copy ${current.label} snippet`}
          className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-slate-100">
        <code>{current.code}</code>
      </pre>
    </div>
  );
}

const PLAYGROUND_PRESETS = [
  {
    id: 'hosts-live',
    method: 'GET' as const,
    label: 'GET /api/v1/hosts?liveOnly=true',
    path: '/api/v1/hosts?liveOnly=true',
  },
  {
    id: 'shares-list',
    method: 'GET' as const,
    label: 'GET /api/v1/shares',
    path: '/api/v1/shares',
  },
  {
    id: 'share-detail',
    method: 'GET' as const,
    label: 'GET /api/v1/shares/vz-design-kit-2026',
    path: '/api/v1/shares/vz-design-kit-2026',
  },
  {
    id: 'share-resolve',
    method: 'GET' as const,
    label: 'GET /api/v1/shares/vz-design-kit-2026/resolve',
    path: '/api/v1/shares/vz-design-kit-2026/resolve',
  },
];

export function DocsShell({ page }: { page: DocPage }) {
  const router = useRouter();
  const { t } = useApp();

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Interactive Public REST API Runner state
  const [selectedPreset, setSelectedPreset] = useState(PLAYGROUND_PRESETS[0].id);
  const [runningApi, setRunningApi] = useState(false);
  const [apiStatus, setApiStatus] = useState<number | null>(null);
  const [apiOutput, setApiOutput] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const entries: Array<{
      pageSlug: string;
      sectionId?: string;
      title: string;
      subtitle: string;
    }> = [];

    for (const p of PUBLIC_DOCS_PAGES) {
      entries.push({
        pageSlug: p.slug,
        title: t(p.titleId, p.titleEn),
        subtitle: t(p.summaryId, p.summaryEn),
      });
      for (const s of p.sections) {
        entries.push({
          pageSlug: p.slug,
          sectionId: s.id,
          title: t(s.titleId, s.titleEn),
          subtitle: s.endpoint ? `${s.method} ${s.endpoint}` : t(p.titleId, p.titleEn),
        });
      }
    }

    if (!q) return entries.slice(0, 8);
    return entries.filter(
      (item) =>
        item.title.toLowerCase().includes(q) || item.subtitle.toLowerCase().includes(q)
    );
  }, [searchQuery, t]);

  const handleRunPlayground = async () => {
    const preset = PLAYGROUND_PRESETS.find((p) => p.id === selectedPreset) ?? PLAYGROUND_PRESETS[0];
    setRunningApi(true);
    setApiOutput(null);
    setApiStatus(null);
    try {
      const res = await fetch(preset.path, { method: preset.method, cache: 'no-store' });
      setApiStatus(res.status);
      const json = await res.json();
      setApiOutput(JSON.stringify(json, null, 2).slice(0, 2400));
    } catch {
      setApiOutput('{"error": "Request failed"}');
    } finally {
      setRunningApi(false);
    }
  };

  const groups: Array<{ id: 'panduan' | 'api-publik'; label: string; pages: DocPage[] }> = [
    {
      id: 'panduan',
      label: t('Panduan Pengguna', 'User Guide'),
      pages: PUBLIC_DOCS_PAGES.filter((p) => p.groupId === 'panduan'),
    },
    {
      id: 'api-publik',
      label: t('Referensi Public REST API', 'Public REST API'),
      pages: PUBLIC_DOCS_PAGES.filter((p) => p.groupId === 'api-publik'),
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left Mintlify-style Sidebar (3 cols) */}
        <aside className="lg:col-span-3">
          <div className="sticky top-22 space-y-5">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-800 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-400 dark:hover:border-[#323846] dark:hover:text-slate-200"
            >
              <span className="inline-flex items-center gap-2">
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('Cari dokumentasi...', 'Search docs...')}</span>
              </span>
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:border-[#2C3240] dark:bg-[#0B0E14]">
                ⌘K
              </kbd>
            </button>

            <nav aria-label={t('Navigasi dokumentasi', 'Documentation navigation')} className="space-y-5">
              {groups.map((grp) => (
                <div key={grp.id}>
                  <div className="mb-2 flex items-center gap-1.5 px-2 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                    {grp.id === 'panduan' ? (
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{grp.label}</span>
                  </div>
                  <ul className="space-y-1">
                    {grp.pages.map((p) => {
                      const active = p.slug === page.slug;
                      return (
                        <li key={p.slug}>
                          <Link
                            href={`/docs/${p.slug}`}
                            className={`block rounded-md px-2.5 py-1.5 text-sm transition-colors ${
                              active
                                ? 'bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950/40 dark:text-blue-400'
                                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-[#171B24] dark:hover:text-slate-100'
                            }`}
                          >
                            {t(p.titleId, p.titleEn)}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>
          </div>
        </aside>

        {/* Center Documentation Prose & Interactive Try-It (6.5 -> 7 cols) */}
        <article className="min-w-0 lg:col-span-7">
          <div className="border-b border-slate-200 pb-6 dark:border-[#232732]">
            <p className="font-mono text-xs font-semibold text-blue-600 uppercase dark:text-blue-400">
              {t(page.groupLabelId, page.groupLabelEn)}
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              {t(page.titleId, page.titleEn)}
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {t(page.summaryId, page.summaryEn)}
            </p>
          </div>

          <div className="mt-8 space-y-10">
            {page.sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-24">
                <div className="flex flex-wrap items-center gap-2">
                  {section.method && (
                    <span
                      className={`font-mono text-xs font-bold uppercase ${
                        section.method === 'GET'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : section.method === 'POST'
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {section.method}
                    </span>
                  )}
                  <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                    {t(section.titleId, section.titleEn)}
                  </h2>
                </div>

                {section.endpoint && (
                  <div className="mt-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                    https://shares.vz.gay{section.endpoint}
                  </div>
                )}

                <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {t(section.bodyId, section.bodyEn)}
                </p>

                {section.queryParams && section.queryParams.length > 0 && (
                  <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 dark:border-[#232732]">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-400">
                          <th className="px-3 py-2 font-medium">{t('Parameter', 'Parameter')}</th>
                          <th className="px-3 py-2 font-medium">{t('Tipe', 'Type')}</th>
                          <th className="px-3 py-2 font-medium">{t('Deskripsi', 'Description')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-[#232732]">
                        {section.queryParams.map((qp) => (
                          <tr key={qp.name}>
                            <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-white">
                              {qp.name}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-500 dark:text-slate-400">
                              {qp.type}
                            </td>
                            <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                              {t(qp.descId, qp.descEn)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {section.examples && section.examples.length > 0 && (
                  <CodeTabs examples={section.examples} />
                )}

                {section.responseJson && (
                  <div className="mt-4">
                    <div className="mb-1.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                      {t('Contoh Respons JSON (200 OK)', 'Example JSON Response (200 OK)')}
                    </div>
                    <pre className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-xs text-slate-800 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-200">
                      <code>{section.responseJson}</code>
                    </pre>
                  </div>
                )}
              </section>
            ))}

            {/* Interactive Public REST API Runner */}
            <section
              id="try-public-api"
              className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#101319]"
            >
              <div className="flex items-center gap-2 text-slate-950 dark:text-white">
                <Terminal className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h2 className="font-display text-base font-bold">
                  {t('Uji Coba Public REST API Langsung', 'Live Public REST API Playground')}
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {t(
                  'Kirim permintaan langsung ke endpoint publik VZ Shares dan lihat respons JSON secara real-time.',
                  'Send a live request to a VZ Shares public endpoint and inspect the real JSON response.'
                )}
              </p>

              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <label htmlFor="api-preset-select" className="sr-only">
                  {t('Pilih endpoint publik', 'Choose public endpoint')}
                </label>
                <select
                  id="api-preset-select"
                  value={selectedPreset}
                  onChange={(e) => setSelectedPreset(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
                >
                  {PLAYGROUND_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleRunPlayground()}
                  disabled={runningApi}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 dark:hover:bg-blue-500"
                >
                  {runningApi ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>{t('Kirim Permintaan', 'Send Request')}</span>
                </button>
              </div>

              {apiOutput && (
                <div className="mt-4">
                  <div className="mb-1 flex items-center justify-between font-mono text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Response</span>
                    {apiStatus !== null && (
                      <span
                        className={
                          apiStatus >= 200 && apiStatus < 300
                            ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                            : 'font-semibold text-red-600 dark:text-red-400'
                        }
                      >
                        HTTP {apiStatus}
                      </span>
                    )}
                  </div>
                  <pre className="max-h-72 overflow-auto rounded-lg border border-slate-200 bg-slate-950 p-3.5 font-mono text-xs text-slate-100 dark:border-[#232732]">
                    <code>{apiOutput}</code>
                  </pre>
                </div>
              )}
            </section>
          </div>
        </article>

        {/* Right On-This-Page TOC (2 cols) */}
        <aside className="hidden lg:col-span-2 lg:block">
          <div className="sticky top-22">
            <div className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              {t('Di Halaman Ini', 'On This Page')}
            </div>
            <ul className="mt-3 space-y-2 border-l border-slate-200 pl-3 text-xs dark:border-[#232732]">
              {page.sections.map((s) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className="block text-slate-600 transition-colors hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
                  >
                    {t(s.titleId, s.titleEn)}
                  </a>
                </li>
              ))}
              <li>
                <a
                  href="#try-public-api"
                  className="block text-slate-600 transition-colors hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
                >
                  {t('Uji Coba API', 'API Playground')}
                </a>
              </li>
            </ul>
          </div>
        </aside>
      </div>

      {/* Cmd+K Search Modal */}
      {searchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('Pencarian dokumentasi', 'Search documentation')}
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 p-4 pt-20 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSearchOpen(false);
          }}
        >
          <div className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-[#232732] dark:bg-[#101319]">
            <div className="flex items-center gap-2 border-b border-slate-200 px-3.5 py-2.5 dark:border-[#232732]">
              <Search className="h-4 w-4 text-slate-400" aria-hidden="true" />
              <label htmlFor="docs-cmdk-input" className="sr-only">
                {t('Cari topik dokumentasi', 'Search documentation topics')}
              </label>
              <input
                id="docs-cmdk-input"
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('Cari endpoint, fitur, atau panduan...', 'Search endpoints, features, or guides...')}
                className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label={t('Tutup pencarian', 'Close search')}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-[#171B24]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto dark:divide-[#232732]">
              {searchResults.length === 0 ? (
                <li className="px-4 py-8 text-center text-sm text-slate-500">
                  {t('Tidak ditemukan hasil yang cocok.', 'No matching documentation found.')}
                </li>
              ) : (
                searchResults.map((item, idx) => (
                  <li key={`${item.pageSlug}-${item.sectionId || idx}`}>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        setSearchQuery('');
                        const href = item.sectionId
                          ? `/docs/${item.pageSlug}#${item.sectionId}`
                          : `/docs/${item.pageSlug}`;
                        router.push(href);
                      }}
                      className="w-full px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-[#171B24]"
                    >
                      <div className="text-sm font-medium text-slate-900 dark:text-white">
                        {item.title}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                        {item.subtitle}
                      </div>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
