import Link from 'next/link';
import type { Metadata } from 'next';
import { FolderSync, Server, Upload, WifiOff } from 'lucide-react';
import { OfflineRetryActions } from '@/components/OfflineRetryActions';

export const metadata: Metadata = {
  title: 'Mode Luring (Offline) · VZ Shares',
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center sm:py-24">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-700 dark:border-[#232732] dark:bg-[#171B24] dark:text-slate-200">
        <WifiOff className="h-6 w-6" aria-hidden="true" />
      </div>

      <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
        Koneksi Internet Sedang Terputus
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
        Anda sedang mengakses aplikasi VZ Shares dalam mode luring. Unggahan paralel ke mirror dan pemeriksaan status HTTP memerlukan koneksi aktif, namun halaman yang pernah dikunjungi tetap dapat dibuka.
      </p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <OfflineRetryActions />
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-200 dark:hover:bg-[#171B24]"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>Beranda Unggah</span>
        </Link>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-3 text-left sm:grid-cols-2">
        <Link
          href="/hosts"
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-500/60 dark:border-[#232732] dark:bg-[#101319]"
        >
          <Server className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Daftar Mirror</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Jelajahi 841+ host tersimpan</div>
          </div>
        </Link>
        <Link
          href="/bundles"
          className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-500/60 dark:border-[#232732] dark:bg-[#101319]"
        >
          <FolderSync className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-white">Bundel &amp; Checker</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Tautan bundel yang tersimpan</div>
          </div>
        </Link>
      </div>
    </div>
  );
}
