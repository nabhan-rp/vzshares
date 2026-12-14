'use client';

import React, { useEffect } from 'react';
import { ExternalLink, FileText, Globe2, KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from './AppProviders';

export type LegalModalTab = 'all' | 'privacy' | 'terms';

interface LegalPolicyModalProps {
  openTab: LegalModalTab | null;
  onChangeTab: (tab: LegalModalTab) => void;
  onClose: () => void;
}

export function LegalPolicyModal({ openTab, onChangeTab, onClose }: LegalPolicyModalProps) {
  const { t } = useApp();

  useEffect(() => {
    if (!openTab) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openTab, onClose]);

  const showTerms = openTab === 'all' || openTab === 'terms';
  const showPrivacy = openTab === 'all' || openTab === 'privacy';

  return (
    <AnimatePresence>
      {openTab && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="vz-legal-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 8 }}
            transition={{ duration: 0.18 }}
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#232732] dark:bg-[#101319]"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-5 dark:border-[#232732]">
              <div>
                <h2
                  id="vz-legal-modal-title"
                  className="font-display text-lg font-bold tracking-tight text-slate-950 sm:text-xl dark:text-white"
                >
                  {openTab === 'terms'
                    ? t('Ketentuan Layanan Mirror & VZ Shares', 'Mirror Hosts & VZ Shares Terms of Service')
                    : openTab === 'privacy'
                      ? t('Kebijakan Privasi Mirror & Ekosistem vz.gay', 'Mirror Hosts & vz.gay Privacy Policy')
                      : t('Kebijakan Privasi & Ketentuan Layanan', 'Privacy Policy & Terms of Service')}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {t(
                    'Bagian awal menjelaskan aturan & privasi masing-masing host mirror tujuan; bagian akhir menjelaskan ketentuan & privasi ekosistem vz.gay.',
                    'First section explains each destination mirror host policy; the closing section covers vz.gay ecosystem terms & privacy.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('Tutup dialog kebijakan', 'Close legal dialog')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#171B24] dark:hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Segmented Switcher */}
            <div className="border-b border-slate-200 bg-slate-50/70 px-6 py-2.5 dark:border-[#232732] dark:bg-[#0B0E14]">
              <div
                role="tablist"
                aria-label={t('Pilih dokumen legal', 'Select legal document')}
                className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-[#232732] dark:bg-[#101319]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={openTab === 'all'}
                  onClick={() => onChangeTab('all')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    openTab === 'all'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('Privasi & Ketentuan', 'Privacy & Terms')}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={openTab === 'terms'}
                  onClick={() => onChangeTab('terms')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    openTab === 'terms'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('Ketentuan Layanan', 'Terms of Service')}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={openTab === 'privacy'}
                  onClick={() => onChangeTab('privacy')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    openTab === 'privacy'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('Kebijakan Privasi', 'Privacy Policy')}</span>
                </button>
              </div>
            </div>

            {/* Scrollable Legal Content */}
            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {/* Bagian 1 (Pertama): Privasi & Ketentuan Masing-Masing Host Mirror Tujuan */}
              <section className="space-y-3">
                <div className="flex items-center gap-2 font-display text-base font-bold text-slate-950 dark:text-white">
                  <Globe2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <h3>
                    {t(
                      '01. Privasi & Ketentuan Masing-Masing Host Mirror Tujuan',
                      '01. Privacy & Terms of Each Destination Mirror Host'
                    )}
                  </h3>
                </div>
                <p>
                  {t(
                    'VZ Shares (shares.vz.gay / share.vz.gay) berfungsi sebagai mesin distribusi paralel multi-mirror dan pemantau kesehatan tautan. Saat Anda mengunggah berkas ke host mirror eksternal (seperti Gofile, Pixeldrain, Catbox, Litterbox, TmpFiles, Uguu, VZ Files, atau endpoint publik lain), berkas disimpan oleh penyedia host tujuan dan tunduk sepenuhnya pada Kebijakan Privasi serta Ketentuan Layanan masing-masing host mirror yang Anda pilih.',
                    'VZ Shares (shares.vz.gay / share.vz.gay) operates as a parallel multi-mirror distributor and link-health monitor. When you upload files to external mirror hosts (such as Gofile, Pixeldrain, Catbox, Litterbox, TmpFiles, Uguu, VZ Files, or other public endpoints), files are stored by each destination provider and are strictly governed by that mirror host’s own Privacy Policy and Terms of Service.'
                  )}
                </p>
                <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  {showPrivacy && (
                    <li>
                      {t(
                        'Log akses pengunduh (alamat IP, User-Agent), enkripsi server tujuan, serta visibilitas URL langsung mengikuti kebijakan privasi masing-masing host mirror. Untuk berkas sensitif, aktifkan kata sandi bundel di VZ Shares dan/atau enkripsi berkas sebelum mengunggah.',
                        'Downloader access logs (IP address, User-Agent), destination storage encryption, and direct URL visibility follow each mirror host’s privacy policy. For sensitive files, enable a VZ Shares bundle passphrase and/or encrypt files prior to upload.'
                      )}
                    </li>
                  )}
                  {showTerms && (
                    <>
                      <li>
                        {t(
                          'Masa retensi berkas (misal 1 jam, 24 jam, 30 hari, hingga permanen), batas ukuran unggahan, throttling unduhan, dan penghapusan karena tidak aktif ditentukan sepenuhnya oleh masing-masing host mirror.',
                          'File retention windows (from 1 hour, 24 hours, 30 days, up to permanent), upload size caps, download throttling, and inactivity expiration are enforced solely by each mirror host.'
                        )}
                      </li>
                      <li>
                        {t(
                          'Setiap penyedia mirror berhak memblokir atau menghapus berkas berdasarkan laporan hak cipta (DMCA), malware, atau pelanggaran aturan platform mereka tanpa pemberitahuan ke VZ Shares.',
                          'Each mirror provider reserves the right to remove files for DMCA takedowns, malware detection, or local policy violations independently of VZ Shares.'
                        )}
                      </li>
                      <li>
                        {t(
                          'Paket ekosistem VZ Desk (.vzdoc, .vzsheet, .vzslide, .vzcanvas, .vzdesk) wajib lolos pemeriksaan matriks perlindungan 6-izin (View, Comments, Edit, No Download, Copy, Create Shortcuts) sebelum diizinkan dikirim ke mirror eksternal.',
                          'VZ Desk packages (.vzdoc, .vzsheet, .vzslide, .vzcanvas, .vzdesk) must pass the 6-permission protection matrix (View, Comments, Edit, No Download, Copy, Create Shortcuts) before distribution to any external mirror.'
                        )}
                      </li>
                    </>
                  )}
                  {showPrivacy && (
                    <li>
                      {t(
                        'Untuk berkas <= 40 MiB dan impor tautan VZ Desk, penyaluran dilakukan secara Zero-Hop langsung di memori streaming tanpa menyimpan salinan permanen di VZ Shares. Untuk berkas besar (> 40 MiB), potongan transit R2 dihapus seketika setelah distribusi selesai atau otomatis maksimal dalam 30 menit.',
                        'For files <= 40 MiB and VZ Desk link ingestion, transfers stream Zero-Hop without permanent storage on VZ Shares. For larger files (> 40 MiB), R2 transit chunks are purged immediately upon completion or automatically within 30 minutes.'
                      )}
                    </li>
                  )}
                </ul>
              </section>

              <hr className="border-slate-200 dark:border-[#232732]" />

              {/* Bagian Akhir: Ketentuan & Privasi Ekosistem vz.gay (Akun VZ, Enkripsi API & Dasbor Tautan) */}
              <section className="space-y-3">
                <div className="flex items-center gap-2 font-display text-base font-bold text-slate-950 dark:text-white">
                  <KeyRound className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <h3>
                    {t(
                      '02. Ketentuan & Privasi Ekosistem vz.gay (Akun VZ, Enkripsi API & Dasbor Tautan)',
                      '02. vz.gay Ecosystem Terms & Privacy (VZ Accounts, API Encryption & Link Dashboard)'
                    )}
                  </h3>
                </div>
                <p>
                  {t(
                    'Setelah aturan masing-masing host mirror di atas, penggunaan layanan VZ Shares yang dioperasikan oleh PT Galeri Langkah Bahagia Yuwana (galbay) di ekosistem vz.gay & jajanserver.com diatur sebagai berikut:',
                    'Following the mirror host rules above, your use of VZ Shares operated by PT Galeri Langkah Bahagia Yuwana (galbay) within the vz.gay & jajanserver.com ecosystem is governed as follows:'
                  )}
                </p>
                <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  <li>
                    <strong className="text-slate-800 dark:text-slate-200">
                      {t('Akun VZ (accounts.vz.gay SSO):', 'VZ Accounts (accounts.vz.gay SSO):')}
                    </strong>{' '}
                    {t(
                      'Autentikasi melalui OIDC PKCE S256 hanya menyimpan pengidentifikasi akun (sub), nama tampilan, dan email dasar dalam cookie sesi HttpOnly, Secure, SameSite=None, Partitioned untuk memverifikasi kepemilikan bundel serta sinkronisasi lintas perangkat.',
                      'Authentication via OIDC PKCE S256 stores only your minimal account identifier (sub), display name, and primary email inside an HttpOnly, Secure, SameSite=None, Partitioned session cookie to verify bundle ownership and cross-device sync.'
                    )}
                  </li>
                  <li>
                    <strong className="text-slate-800 dark:text-slate-200">
                      {t('Enkripsi Kunci Host & Token API Publik:', 'Host Key Encryption & Public API Tokens:')}
                    </strong>{' '}
                    {t(
                      'Token Public REST API (vzs_...) disimpan hanya sebagai hash kriptografis SHA-256 (nilai asli tidak pernah disimpan di basis data). Kunci API mirror pribadi Anda (VZ Files, Gofile, Catbox, Pixeldrain, dll.) dienkripsi AES-256-GCM saat disimpan dan hanya boleh digunakan secara sah tanpa penyalahgunaan kuota.',
                      'Public REST API tokens (vzs_...) are stored exclusively as SHA-256 digests (plaintext is never saved). Your personal mirror host keys (VZ Files, Gofile, Catbox, Pixeldrain, etc.) are sealed with AES-256-GCM encryption at rest and must only be used legitimately without quota abuse.'
                    )}
                  </li>
                  <li>
                    <strong className="text-slate-800 dark:text-slate-200">
                      {t('Dasbor Manajemen Tautan & Link-Checker:', 'Link Management Dashboard & Link-Checker:')}
                    </strong>{' '}
                    {t(
                      'Dasbor menyimpan metadata bundel (slug, judul, ukuran, checksum SHA-256 opsional, kata sandi ter-hash scrypt + salt acak, tautan mirror, dan status HTTP berkala). Halaman bundel (/s/...) dipasangi header noindex. Anda dapat mencabut token, menghapus kunci host, atau menghapus bundel kapan saja; tim vz.gay berhak mencabut slug jika ada pelanggaran hukum atau laporan penyalahgunaan.',
                      'The dashboard stores bundle metadata (slug, title, size, optional SHA-256 checksum, scrypt-salted passphrase hash, mirror links, and cron HTTP check status). Share pages (/s/...) emit noindex headers. You can revoke tokens, delete host keys, or remove bundles anytime; vz.gay may revoke slugs upon verified legal or abuse reports.'
                    )}
                  </li>
                </ul>
              </section>
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-6 py-4 dark:border-[#232732] dark:bg-[#0B0E14]">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <a
                  href={openTab === 'terms' ? 'https://vz.gay/legal/terms' : 'https://vz.gay/legal/privacy'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  <span>
                    {openTab === 'terms'
                      ? t('Ketentuan di vz.gay', 'Terms on vz.gay')
                      : t('Privasi di vz.gay', 'Privacy on vz.gay')}
                  </span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </a>
                <a
                  href="https://vz.gay/legal/abuse"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-slate-600 hover:text-slate-900 hover:underline dark:text-slate-400 dark:hover:text-white"
                >
                  {t('Laporkan Penyalahgunaan', 'Report Abuse')}
                </a>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:hover:bg-blue-500"
              >
                {t('Saya Mengerti & Lanjutkan', 'I Understand & Continue')}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
