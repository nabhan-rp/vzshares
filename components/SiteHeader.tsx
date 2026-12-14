'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BookOpen,
  ExternalLink,
  FolderSync,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Server,
  Share2,
  ShieldCheck,
  Sun,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useApp, type ThemeMode } from './AppProviders';
import { PWAInstallButton } from './PWAInstallButton';

export function SiteHeader() {
  const pathname = usePathname();
  const {
    theme,
    setTheme,
    locale,
    setLocale,
    user,
    previewWorkspaceAvailable,
    signOut,
    signInWorkspace,
    accountModalOpen,
    setAccountModalOpen,
    setLegalModal,
    t,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [wsName, setWsName] = useState('Anggota VZ');
  const [wsEmail, setWsEmail] = useState('member@vz.gay');
  const [signingIn, setSigningIn] = useState(false);

  const navItems = [
    { href: '/', label: t('Unggah', 'Upload'), icon: Upload },
    { href: '/dashboard', label: t('Dashboard', 'Dashboard'), icon: LayoutDashboard },
    { href: '/hosts', label: t('Daftar Mirror', 'Mirrors'), icon: Server },
    { href: '/bundles', label: t('Direktori Publik', 'Public Directory'), icon: FolderSync },
    { href: '/docs', label: t('Dokumentasi', 'Docs'), icon: BookOpen },
  ];

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const cycleTheme = () => {
    const order: ThemeMode[] = ['dark', 'light', 'system'];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
  };

  const handleWorkspaceSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    try {
      await signInWorkspace(wsName, wsEmail);
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 h-16 border-b border-slate-200 bg-white/90 backdrop-blur-md dark:border-[#232732] dark:bg-[#0B0E14]/90">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          {/* Brand Wordmark */}
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-slate-900 transition-opacity hover:opacity-90 dark:text-slate-100"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-900 text-white dark:border-[#2C3240] dark:bg-[#171B24] dark:text-blue-400">
                <Share2 className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
                VZ Shares
              </span>
              <span className="hidden font-mono text-xs text-slate-500 whitespace-nowrap sm:inline dark:text-slate-400">
                shares.vz.gay
              </span>
            </Link>

            {/* Desktop Nav */}
            <nav aria-label={t('Navigasi utama', 'Main navigation')} className="hidden items-center gap-1 md:flex">
              {navItems.map((item) => {
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-slate-100 text-slate-950 dark:bg-[#171B24] dark:text-white'
                        : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#171B24]/70 dark:hover:text-slate-100'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            {/* Language Switcher */}
            <div
              role="group"
              aria-label={t('Pilih bahasa', 'Select language')}
              className="hidden items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium sm:flex dark:border-[#232732] dark:bg-[#101319]"
            >
              <button
                type="button"
                onClick={() => setLocale('id')}
                className={`rounded px-2 py-1 transition-colors ${
                  locale === 'id'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232732] dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                ID
              </button>
              <button
                type="button"
                onClick={() => setLocale('en')}
                className={`rounded px-2 py-1 transition-colors ${
                  locale === 'en'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-[#232732] dark:text-white'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                EN
              </button>
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={cycleTheme}
              aria-label={t(`Ganti tema (saat ini: ${theme})`, `Switch theme (current: ${theme})`)}
              title={t(`Tema: ${theme}`, `Theme: ${theme}`)}
              className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-[#232732] dark:bg-[#101319] dark:text-slate-300 dark:hover:bg-[#171B24]"
            >
              {theme === 'light' ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : theme === 'dark' ? (
                <Moon className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Monitor className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {/* PWA Install Button (hidden in standalone / unsupported) */}
            <PWAInstallButton />

            {/* Primary Account Action */}
            {user ? (
              <button
                type="button"
                onClick={() => setAccountModalOpen(true)}
                className="flex h-9 items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-900 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-[#232732] dark:bg-[#171B24] dark:text-slate-100 dark:hover:bg-[#1F2532]"
              >
                <User className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span className="max-w-[110px] truncate">{user.name}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAccountModalOpen(true)}
                className="flex h-9 items-center gap-2 rounded-md bg-blue-600 px-3.5 text-sm font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                <span>{t('Masuk VZ', 'Sign in')}</span>
              </button>
            )}

            {/* Mobile Menu Button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={t('Buka menu navigasi', 'Toggle navigation menu')}
              aria-expanded={mobileMenuOpen}
              className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 text-slate-700 md:hidden dark:border-[#232732] dark:text-slate-300"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="border-b border-slate-200 bg-white px-4 py-3 md:hidden dark:border-[#232732] dark:bg-[#101319]">
            <nav className="flex flex-col gap-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium ${
                      active
                        ? 'bg-slate-100 text-slate-950 dark:bg-[#171B24] dark:text-white'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3 dark:border-[#232732]">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t('Bahasa', 'Language')}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setLocale('id')}
                  className={`rounded px-2.5 py-1 text-xs font-medium ${
                    locale === 'id'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 dark:bg-[#171B24] dark:text-slate-300'
                  }`}
                >
                  Indonesia
                </button>
                <button
                  type="button"
                  onClick={() => setLocale('en')}
                  className={`rounded px-2.5 py-1 text-xs font-medium ${
                    locale === 'en'
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 dark:bg-[#171B24] dark:text-slate-300'
                  }`}
                >
                  English
                </button>
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between border-t border-slate-200 pt-2.5 dark:border-[#232732]">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {t('Kebijakan Layanan', 'Legal Policy')}
              </span>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setLegalModal('all');
                }}
                className="inline-flex items-center gap-1.5 rounded bg-slate-100 px-2.5 py-1 text-xs font-medium text-blue-600 hover:bg-slate-200 dark:bg-[#171B24] dark:text-blue-400 dark:hover:bg-[#1F2532]"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('Privasi & Ketentuan', 'Privacy & Terms')}</span>
              </button>
            </div>
          </div>
        )}
      </header>

      {/* VZ Accounts Modal */}
      {accountModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="vz-account-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAccountModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#232732] dark:bg-[#101319]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="vz-account-modal-title"
                  className="font-display text-lg font-bold text-slate-900 dark:text-white"
                >
                  {user ? t('Akun VZ Terhubung', 'Connected VZ Account') : t('Masuk dengan Akun VZ', 'Sign in with VZ Accounts')}
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  {user
                    ? t('Kelola sesi masuk dan bundel mirror Anda.', 'Manage your active session and mirror bundles.')
                    : t(
                        'Sinkronkan riwayat bundel mirror dan kelola tautan Anda melalui accounts.vz.gay.',
                        'Sync your mirror bundle history and manage links via accounts.vz.gay.'
                      )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAccountModalOpen(false)}
                aria-label={t('Tutup dialog akun', 'Close account dialog')}
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#171B24] dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {user ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-[#232732] dark:bg-[#171B24]">
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">{user.name}</div>
                  <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                    {user.email || user.sub}
                  </div>
                </div>
                <Link
                  href="/dashboard"
                  onClick={() => setAccountModalOpen(false)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 dark:hover:bg-blue-500"
                >
                  <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                  <span>{t('Buka Dashboard Kelola Tautan', 'Open Link Management Dashboard')}</span>
                </Link>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <a
                    href="https://myaccount.vz.gay"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    <span>myaccount.vz.gay</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>{t('Keluar', 'Sign out')}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                <a
                  href={`/api/auth/login?returnTo=${encodeURIComponent(pathname || '/')}`}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 dark:hover:bg-blue-500"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>{t('Lanjutkan dengan accounts.vz.gay', 'Continue with accounts.vz.gay')}</span>
                </a>

                {previewWorkspaceAvailable && (
                  <form
                    onSubmit={handleWorkspaceSignIn}
                    className="space-y-3 border-t border-slate-200 pt-4 dark:border-[#232732]"
                  >
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {t('Atau masuk cepat sesi akun lokal:', 'Or quick session sign-in:')}
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <div>
                        <label htmlFor="ws-name" className="block text-xs text-slate-600 dark:text-slate-400">
                          {t('Nama Tampilan', 'Display Name')}
                        </label>
                        <input
                          id="ws-name"
                          type="text"
                          value={wsName}
                          onChange={(e) => setWsName(e.target.value)}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 dark:border-[#2C3240] dark:bg-[#171B24] dark:text-slate-100"
                        />
                      </div>
                      <div>
                        <label htmlFor="ws-email" className="block text-xs text-slate-600 dark:text-slate-400">
                          Email
                        </label>
                        <input
                          id="ws-email"
                          type="email"
                          value={wsEmail}
                          onChange={(e) => setWsEmail(e.target.value)}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 dark:border-[#2C3240] dark:bg-[#171B24] dark:text-slate-100"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={signingIn}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 disabled:opacity-60 dark:border-[#2C3240] dark:bg-[#171B24] dark:text-slate-200 dark:hover:bg-[#1F2532]"
                    >
                      {signingIn
                        ? t('Memproses...', 'Signing in...')
                        : t('Masuk Sesi Cepat', 'Quick Session Sign-In')}
                    </button>
                  </form>
                )}

                <p className="border-t border-slate-200 pt-3 text-[11px] leading-relaxed text-slate-500 dark:border-[#232732] dark:text-slate-400">
                  {t('Dengan melanjutkan, Anda menyetujui', 'By continuing, you agree to the')}{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAccountModalOpen(false);
                      setLegalModal('terms');
                    }}
                    className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {t('Ketentuan Host Mirror & vz.gay', 'Mirror & vz.gay Terms')}
                  </button>{' '}
                  {t('dan', 'and')}{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setAccountModalOpen(false);
                      setLegalModal('privacy');
                    }}
                    className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {t('Kebijakan Privasi', 'Privacy Policy')}
                  </button>
                  .
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
