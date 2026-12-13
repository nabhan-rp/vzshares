import Link from 'next/link';
import type { Metadata } from 'next';
import { ShareDownloadView } from '@/components/ShareDownloadView';
import { CANONICAL_ORIGIN } from '@/lib/seo-schema';
import { toPublicBundle } from '@/lib/shares-core';
import { getRawBundleAsync } from '@/lib/shares-store';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const raw = await getRawBundleAsync(slug);
  const title = raw ? `${raw.title} · VZ Shares` : 'Bundel Mirror Tidak Ditemukan · VZ Shares';
  const description = raw
    ? `Unduh ${raw.fileName} melalui ${raw.mirrors.length} mirror dengan pemeriksaan tautan aktif & auto-failover.`
    : 'Tautan bundel multi-mirror VZ Shares.';

  return {
    title,
    description,
    robots: {
      index: false,
      follow: false,
      noarchive: true,
    },
    openGraph: {
      title,
      description,
      type: 'website',
      images: [
        {
          url: `${CANONICAL_ORIGIN}/api/og?type=brand`,
          width: 1200,
          height: 630,
          type: 'image/png',
          alt: title,
        },
      ],
    },
  };
}

export default async function ShareSlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const raw = await getRawBundleAsync(slug);

  if (!raw) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <p className="font-mono text-xs font-semibold text-blue-600 uppercase dark:text-blue-400">
          HTTP 404
        </p>
        <h1 className="mt-2 font-display text-2xl font-bold text-slate-950 dark:text-white">
          Bundel Mirror Tidak Ditemukan
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Tautan bundel yang Anda buka mungkin telah kedaluwarsa atau dihapus oleh pemiliknya.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Kembali ke VZ Shares
        </Link>
      </div>
    );
  }

  const pub = toPublicBundle(raw);
  const safeInitial = raw.hasPassword
    ? {
        ...pub,
        mirrors: pub.mirrors.map((m) => ({ ...m, url: '', directUrl: undefined })),
      }
    : pub;

  return <ShareDownloadView initialBundle={safeInitial} initiallyLocked={raw.hasPassword} />;
}
