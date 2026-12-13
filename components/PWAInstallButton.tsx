'use client';

import React from 'react';
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '@/hooks/usePWAInstall';
import { useApp } from './AppProviders';

export function PWAInstallButton() {
  const { t } = useApp();
  const { isInstallable, isInstalled, iosGuideOpen, setIosGuideOpen, triggerInstall } =
    usePWAInstall();

  if (isInstalled || !isInstallable) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void triggerInstall()}
        aria-label={t('Pasang Aplikasi VZ Shares', 'Install VZ Shares App')}
        className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-200 dark:hover:bg-[#171B24]"
      >
        <Download className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        <span className="hidden lg:inline">{t('Pasang App', 'Install App')}</span>
      </button>

      {iosGuideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-pwa-install-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIosGuideOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#232732] dark:bg-[#101319]">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <Smartphone className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                <h2
                  id="ios-pwa-install-title"
                  className="font-display text-lg font-bold text-slate-900 dark:text-white"
                >
                  {t('Pasang VZ Shares di iOS / iPadOS', 'Install VZ Shares on iOS / iPadOS')}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIosGuideOpen(false)}
                aria-label={t('Tutup panduan pasang', 'Close install guide')}
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-[#171B24]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <ol className="mt-4 space-y-3 text-sm text-slate-700 dark:text-slate-300">
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-50 font-mono text-xs font-bold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                  1
                </span>
                <span>
                  {t(
                    'Ketuk ikon Bagikan (Share) pada bilah alat Safari.',
                    'Tap the Share button in the Safari toolbar.'
                  )}{' '}
                  <Share className="inline h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-50 font-mono text-xs font-bold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                  2
                </span>
                <span>
                  {t(
                    'Gulir ke bawah dan pilih "Tambah ke Layar Utama" (Add to Home Screen).',
                    'Scroll down and tap "Add to Home Screen".'
                  )}{' '}
                  <PlusSquare className="inline h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-50 font-mono text-xs font-bold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                  3
                </span>
                <span>
                  {t(
                    'Ketuk "Tambah" di pojok kanan atas untuk membuka VZ Shares sebagai aplikasi mandiri.',
                    'Tap "Add" in the top corner to launch VZ Shares as a standalone app.'
                  )}
                </span>
              </li>
            </ol>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setIosGuideOpen(false)}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                {t('Mengerti', 'Got it')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
