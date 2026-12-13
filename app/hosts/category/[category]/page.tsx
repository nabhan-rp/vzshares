import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ArrowLeft, ArrowRight, CheckCircle2, ExternalLink, ShieldCheck, Zap } from 'lucide-react';
import { HOST_MAP, MIRROR_HOSTS, type HostCategory } from '@/lib/hosts-registry';
import { buildCategoryJsonLd, CANONICAL_ORIGIN, CATEGORY_SEO_MAP } from '@/lib/seo-schema';

export function generateStaticParams() {
  return (Object.keys(CATEGORY_SEO_MAP) as HostCategory[]).map((category) => ({ category }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  const info = CATEGORY_SEO_MAP[category as HostCategory];
  if (!info) return { title: 'Kategori Mirror Tidak Ditemukan · VZ Shares' };

  const count = MIRROR_HOSTS.filter((h) => h.category === info.slug).length;
  const title = `${info.nameId} (${count} Mirror) — VZ Shares`;
  const description = info.descId;
  const canonicalUrl = `${CANONICAL_ORIGIN}/hosts/category/${info.slug}`;
  const ogImg = `${CANONICAL_ORIGIN}/api/og?type=category&cat=${info.slug}`;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
      languages: {
        id: canonicalUrl,
        en: `${canonicalUrl}?lang=en`,
        'x-default': canonicalUrl,
      },
    },
    openGraph: {
      title,
      description,
      url: canonicalUrl,
      type: 'website',
      images: [{ url: ogImg, width: 1200, height: 630, type: 'image/png', alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImg],
    },
  };
}

export default async function HostCategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const info = CATEGORY_SEO_MAP[category as HostCategory];
  if (!info) notFound();

  const hosts = MIRROR_HOSTS.filter((h) => h.category === info.slug);
  const liveCount = hosts.filter((h) => h.liveConnector).length;
  const directCorsCount = hosts.filter((h) => h.directBrowserCors).length;
  const jsonLd = buildCategoryJsonLd(info);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-slate-900 dark:hover:text-white">
          VZ Shares
        </Link>
        <span aria-hidden="true">/</span>
        <Link href="/hosts" className="hover:text-slate-900 dark:hover:text-white">
          Daftar Mirror
        </Link>
        <span aria-hidden="true">/</span>
        <span className="font-medium text-slate-900 dark:text-slate-200">{info.nameId}</span>
      </nav>

      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
            {info.nameId}
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600 dark:text-slate-400">
            {info.descId}
          </p>
        </div>
        <Link
          href="/hosts"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-200 dark:hover:bg-[#171B24]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Semua 841 Mirror</span>
        </Link>
      </div>

      {/* Summary metrics strip */}
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#232732] dark:bg-[#101319]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Endpoint Kategori</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
            {hosts.length}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#232732] dark:bg-[#101319]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Konektor Paralel Langsung</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-blue-600 dark:text-blue-400">
            {liveCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#232732] dark:bg-[#101319]">
          <div className="text-xs text-slate-500 dark:text-slate-400">Browser Direct CORS (&gt;5 GB)</div>
          <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {directCorsCount}
          </div>
        </div>
      </div>

      {/* Category Switcher Tabs */}
      <div className="mt-6 flex flex-wrap gap-2">
        {(Object.keys(CATEGORY_SEO_MAP) as HostCategory[]).map((catKey) => {
          const active = catKey === info.slug;
          return (
            <Link
              key={catKey}
              href={`/hosts/category/${catKey}`}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-300 dark:hover:bg-[#171B24]'
              }`}
            >
              {CATEGORY_SEO_MAP[catKey].nameId}
            </Link>
          );
        })}
      </div>

      {/* Tabular Directory */}
      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-[#232732] dark:bg-[#101319]">
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 dark:border-[#232732] dark:text-slate-400">
              <th className="px-4 py-3">Endpoint Mirror</th>
              <th className="px-4 py-3 text-right">Maks. Ukuran</th>
              <th className="px-4 py-3">Retensi</th>
              <th className="px-4 py-3">Mode Akses</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-[#232732]">
            {hosts.map((host) => (
              <tr key={host.id} className="hover:bg-slate-50/70 dark:hover:bg-[#171B24]/60">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                    <Link href={`/hosts/${host.id}`} className="hover:text-blue-600 hover:underline dark:hover:text-blue-400">
                      {host.name}
                    </Link>
                    {host.liveConnector && (
                      <span className="inline-flex items-center gap-0.5 text-xs font-medium text-blue-600 dark:text-blue-400">
                        <Zap className="h-3 w-3" aria-hidden="true" />
                        <span>Langsung</span>
                      </span>
                    )}
                    {host.directBrowserCors && (
                      <span className="inline-flex items-center gap-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>Zero-Hop</span>
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                    <a
                      href={host.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 hover:underline"
                    >
                      <span>{host.domain}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <span>·</span>
                    <span>{host.source}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                  {host.maxSizeLabel}
                </td>
                <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">{host.retention}</td>
                <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                  {host.apiMode === 'no' ? 'Tanpa Kunci API' : host.apiMode === 'optional' ? 'Kunci API Opsional' : 'Perlu Kunci API'}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-2">
                    <Link
                      href={`/hosts/${host.id}`}
                      className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
                    >
                      Spesifikasi
                    </Link>
                    {host.liveConnector && HOST_MAP[host.id] && (
                      <Link
                        href={`/?host=${encodeURIComponent(host.id)}`}
                        className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
                      >
                        <span>Unggah</span>
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        <span>
          Seluruh mirror diuji secara berkala dengan perlindungan matriks 6-izin VZ Desk (.vz*) dan auto-failover HTTP 200.
        </span>
      </div>
    </div>
  );
}
