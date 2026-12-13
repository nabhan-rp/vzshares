import Link from 'next/link';
import { ShareDownloadView } from '@/components/ShareDownloadView';
import { toPublicBundle } from '@/lib/shares-core';
import { getRawBundle } from '@/lib/shares-store';

export const dynamic = 'force-dynamic';

export default async function ShareSlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const raw = getRawBundle(slug);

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
