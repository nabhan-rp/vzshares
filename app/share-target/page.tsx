import Link from 'next/link';
import type { Metadata } from 'next';
import { ArrowRight, Share2 } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Menerima Berkas · VZ Shares',
  robots: { index: false, follow: false },
};

export default function ShareTargetPage() {
  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center sm:py-24">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-blue-50 text-blue-600 dark:border-[#232732] dark:bg-blue-950/30 dark:text-blue-400">
        <Share2 className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="mt-4 font-display text-xl font-bold text-slate-950 dark:text-white">
        Penerima Berkas OS (Share Target)
      </h1>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
        Ketika Anda membagikan berkas atau tautan dari aplikasi sistem ke VZ Shares PWA, berkas otomatis diteruskan ke workbench unggahan.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
      >
        <span>Buka Workbench Unggah</span>
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  );
}
