'use client';

import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  Shield,
  Trash2,
} from 'lucide-react';
import { formatDateTimeWib } from '@/lib/shares-core';
import { useApp } from './AppProviders';

interface TokenItem {
  id: string;
  label: string;
  tokenPrefix: string;
  tokenHashPreview: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

interface HostCredItem {
  hostId: string;
  hostName: string;
  keyHashPreview: string;
  updatedAt: string;
}

export function AccountVaultPanel() {
  const { t, locale, user, setAccountModalOpen, setLegalModal } = useApp();

  const [tokens, setTokens] = useState<TokenItem[]>([]);
  const [hostCreds, setHostCreds] = useState<HostCredItem[]>([]);
  const [loading, setLoading] = useState(false);

  const [newLabel, setNewLabel] = useState('');
  const [creating, setCreating] = useState(false);
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.all([
      fetch('/api/v1/account/tokens', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
      fetch('/api/v1/account/host-keys', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([tokData, keyData]: [
        { tokens?: TokenItem[] } | null,
        { credentials?: HostCredItem[] } | null,
      ]) => {
        if (!active) return;
        if (tokData?.tokens) setTokens(tokData.tokens);
        if (keyData?.credentials) setHostCreds(keyData.credentials);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setRevealedToken(null);
    try {
      const res = await fetch('/api/v1/account/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: newLabel.trim() || 'CLI / Automation Token' }),
      });
      if (res.ok) {
        const data = (await res.json()) as { token?: TokenItem; plaintextToken?: string };
        if (data.token) setTokens((prev) => [data.token!, ...prev]);
        if (data.plaintextToken) setRevealedToken(data.plaintextToken);
        setNewLabel('');
      }
    } finally {
      setCreating(false);
    }
  };

  const handleRevokeToken = async (id: string) => {
    const res = await fetch(`/api/v1/account/tokens?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setTokens((prev) => prev.filter((tok) => tok.id !== id));
    }
  };

  const handleDeleteHostCred = async (hostId: string) => {
    const res = await fetch(`/api/v1/account/host-keys?hostId=${encodeURIComponent(hostId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setHostCreds((prev) => prev.filter((c) => c.hostId !== hostId));
    }
  };

  const handleCopyPlaintext = async () => {
    if (!revealedToken) return;
    try {
      await navigator.clipboard.writeText(revealedToken);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 1800);
    } catch {
      // ignore
    }
  };

  if (!user) {
    return (
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-[#232732] dark:bg-[#101319]">
        <Shield className="mx-auto h-7 w-7 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        <h2 className="mt-3 font-display text-lg font-bold text-slate-950 dark:text-white">
          {t('Masuk dengan Akun VZ untuk Mengelola Token API', 'Sign in with VZ Accounts to Manage API Tokens')}
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
          {t(
            'Buat token Public REST API ter-hash untuk otomasi unggahan serta sinkronkan kunci API host mirror Anda (termasuk VZ Files).',
            'Create hashed Public REST API tokens for automated uploads and sync your personal mirror host keys (including VZ Files).'
          )}
        </p>
        <button
          type="button"
          onClick={() => setAccountModalOpen(true)}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 dark:hover:bg-blue-500"
        >
          <KeyRound className="h-4 w-4" aria-hidden="true" />
          <span>{t('Masuk VZ', 'Sign in')}</span>
        </button>
      </section>
    );
  }

  return (
    <div className="mt-6 space-y-6">
      {/* Section 1: Public REST API Client Tokens */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-[#232732] dark:bg-[#101319]">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
              {t('Token Akses Public REST API', 'Public REST API Access Tokens')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {t(
                'Token disimpan dalam bentuk hash kriptografis SHA-256. Nilai lengkap hanya ditampilkan sekali saat dibuat.',
                'Tokens are stored strictly as SHA-256 cryptographic hashes. The full value is shown once upon creation.'
              )}{' '}
              <button
                type="button"
                onClick={() => setLegalModal('privacy')}
                className="font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                {t('Privasi & Enkripsi API vz.gay', 'vz.gay API Encryption & Privacy')}
              </button>
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateToken} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <label htmlFor="new-token-label" className="sr-only">
            {t('Label token baru', 'New token label')}
          </label>
          <input
            id="new-token-label"
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder={t('Label token (misal: GitHub Actions Release, Skrip Backup)', 'Token label (e.g. CI Release Script, Backup CLI)')}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 dark:hover:bg-blue-500"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            <span>{t('Buat Token Baru', 'Generate Token')}</span>
          </button>
        </form>

        {revealedToken && (
          <div
            role="status"
            className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30"
          >
            <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              {t('Salin token ini sekarang — tidak akan ditampilkan kembali:', 'Copy this token now — it will not be shown again:')}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <code className="flex-1 break-all rounded bg-white px-3 py-1.5 font-mono text-xs text-slate-900 dark:bg-[#0B0E14] dark:text-emerald-200">
                {revealedToken}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyPlaintext()}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                {copiedToken ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedToken ? t('Tersalin', 'Copied') : t('Salin', 'Copy')}</span>
              </button>
            </div>
          </div>
        )}

        <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200 dark:border-[#232732]">
          <table className="w-full min-w-[540px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-[#232732] dark:bg-[#0B0E14] dark:text-slate-400">
                <th className="px-3.5 py-2.5 font-medium">{t('Label', 'Label')}</th>
                <th className="px-3.5 py-2.5 font-medium">{t('Prefiks & Hash', 'Prefix & Hash')}</th>
                <th className="px-3.5 py-2.5 font-medium">{t('Dibuat', 'Created')}</th>
                <th className="px-3.5 py-2.5 text-right font-medium">{t('Aksi', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#232732]">
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-3.5 py-6 text-center text-slate-500">
                    {t('Memuat token...', 'Loading tokens...')}
                  </td>
                </tr>
              ) : tokens.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3.5 py-6 text-center text-slate-500 dark:text-slate-400">
                    {t('Belum ada token API yang aktif.', 'No active API tokens yet.')}
                  </td>
                </tr>
              ) : (
                tokens.map((tok) => (
                  <tr key={tok.id}>
                    <td className="px-3.5 py-3 font-medium text-slate-900 dark:text-white">
                      {tok.label}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-slate-600 dark:text-slate-400">
                      {tok.tokenPrefix}•••• · sha256:{tok.tokenHashPreview}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-slate-500 tabular-nums dark:text-slate-400">
                      {formatDateTimeWib(tok.createdAt, locale, false)}
                    </td>
                    <td className="px-3.5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleRevokeToken(tok.id)}
                        aria-label={t(`Cabut token ${tok.label}`, `Revoke token ${tok.label}`)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-red-600 hover:border-red-300 hover:bg-red-50 dark:border-[#2C3240] dark:text-red-400 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t('Cabut', 'Revoke')}</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: Saved Encrypted Host Mirror Keys */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-[#232732] dark:bg-[#101319]">
        <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
          {t('Kunci API Mirror Tersimpan (Terenkripsi & Ter-Hash)', 'Saved Mirror Host Keys (Encrypted & Hashed)')}
        </h2>
        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
          {t(
            'Atur kunci API untuk VZ Files (files.vz.gay), Catbox, Gofile, atau Pixeldrain dari halaman Daftar Mirror agar sinkron ke akun Anda.',
            'Configure API keys for VZ Files (files.vz.gay), Catbox, Gofile, or Pixeldrain from the Mirrors Directory to sync with your account.'
          )}
        </p>

        <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200 dark:border-[#232732]">
          <table className="w-full min-w-[500px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-[#232732] dark:bg-[#0B0E14] dark:text-slate-400">
                <th className="px-3.5 py-2.5 font-medium">{t('Host Mirror', 'Mirror Host')}</th>
                <th className="px-3.5 py-2.5 font-medium">{t('Sidik Jari Hash', 'Hash Fingerprint')}</th>
                <th className="px-3.5 py-2.5 text-right font-medium">{t('Aksi', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#232732]">
              {hostCreds.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-3.5 py-6 text-center text-slate-500 dark:text-slate-400">
                    {t('Belum ada kunci API host tersimpan di akun Anda.', 'No host API keys saved to your account yet.')}
                  </td>
                </tr>
              ) : (
                hostCreds.map((cred) => (
                  <tr key={cred.hostId}>
                    <td className="px-3.5 py-3 font-medium text-slate-900 dark:text-white">
                      {cred.hostName}
                    </td>
                    <td className="px-3.5 py-3 font-mono text-slate-600 dark:text-slate-400">
                      {cred.keyHashPreview}
                    </td>
                    <td className="px-3.5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDeleteHostCred(cred.hostId)}
                        aria-label={t(`Hapus kunci ${cred.hostName}`, `Remove ${cred.hostName} key`)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-red-600 hover:border-red-300 dark:border-[#2C3240] dark:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t('Hapus', 'Remove')}</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
