'use client';

import React, { useEffect } from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    const msg = String(error?.message || '');
    const isChunkMismatch =
      error?.name === 'ChunkLoadError' ||
      msg.includes('Loading chunk') ||
      msg.includes('Failed to fetch dynamically imported module');

    if (isChunkMismatch && typeof window !== 'undefined') {
      try {
        const key = 'vzshares_chunk_reload_once';
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, '1');
          if (typeof window.caches !== 'undefined') {
            window.caches
              .keys()
              .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k))))
              .finally(() => window.location.reload());
            return;
          }
          window.location.reload();
        }
      } catch {
        // Ignore storage errors
      }
    }
  }, [error]);

  const handleHardReload = () => {
    if (typeof window === 'undefined') return;
    if (typeof window.caches !== 'undefined') {
      window.caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => window.caches.delete(k))))
        .finally(() => window.location.reload());
      return;
    }
    window.location.reload();
  };

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 py-12 text-center">
      <div className="w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-[#232732] dark:bg-[#101319]">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
          <AlertTriangle className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-display text-lg font-bold text-slate-950 dark:text-white">
          Terjadi gangguan saat memuat halaman
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Versi aplikasi mungkin baru diperbarui atau terjadi kesalahan sementara di peramban. Muat
          ulang halaman untuk mengambil aset terbaru.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#2C3240] dark:bg-[#171B24] dark:text-slate-200 dark:hover:bg-[#1F2532]"
          >
            Coba Lagi
          </button>
          <button
            type="button"
            onClick={handleHardReload}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Muat Ulang Bersih</span>
          </button>
        </div>
      </div>
    </div>
  );
}
