import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  HardDrive,
  KeyRound,
  ShieldCheck,
  Timer,
  Zap,
} from 'lucide-react';
import { HOST_MAP, MIRROR_HOSTS } from '@/lib/hosts-registry';
import { buildMirrorJsonLd, CANONICAL_ORIGIN, CATEGORY_SEO_MAP } from '@/lib/seo-schema';
import { analyzeVzMirrorExtensionCompatibility } from '@/lib/vz-package-guard';

export function generateStaticParams() {
  return MIRROR_HOSTS.slice(0, 100).map((host) => ({ id: host.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const host = HOST_MAP[id];
  if (!host) {
    return {
      title: 'Endpoint Mirror Tidak Ditemukan · VZ Shares',
      robots: { index: false, follow: false },
    };
  }

  const title = `${host.name} (${host.domain}) — Upload & Mirror Status · VZ Shares`;
  const description = `Distribusikan berkas ke ${host.name} (${host.domain}) lewat VZ Shares: batas ukuran ${host.maxSizeLabel}, retensi ${host.retention}, auto-failover, dan proteksi .vz*.`;
  const canonicalUrl = `${CANONICAL_ORIGIN}/hosts/${host.id}`;
  const ogImg = `${CANONICAL_ORIGIN}/api/og?type=mirror&host=${encodeURIComponent(host.id)}`;

  return {
    title,
    description: description.slice(0, 160),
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
      description: description.slice(0, 160),
      url: canonicalUrl,
      type: 'website',
      images: [{ url: ogImg, width: 1200, height: 630, type: 'image/png', alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: description.slice(0, 160),
      images: [ogImg],
    },
  };
}

export default async function HostDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const host = HOST_MAP[id];
  if (!host) notFound();

  const categoryInfo = CATEGORY_SEO_MAP[host.category];
  const jsonLd = buildMirrorJsonLd(host);
  const vzCompat = analyzeVzMirrorExtensionCompatibility([host.id]);
  const compatNote = vzCompat.recommendZipWrap
    ? `${host.name} menerapkan penyaringan ekstensi ketat terhadap berkas kustom. VZ Shares menyarankan opsi pembungkus otomatis .vz*.zip agar paket VZ Desk tetap dapat diunggah tanpa mengubah isi atau validasi 6-izin.`
    : `${host.name} mendukung langsung unggahan berkas VZ Desk (.vzdoc, .vzsheet, .vzslide, .vzcanvas, .vzdesk) setelah lolos validasi matriks perlindungan 6-izin (View, Comments, Edit, No Download, Copy, Create Shortcuts).`;
  const relatedHosts = MIRROR_HOSTS.filter(
    (h) => h.category === host.category && h.id !== host.id
  ).slice(0, 6);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <Link href="/" className="hover:text-slate-900 dark:hover:text-white">
          VZ Shares
        </Link>
        <span aria-hidden="true">/</span>
        <Link href="/hosts" className="hover:text-slate-900 dark:hover:text-white">
          Daftar Mirror
        </Link>
        <span aria-hidden="true">/</span>
        <Link
          href={`/hosts/category/${host.category}`}
          className="hover:text-slate-900 dark:hover:text-white"
        >
          {categoryInfo.nameId}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="font-medium text-slate-900 dark:text-slate-200">{host.name}</span>
      </nav>

      {/* Main Header */}
      <div className="mt-5 flex flex-col gap-5 border-b border-slate-200 pb-6 sm:flex-row sm:items-start sm:justify-between dark:border-[#232732]">
        <div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
            <span className="font-mono">{host.domain}</span>
            <span aria-hidden="true">·</span>
            <span>{categoryInfo.nameId}</span>
            <span aria-hidden="true">·</span>
            <span>{host.source}</span>
          </div>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
            {host.name}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Endpoint mirror publik terverifikasi dalam jaringan multi-mirror VZ Shares (shares.vz.gay).
            Mendukung pemantauan status HTTP berkala, peringkat auto-failover latensi terendah, serta pemeriksaan izin paket VZ Desk (.vz*).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href={host.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-200 dark:hover:bg-[#171B24]"
          >
            <span>Buka Host</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <Link
            href={`/?host=${encodeURIComponent(host.id)}`}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <span>{host.liveConnector ? 'Unggah ke Mirror Ini' : 'Buat Bundel Tautan'}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* Specification Grid */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#232732] dark:bg-[#101319]">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <HardDrive className="h-3.5 w-3.5" />
            <span>Batas Ukuran Maksimal</span>
          </div>
          <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
            {host.maxSizeLabel}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#232732] dark:bg-[#101319]">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Timer className="h-3.5 w-3.5" />
            <span>Masa Retensi Berkas</span>
          </div>
          <div className="mt-1.5 text-base font-semibold text-slate-950 dark:text-white">
            {host.retention}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#232732] dark:bg-[#101319]">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <KeyRound className="h-3.5 w-3.5" />
            <span>Autentikasi / Kunci API</span>
          </div>
          <div className="mt-1.5 text-base font-semibold text-slate-950 dark:text-white">
            {host.apiMode === 'no'
              ? 'Anonim (Tanpa Kunci)'
              : host.apiMode === 'optional'
                ? 'Kunci API Opsional'
                : 'Perlu Kunci API Akun'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#232732] dark:bg-[#101319]">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <Activity className="h-3.5 w-3.5" />
            <span>Rute Unggah &amp; Skor</span>
          </div>
          <div className="mt-1.5 flex items-center gap-2 font-mono text-base font-semibold tabular-nums text-slate-950 dark:text-white">
            <span>
              {typeof host.uptime12h === 'number' ? `${host.uptime12h}% (12j)` : `${host.reliability}/100`}
            </span>
          </div>
        </div>
      </div>

      {/* Capabilities & .vz* Ecosystem Compatibility */}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#101319]">
          <div className="flex items-center gap-2 font-display text-base font-bold text-slate-950 dark:text-white">
            <Zap className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span>Mekanisme Distribusi VZ Shares</span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {host.directBrowserCors
              ? `${host.name} mendukung unggahan langsung lintas-origin dari peramban (Zero-Hop CORS), sehingga berkas besar hingga ${host.maxSizeLabel} dapat langsung diunggah tanpa membebani memori transit server.`
              : host.liveConnector
                ? `${host.name} terhubung melalui konektor paralel langsung VZ Shares. Berkas kecil melintas langsung tanpa transit, sedangkan arsip besar otomatis memanfaatkan potongan adaptif sesuai perangkat Anda.`
                : `${host.name} didukung melalui mode Gabungkan Tautan Mirror atau pengunggah eksternal/kredensial akun, dan tetap dipantau oleh Cron Link-Checker VZ Shares untuk auto-failover.`}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-[#232732] dark:bg-[#101319]">
          <div className="flex items-center gap-2 font-display text-base font-bold text-slate-950 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Kompatibilitas Paket VZ Desk (.vz*)</span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {compatNote
              ? compatNote
              : 'Mendukung distribusi paket .vzdoc, .vzsheet, .vzslide, .vzcanvas, dan .vzdesk setelah lolos validasi matriks perlindungan 6-izin (View, Comments, Edit, No Download, Copy, Create Shortcuts). Opsi pembungkusan otomatis .vz*.zip tersedia untuk kompatibilitas maksimal.'}
          </p>
        </div>
      </div>

      {/* Related Mirrors */}
      {relatedHosts.length > 0 && (
        <div className="mt-8">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
              Mirror Sejenis dalam Kategori {categoryInfo.nameId}
            </h2>
            <Link
              href={`/hosts/category/${host.category}`}
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Lihat semua kategori &rarr;
            </Link>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {relatedHosts.map((peer) => (
              <Link
                key={peer.id}
                href={`/hosts/${peer.id}`}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-blue-500/60 dark:border-[#232732] dark:bg-[#101319]"
              >
                <div>
                  <div className="flex items-center gap-1.5 font-medium text-slate-900 dark:text-white">
                    <span>{peer.name}</span>
                    {peer.liveConnector && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    )}
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {peer.domain} · {peer.maxSizeLabel}
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400" />
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="mt-8">
        <Link
          href="/hosts"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Kembali ke Direktori 841 Mirror</span>
        </Link>
      </div>
    </div>
  );
}
