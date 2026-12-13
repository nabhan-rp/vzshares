'use client';

import React from 'react';
import Link from 'next/link';
import { useApp } from './AppProviders';

export function SiteFooter() {
  const { setLegalModal, t } = useApp();

  return (
    <footer className="mt-auto border-t border-slate-200 bg-slate-50/70 dark:border-[#232732] dark:bg-[#0B0E14]">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <span>VZ Shares</span>
              <span className="text-slate-400">·</span>
              <span className="font-mono text-xs font-normal text-slate-500 dark:text-slate-400">
                shares.vz.gay (alias 301 share.vz.gay)
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
              {t(
                'Bagian dari ekosistem vz.gay & jajanserver.com di bawah naungan PT Galeri Langkah Bahagia Yuwana (galbay).',
                'Part of the vz.gay & jajanserver.com ecosystem under PT Galeri Langkah Bahagia Yuwana (galbay).'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
            <Link href="/docs" className="hover:text-slate-900 dark:hover:text-white">
              {t('Public REST API', 'Public REST API')}
            </Link>
            <a href="https://vz.gay" target="_blank" rel="noopener noreferrer" className="hover:text-slate-900 dark:hover:text-white">
              vz.gay
            </a>
            <a href="https://accounts.vz.gay" target="_blank" rel="noopener noreferrer" className="hover:text-slate-900 dark:hover:text-white">
              VZ Accounts
            </a>
            <a href="https://files.vz.gay" target="_blank" rel="noopener noreferrer" className="hover:text-slate-900 dark:hover:text-white">
              VZ Files
            </a>
            <button
              type="button"
              onClick={() => setLegalModal('terms')}
              className="cursor-pointer hover:text-slate-900 hover:underline dark:hover:text-white"
            >
              {t('Ketentuan', 'Terms')}
            </button>
            <button
              type="button"
              onClick={() => setLegalModal('privacy')}
              className="cursor-pointer hover:text-slate-900 hover:underline dark:hover:text-white"
            >
              {t('Privasi', 'Privacy')}
            </button>
            <a href="https://vz.gay/legal/abuse" target="_blank" rel="noopener noreferrer" className="hover:text-slate-900 dark:hover:text-white">
              {t('Laporkan Penyalahgunaan', 'Report Abuse')}
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
