'use client';

import React, { useEffect } from 'react';
import { ExternalLink, FileText, Globe2, KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from './AppProviders';

export type LegalModalTab = 'privacy' | 'terms';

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
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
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
                    : t('Kebijakan Privasi Mirror & Ekosistem vz.gay', 'Mirror Hosts & vz.gay Privacy Policy')}
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  {t(
                    'Penjelasan tata kelola berkas pada host mirror eksternal serta privasi akun, enkripsi API, dan dasbor tautan vz.gay.',
                    'How files are governed by external mirror hosts, followed by vz.gay account, API encryption, and link dashboard policies.'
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

            {/* Segmented Switcher: Terms | Privacy */}
            <div className="border-b border-slate-200 bg-slate-50/70 px-6 py-2.5 dark:border-[#232732] dark:bg-[#0B0E14]">
              <div
                role="tablist"
                aria-label={t('Pilih dokumen legal', 'Select legal document')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-[#232732] dark:bg-[#101319]"
              >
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
                  <span>{t('Ketentuan Layanan (ToS)', 'Terms of Service')}</span>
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
              {openTab === 'terms' ? (
                <>
                  {/* Bagian 1 (Pertama): Aturan & ToS Host Mirror Masing-Masing */}
                  <section className="space-y-3">
                    <div className="flex items-center gap-2 font-display text-base font-bold text-slate-950 dark:text-white">
                      <Globe2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                      <h3>
                        {t(
                          '01. Ketentuan Berkas pada Masing-Masing Host Mirror Tujuan',
                          '01. File Terms Governed by Each Selected Mirror Host'
                        )}
                      </h3>
                    </div>
                    <p>
                      {t(
                        'VZ Shares (shares.vz.gay / share.vz.gay) berfungsi sebagai mesin distribusi paralel multi-mirror dan pemantau kesehatan tautan. Saat Anda mengunggah berkas ke host mirror eksternal (seperti Gofile, Pixeldrain, Catbox, Litterbox, TmpFiles, Uguu, VZ Files, atau endpoint publik lain), berkas tersebut disimpan oleh penyedia host tujuan dan tunduk sepenuhnya pada Ketentuan Layanan (Terms of Service) serta kebijakan konten masing-masing host mirror tersebut.',
                        'VZ Shares (shares.vz.gay / share.vz.gay) acts as a parallel multi-mirror distributor and link-health monitor. When you upload files to external mirror hosts (such as Gofile, Pixeldrain, Catbox, Litterbox, TmpFiles, Uguu, VZ Files, or other public endpoints), those files are stored by each destination provider and are governed strictly by the respective mirror host’s Terms of Service and acceptable-use policies.'
                      )}
                    </p>
                    <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                      <li>
                        {t(
                          'Masa retensi berkas, batas ukuran unggahan, throttling unduhan, serta penghapusan otomatis karena tidak aktif (misal 1 jam, 24 jam, 30 hari, hingga permanen) ditentukan oleh masing-masing host mirror.',
                          'File retention windows, upload size caps, download throttling, and inactivity expiration (ranging from 1 hour, 24 hours, 30 days, up to permanent) are enforced solely by each mirror host.'
                        )}
                      </li>
                      <li>
                        {t(
                          'Setiap penyedia mirror berhak memblokir atau menghapus berkas secara sepihak berdasarkan laporan hak cipta (DMCA), malware, atau pelanggaran aturan di platform mereka tanpa pemberitahuan ke VZ Shares.',
                          'Each mirror provider reserves the right to remove files under DMCA takedowns, malware detection, or local policy violations independently of VZ Shares.'
                        )}
                      </li>
                      <li>
                        {t(
                          'Paket ekosistem VZ Desk (.vzdoc, .vzsheet, .vzslide, .vzcanvas, .vzdesk) wajib lolos pemeriksaan matriks perlindungan 6-izin (View, Comments, Edit, No Download, Copy, Create Shortcuts) sebelum diizinkan dikirim ke mirror eksternal.',
                          'VZ Desk packages (.vzdoc, .vzsheet, .vzslide, .vzcanvas, .vzdesk) must pass the 6-permission protection matrix (View, Comments, Edit, No Download, Copy, Create Shortcuts) before distribution to any external mirror.'
                        )}
                      </li>
                    </ul>
                  </section>

                  <hr className="border-slate-200 dark:border-[#232732]" />

                  {/* Bagian Akhir: Ketentuan Layanan vz.gay & VZ Shares sendiri */}
                  <section className="space-y-3">
                    <div className="flex items-center gap-2 font-display text-base font-bold text-slate-950 dark:text-white">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      <h3>
                        {t(
                          '02. Ketentuan Layanan Platform vz.gay & VZ Shares',
                          '02. vz.gay & VZ Shares Platform Terms of Service'
                        )}
                      </h3>
                    </div>
                    <p>
                      {t(
                        'Setelah ketentuan host mirror di atas, penggunaan layanan VZ Shares yang dioperasikan oleh PT Galeri Langkah Bahagia Yuwana (galbay) dalam ekosistem vz.gay & jajanserver.com mencakup aturan berikut:',
                        'In addition to each mirror host’s terms above, your use of VZ Shares operated by PT Galeri Langkah Bahagia Yuwana (galbay) within the vz.gay & jajanserver.com ecosystem is governed by the following terms:'
                      )}
                    </p>
                    <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                      <li>
                        <strong className="text-slate-800 dark:text-slate-200">
                          {t('Akun VZ (SSO):', 'VZ Accounts (SSO):')}
                        </strong>{' '}
                        {t(
                          'Autentikasi masuk melalui accounts.vz.gay (OIDC PKCE S256) terikat pada aturan keamanan akun VZ. Anda bertanggung jawab menjaga kerahasiaan sesi masuk dan tidak menyalahgunakan identitas akun.',
                          'Sign-in via accounts.vz.gay (OIDC PKCE S256) follows VZ Accounts security rules. You are responsible for safeguarding your active session and credentials.'
                        )}
                      </li>
                      <li>
                        <strong className="text-slate-800 dark:text-slate-200">
                          {t('Token API Publik & Enkripsi Kunci Host:', 'Public API Tokens & Host Key Encryption:')}
                        </strong>{' '}
                        {t(
                          'Token Public REST API (vzs_...) dan brankas kunci API mirror pribadi hanya boleh digunakan untuk otomasi distribusi berkas yang sah, tanpa scraping berlebihan, spam, atau penyalahgunaan kuota mirror.',
                          'Public REST API tokens (vzs_...) and stored mirror host keys may only be used for legitimate file distribution workflows without abusive automation or quota abuse.'
                        )}
                      </li>
                      <li>
                        <strong className="text-slate-800 dark:text-slate-200">
                          {t('Dasbor Manajemen Tautan & Link-Checker:', 'Link Management Dashboard & Link-Checker:')}
                        </strong>{' '}
                        {t(
                          'Anda dapat membuat, mengunci dengan kata sandi, memantau status HTTP berkala, atau menghapus bundel tautan Anda kapan saja dari dasbor. Tim vz.gay berhak mencabut slug bundel jika terdapat laporan pelanggaran hukum atau penyalahgunaan.',
                          'You may create, passphrase-protect, monitor HTTP health, or delete your share bundles from the dashboard at any time. vz.gay may revoke bundle slugs upon verified legal or abuse reports.'
                        )}
                      </li>
                      <li>
                        <strong className="text-slate-800 dark:text-slate-200">
                          {t('Transit Berkas Besar R2:', 'R2 Large-File Transit:')}
                        </strong>{' '}
                        {t(
                          'Penyimpanan transit potongan berkas (>40 MiB) bersifat sementara dan dihapus segera setelah fan-out selesai atau otomatis dibersihkan maksimal dalam 30 menit.',
                          'Chunked transit storage (>40 MiB) is strictly ephemeral and purged immediately after fan-out completion or automatically within 30 minutes.'
                        )}
                      </li>
                    </ul>
                  </section>
                </>
              ) : (
                <>
                  {/* Bagian 1 (Pertama): Privasi Berkas pada Masing-Masing Host Mirror */}
                  <section className="space-y-3">
                    <div className="flex items-center gap-2 font-display text-base font-bold text-slate-950 dark:text-white">
                      <Globe2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                      <h3>
                        {t(
                          '01. Privasi Berkas pada Masing-Masing Host Mirror Tujuan',
                          '01. File Privacy Across Selected External Mirror Hosts'
                        )}
                      </h3>
                    </div>
                    <p>
                      {t(
                        'Ketika berkas Anda diteruskan ke endpoint mirror pihak ketiga, kebijakan penyimpanan berkas, pencatatan log akses pengunduh (seperti alamat IP atau User-Agent), enkripsi server tujuan, serta visibilitas URL unduhan mengikuti Kebijakan Privasi masing-masing host mirror yang Anda pilih.',
                        'When your files are distributed to third-party mirror endpoints, file retention, downloader access logs (such as IP address or User-Agent), destination storage encryption, and URL visibility are governed by the Privacy Policy of each selected mirror host.'
                      )}
                    </p>
                    <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                      <li>
                        {t(
                          'Tautan langsung yang dihasilkan host mirror publik pada umumnya dapat dibuka oleh siapa pun yang mengetahui URL tersebut. Untuk berkas sensitif, aktifkan kata sandi bundel di VZ Shares dan/atau enkripsi berkas sebelum diunggah.',
                          'Direct URLs generated by public mirror hosts are typically accessible to anyone holding the link. For sensitive files, enable a bundle passphrase in VZ Shares and/or encrypt the file prior to upload.'
                        )}
                      </li>
                      <li>
                        {t(
                          'Untuk berkas <= 40 MiB dan impor tautan VZ Desk, penyaluran dilakukan secara Zero-Hop langsung di memori streaming tanpa menulis salinan permanen ke disk VZ Shares. Untuk berkas besar (> 40 MiB), potongan transit R2 dihapus seketika setelah distribusi selesai (maksimal retensi 30 menit).',
                          'For files <= 40 MiB and VZ Desk link ingestion, transfers stream Zero-Hop without permanent storage on VZ Shares. For larger files (> 40 MiB), R2 transit chunks are purged immediately upon completion (30-minute hard cap).'
                        )}
                      </li>
                    </ul>
                  </section>

                  <hr className="border-slate-200 dark:border-[#232732]" />

                  {/* Bagian Akhir: Kebijakan Privasi vz.gay & VZ Shares sendiri */}
                  <section className="space-y-3">
                    <div className="flex items-center gap-2 font-display text-base font-bold text-slate-950 dark:text-white">
                      <KeyRound className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      <h3>
                        {t(
                          '02. Kebijakan Privasi Ekosistem vz.gay (Akun VZ, Enkripsi API & Dasbor Tautan)',
                          '02. vz.gay Privacy Policy (VZ Accounts, API Encryption & Link Dashboard)'
                        )}
                      </h3>
                    </div>
                    <p>
                      {t(
                        'Untuk data yang dikelola langsung oleh layanan VZ Shares & PT Galeri Langkah Bahagia Yuwana (galbay) di infrastruktur vz.gay:',
                        'For data processed directly by VZ Shares and PT Galeri Langkah Bahagia Yuwana (galbay) on vz.gay infrastructure:'
                      )}
                    </p>
                    <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                      <li>
                        <strong className="text-slate-800 dark:text-slate-200">
                          {t('Akun VZ (accounts.vz.gay):', 'VZ Accounts (accounts.vz.gay):')}
                        </strong>{' '}
                        {t(
                          'Kami hanya menyimpan pengidentifikasi akun (sub), nama tampilan, dan email dasar dalam cookie sesi HttpOnly, Secure, SameSite=None, Partitioned guna memverifikasi kepemilikan bundel serta sinkronisasi lintas perangkat.',
                          'We store only your minimal account identifier (sub), display name, and primary email inside an HttpOnly, Secure, SameSite=None, Partitioned session cookie to verify bundle ownership and cross-device sync.'
                        )}
                      </li>
                      <li>
                        <strong className="text-slate-800 dark:text-slate-200">
                          {t('Enkripsi Kunci Host & Hashing Token API:', 'Host Key Encryption & API Token Hashing:')}
                        </strong>{' '}
                        {t(
                          'Token Public REST API (vzs_...) disimpan hanya dalam bentuk hash kriptografis SHA-256 (nilai asli tidak pernah disimpan di basis data). Kunci API host pribadi Anda (misal VZ Files, Gofile, Catbox, Pixeldrain) dienkripsi menggunakan AES-256-GCM sebelum disimpan.',
                          'Public REST API tokens (vzs_...) are stored exclusively as SHA-256 cryptographic digests (plaintext is never stored). Your personal mirror host API keys (e.g., VZ Files, Gofile, Catbox, Pixeldrain) are sealed with AES-256-GCM encryption at rest.'
                        )}
                      </li>
                      <li>
                        <strong className="text-slate-800 dark:text-slate-200">
                          {t('Dasbor Manajemen Tautan & Link-Checker:', 'Link Management Dashboard & Link-Checker:')}
                        </strong>{' '}
                        {t(
                          'Dasbor menyimpan metadata bundel (slug, judul, ukuran, checksum SHA-256 opsional, kata sandi ter-hash scrypt + salt acak, daftar tautan mirror, dan status HTTP hasil pemeriksaan cron). Halaman bundel publik (s/...) dipasangi header noindex agar tidak diindeks mesin pencari.',
                          'The dashboard stores bundle metadata (slug, title, size, optional SHA-256 checksum, scrypt-salted passphrase hash, mirror links, and cron HTTP check status). Public share pages (/s/...) emit noindex headers to stay excluded from search engines.'
                        )}
                      </li>
                      <li>
                        <strong className="text-slate-800 dark:text-slate-200">
                          {t('Kendali & Penghapusan Data:', 'User Control & Data Deletion:')}
                        </strong>{' '}
                        {t(
                          'Pemilik akun dapat mencabut token API, menghapus kunci API host terenkripsi, maupun menghapus bundel tautan kapan saja langsung dari dasbor.',
                          'Account owners can revoke API tokens, delete encrypted host keys, or remove share bundles at any time directly from the dashboard.'
                        )}
                      </li>
                    </ul>
                  </section>
                </>
              )}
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
                      ? t('Ketentuan lengkap di vz.gay', 'Full Terms on vz.gay')
                      : t('Privasi lengkap di vz.gay', 'Full Privacy on vz.gay')}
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
                {t('Tutup', 'Close')}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
