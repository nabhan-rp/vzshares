'use client';

import React, { useEffect } from 'react';

export default function GlobalError({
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
        const key = 'vzshares_global_chunk_reload_once';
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
    <html lang="id" className="dark">
      <body className="flex min-h-screen items-center justify-center bg-[#0B0E14] p-4 font-sans text-slate-100">
        <div className="w-full max-w-md rounded-2xl border border-[#232732] bg-[#101319] p-6 text-center">
          <h1 className="text-lg font-bold text-white">VZ Shares perlu dimuat ulang</h1>
          <p className="mt-2 text-sm text-slate-400">
            Pembaruan versi atau cache lama menyebabkan kesalahan di peramban. Klik tombol di bawah
            untuk membersihkan cache dan memuat ulang.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => reset()}
              className="rounded-lg border border-[#2C3240] bg-[#171B24] px-4 py-2 text-sm font-medium text-slate-200 hover:bg-[#1F2532]"
            >
              Coba Lagi
            </button>
            <button
              type="button"
              onClick={handleHardReload}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500"
            >
              Muat Ulang Bersih
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
