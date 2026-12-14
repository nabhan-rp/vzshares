'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import {
  normalizeAllowedEmails,
  type ShareAccessMode,
  type SharePrivacyPreset,
} from '@/lib/access-policy';
import {
  formatDateTimeWib,
  type PublicShareAccessKey,
  type PublicShareBundle,
} from '@/lib/shares-core';
import { useApp } from './AppProviders';

// ── 1. Edit Link Modal (Title, Notes, Custom Slug, 4 Privacy Presets, Private Controls, PIN, Expiry) ──

export function EditLinkModal({
  bundle,
  onClose,
  onSaved,
}: {
  bundle: PublicShareBundle;
  onClose: () => void;
  onSaved: (updated: PublicShareBundle) => void;
}) {
  const { t } = useApp();
  const [title, setTitle] = useState(bundle.title);
  const [notes, setNotes] = useState(bundle.notes || '');
  const [customSlug, setCustomSlug] = useState(bundle.slug);
  const [privacyPreset, setPrivacyPreset] = useState<SharePrivacyPreset>(
    bundle.privacyPreset ??
      (bundle.visibility !== 'public'
        ? bundle.hasPassword
          ? 'stealth_locked'
          : 'stealth_unlocked'
        : bundle.hasPassword
          ? 'public_locked'
          : 'public_unlocked')
  );
  const [accessMode, setAccessMode] = useState<ShareAccessMode>(
    bundle.accessMode === 'sso_only' || bundle.accessMode === 'allowlist'
      ? bundle.accessMode
      : 'open'
  );
  const [allowedEmailsText, setAllowedEmailsText] = useState((bundle.allowedEmails || []).join(', '));
  const [requireKey, setRequireKey] = useState(Boolean(bundle.requireKey));
  const [newPassword, setNewPassword] = useState('');
  const [expiresInDays, setExpiresInDays] = useState<string>('keep');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isLockedPreset = privacyPreset === 'public_locked' || privacyPreset === 'stealth_locked';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isLockedPreset && !bundle.hasPassword && !newPassword.trim()) {
      setError(
        t(
          'Mode terkunci (PIN) memerlukan kata sandi/PIN baru.',
          'Locked (PIN) mode requires a PIN/password.'
        )
      );
      return;
    }

    const parsedEmails = normalizeAllowedEmails(allowedEmailsText);
    if (accessMode === 'allowlist' && parsedEmails.length === 0) {
      setError(
        t(
          'Masukkan minimal satu alamat email valid untuk mode Allowlist.',
          'Enter at least one valid email address for Allowlist mode.'
        )
      );
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        notes: notes.trim(),
        privacyPreset,
        accessMode:
          accessMode === 'sso_only' || accessMode === 'allowlist'
            ? accessMode
            : isLockedPreset
              ? 'pin'
              : 'open',
        allowedEmails: parsedEmails,
        requireKey,
        clearPassword: !isLockedPreset,
      };
      if (customSlug.trim() && customSlug.trim().toLowerCase() !== bundle.slug) {
        payload.newSlug = customSlug.trim().toLowerCase();
      }
      if (isLockedPreset && newPassword.trim()) {
        payload.password = newPassword.trim();
        payload.clearPassword = false;
      }
      if (expiresInDays !== 'keep') {
        payload.expiresInDays = expiresInDays === 'never' ? null : Number(expiresInDays);
      }

      const res = await fetch(`/api/v1/dashboard/links/${encodeURIComponent(bundle.slug)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { bundle?: PublicShareBundle; error?: string };
      if (!res.ok || !data.bundle) {
        setError(data.error || t('Gagal menyimpan perubahan.', 'Failed to save changes.'));
        return;
      }
      onSaved(data.bundle);
    } finally {
      setSaving(false);
    }
  };

  const presetOptions: Array<{
    id: SharePrivacyPreset;
    label: string;
    sub: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'public_unlocked',
      label: t('Publik Terbuka', 'Public Unlocked'),
      sub: t('Tampil di direktori publik', 'Listed in public directory'),
      icon: Globe,
    },
    {
      id: 'public_locked',
      label: t('Publik PIN', 'Public Locked'),
      sub: t('Tampil di direktori + PIN', 'Listed + requires PIN'),
      icon: Lock,
    },
    {
      id: 'stealth_unlocked',
      label: t('Stealth Terbuka', 'Stealth Unlocked'),
      sub: t('Tersembunyi dari beranda', 'Hidden from directory'),
      icon: EyeOff,
    },
    {
      id: 'stealth_locked',
      label: t('Stealth PIN', 'Stealth Locked'),
      sub: t('Tersembunyi + kunci PIN', 'Hidden + requires PIN'),
      icon: Shield,
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-link-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#232732] dark:bg-[#101319]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="edit-link-modal-title"
              className="font-display text-lg font-bold text-slate-950 dark:text-white"
            >
              {t('Edit Tautan & Mode Privasi', 'Edit Link & Privacy Mode')}
            </h2>
            <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
              /s/{bundle.slug}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Tutup dialog edit', 'Close edit dialog')}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#171B24] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('Judul Bundel', 'Bundle Title')}
              </label>
              <input
                id="edit-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="edit-slug" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('Slug Kustom', 'Custom Slug')}
              </label>
              <input
                id="edit-slug"
                type="text"
                value={customSlug}
                onChange={(e) => setCustomSlug(e.target.value)}
                placeholder="nama-tautan-baru"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('Catatan (Opsional)', 'Notes (Optional)')}
            </label>
            <textarea
              id="edit-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-[#2C3240] dark:bg-[#0B0E14] dark:text-slate-100"
            />
          </div>

          {/* 4 Explicit Privacy Presets */}
          <div>
            <div className="mb-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('Mode Privasi', 'Privacy Mode')}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {presetOptions.map((opt) => {
                const Icon = opt.icon;
                const active = privacyPreset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setPrivacyPreset(opt.id);
                      if (opt.id === 'public_unlocked' || opt.id === 'stealth_unlocked') {
                        setNewPassword('');
                      }
                    }}
                    className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/30'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-[#232732] dark:bg-[#0B0E14] dark:hover:bg-[#171B24]'
                    }`}
                  >
                    <Icon
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        active ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white">
                        {opt.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">{opt.sub}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* PIN / Passphrase */}
          <div
            className={`rounded-lg border p-3.5 transition-colors ${
              isLockedPreset
                ? 'border-slate-200 bg-slate-50 dark:border-[#232732] dark:bg-[#0B0E14]'
                : 'cursor-not-allowed border-slate-200/80 bg-slate-100/90 dark:border-[#1E232D] dark:bg-[#0D1017]'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="edit-pin"
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  isLockedPreset
                    ? 'text-slate-700 dark:text-slate-300'
                    : 'cursor-not-allowed text-slate-400 dark:text-slate-500'
                }`}
              >
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isLockedPreset
                    ? t('PIN / Sandi Proteksi (Wajib untuk Mode PIN)', 'Protection PIN / Password (Required for PIN mode)')
                    : t('PIN / Sandi (Nonaktif · Mode Terbuka)', 'PIN / Password (Disabled · Open Mode)')}
                </span>
              </label>
              {bundle.hasPassword && !isLockedPreset && (
                <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  {t('PIN lama akan dihapus otomatis', 'Existing PIN will be cleared')}
                </span>
              )}
            </div>
            <input
              id="edit-pin"
              type="password"
              disabled={!isLockedPreset}
              value={isLockedPreset ? newPassword : ''}
              onChange={(e) => {
                if (!isLockedPreset) return;
                setNewPassword(e.target.value);
              }}
              title={
                !isLockedPreset
                  ? t(
                      'Nonaktif pada mode Terbuka — pilih Publik PIN atau Stealth PIN untuk mengisi PIN',
                      'Disabled in Open mode — select Public PIN or Stealth PIN to set a PIN'
                    )
                  : undefined
              }
              placeholder={
                !isLockedPreset
                  ? t('Dinonaktifkan — tautan terbuka tanpa PIN', 'Disabled — open link without PIN')
                  : bundle.hasPassword
                    ? t('Kosongkan untuk pertahankan PIN saat ini', 'Leave blank to keep current PIN')
                    : t('Masukkan PIN / sandi baru...', 'Enter new PIN / password...')
              }
              className={`mt-1.5 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
                !isLockedPreset
                  ? 'cursor-not-allowed select-none border-slate-200 bg-slate-200/70 text-slate-400 placeholder:text-slate-400 dark:border-[#1E232D] dark:bg-[#141820] dark:text-slate-500 dark:placeholder:text-slate-600'
                  : 'border-slate-300 bg-white text-slate-900 focus:border-blue-500 dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100'
              }`}
            />
          </div>

          {/* Private Controls (SSO / Email Allowlist / Require Key) */}
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-[#232732] dark:bg-[#0B0E14]">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {t('Kontrol Privat VZ RTC (Otomatis Tersembunyi dari Direktori)', 'VZ RTC Private Controls (Auto-Hidden from Directory)')}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-access-mode" className="block text-xs text-slate-600 dark:text-slate-400">
                  {t('Gerbang Akun VZ', 'VZ Account Gate')}
                </label>
                <select
                  id="edit-access-mode"
                  value={accessMode === 'sso_only' || accessMode === 'allowlist' ? accessMode : 'open'}
                  onChange={(e) => setAccessMode(e.target.value as ShareAccessMode)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100"
                >
                  <option value="open">{t('Tanpa syarat login VZ', 'No VZ sign-in required')}</option>
                  <option value="sso_only">{t('Khusus Login Akun VZ (SSO)', 'VZ Accounts SSO Only')}</option>
                  <option value="allowlist">{t('Allowlist Email Tertentu', 'Specific Email Allowlist')}</option>
                </select>
              </div>
              <div>
                <label htmlFor="edit-expiry" className="block text-xs text-slate-600 dark:text-slate-400">
                  {t('Perbarui Masa Aktif', 'Update Expiration')}
                </label>
                <select
                  id="edit-expiry"
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100"
                >
                  <option value="keep">{t('Pertahankan jadwal saat ini', 'Keep current expiry')}</option>
                  <option value="1">{t('1 Hari dari sekarang', '1 Day from now')}</option>
                  <option value="7">{t('7 Hari dari sekarang', '7 Days from now')}</option>
                  <option value="30">{t('30 Hari dari sekarang', '30 Days from now')}</option>
                  <option value="never">{t('Tanpa batas waktu', 'Never expires')}</option>
                </select>
              </div>
            </div>

            {accessMode === 'allowlist' && (
              <div>
                <label htmlFor="edit-allowlist" className="block text-xs text-slate-600 dark:text-slate-400">
                  {t('Daftar Email Diizinkan (pisahkan koma atau baris baru)', 'Allowed Emails (comma or newline separated)')}
                </label>
                <textarea
                  id="edit-allowlist"
                  rows={2}
                  value={allowedEmailsText}
                  onChange={(e) => setAllowedEmailsText(e.target.value)}
                  placeholder="alice@vz.gay, bob@example.com"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100"
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={requireKey}
                onChange={(e) => setRequireKey(e.target.checked)}
                className="rounded border-slate-300"
              />
              <span>
                {t(
                  'Wajibkan Kunci Undangan Pribadi (?key=pk_...) untuk membuka tautan ini',
                  'Require Personal Invite Key (?key=pk_...) to open this link'
                )}
              </span>
            </label>
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-[#232732]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
            >
              {t('Batal', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 dark:hover:bg-blue-500"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{saving ? t('Menyimpan...', 'Saving...') : t('Simpan Perubahan', 'Save Changes')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── 2. Personal Invite / Access Keys Modal (?key=pk_...) ──

export function AccessKeysModal({
  bundle,
  onClose,
}: {
  bundle: PublicShareBundle;
  onClose: () => void;
}) {
  const { t, locale } = useApp();
  const [keys, setKeys] = useState<PublicShareAccessKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [label, setLabel] = useState('');
  const [maxUses, setMaxUses] = useState<string>('1');
  const [expiresInDays, setExpiresInDays] = useState<string>('7');
  const [creating, setCreating] = useState(false);
  const [freshInvite, setFreshInvite] = useState<{ plaintextKey: string; inviteUrl: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await fetch(`/api/v1/dashboard/links/${encodeURIComponent(bundle.slug)}/keys`, {
          cache: 'no-store',
        });
        if (res.ok && mounted) {
          const data = (await res.json()) as { keys?: PublicShareAccessKey[] };
          setKeys(data.keys || []);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [bundle.slug]);

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setFreshInvite(null);
    try {
      const res = await fetch(`/api/v1/dashboard/links/${encodeURIComponent(bundle.slug)}/keys`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: label.trim() || 'Undangan Pribadi',
          maxUses: maxUses === 'unlimited' ? null : Number(maxUses),
          expiresInDays: expiresInDays === 'never' ? null : Number(expiresInDays),
        }),
      });
      const data = (await res.json()) as {
        key?: PublicShareAccessKey;
        plaintextKey?: string;
        inviteUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.key || !data.plaintextKey || !data.inviteUrl) {
        setError(data.error || t('Gagal membuat kunci undangan.', 'Failed to create invite key.'));
        return;
      }
      setKeys((prev) => [data.key!, ...prev]);
      setFreshInvite({ plaintextKey: data.plaintextKey, inviteUrl: data.inviteUrl });
      setLabel('');
    } finally {
      setCreating(false);
    }
  };

  const handleRevokeKey = async (id: string) => {
    const res = await fetch(
      `/api/v1/dashboard/links/${encodeURIComponent(bundle.slug)}/keys?id=${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      setKeys((prev) => prev.filter((k) => k.id !== id));
    }
  };

  const handleCopyInvite = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="access-keys-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#232732] dark:bg-[#101319]">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="access-keys-modal-title"
              className="flex items-center gap-2 font-display text-lg font-bold text-slate-950 dark:text-white"
            >
              <KeyRound className="h-5 w-5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>{t('Kunci Akses Undangan (?key=...)', 'Personal Invite Keys (?key=...)')}</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {bundle.title} · <span className="font-mono">/s/{bundle.slug}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Tutup dialog kunci akses', 'Close access keys dialog')}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#171B24] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!bundle.requireKey && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
            {t(
              'Tips: Aktifkan opsi "Wajibkan Kunci Undangan (?key=...)" di menu Edit Tautan agar pengunjung tanpa kunci ditolak.',
              'Tip: Enable "Require Personal Invite Key (?key=...)" in Edit Link so visitors without a key are blocked.'
            )}
          </div>
        )}

        <form onSubmit={handleCreateKey} className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-[#232732] dark:bg-[#0B0E14]">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label htmlFor="key-label" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('Label Penerima', 'Recipient Label')}
              </label>
              <input
                id="key-label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={t('Mis. Tim QA', 'e.g. QA Team')}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="key-max-uses" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('Kuota Pakai', 'Max Uses')}
              </label>
              <select
                id="key-max-uses"
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100"
              >
                <option value="1">{t('1× (Sekali pakai)', '1× (One-time)')}</option>
                <option value="5">5×</option>
                <option value="25">25×</option>
                <option value="unlimited">{t('Tanpa batas', 'Unlimited')}</option>
              </select>
            </div>
            <div>
              <label htmlFor="key-expiry" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('Kedaluwarsa', 'Expires')}
              </label>
              <select
                id="key-expiry"
                value={expiresInDays}
                onChange={(e) => setExpiresInDays(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 dark:border-[#2C3240] dark:bg-[#101319] dark:text-slate-100"
              >
                <option value="1">{t('1 Hari', '1 Day')}</option>
                <option value="7">{t('7 Hari', '7 Days')}</option>
                <option value="30">{t('30 Hari', '30 Days')}</option>
                <option value="never">{t('Tanpa batas', 'Never')}</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={creating}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{t('Buat Kunci Undangan Baru', 'Generate Invite Key')}</span>
          </button>
        </form>

        {freshInvite && (
          <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 dark:border-emerald-900/50 dark:bg-emerald-950/30">
            <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              {t('Tautan Undangan Siap Dibagikan (Hanya tampil sekali):', 'Invite URL Ready (Shown once only):')}
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <code className="flex-1 truncate rounded bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800 dark:bg-[#0B0E14] dark:text-slate-200">
                {freshInvite.inviteUrl}
              </code>
              <button
                type="button"
                onClick={() => void handleCopyInvite(freshInvite.inviteUrl)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                {copiedKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedKey ? t('Tersalin', 'Copied') : t('Salin', 'Copy')}</span>
              </button>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 text-xs text-red-600 dark:text-red-400">
            {error}
          </p>
        )}

        <div className="mt-5">
          <h3 className="text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
            {t('Daftar Kunci Aktif', 'Active Keys')} ({keys.length})
          </h3>
          {loading ? (
            <div className="py-6 text-center text-xs text-slate-500">{t('Memuat kunci...', 'Loading keys...')}</div>
          ) : keys.length === 0 ? (
            <div className="mt-2 rounded-lg border border-dashed border-slate-200 py-6 text-center text-xs text-slate-500 dark:border-[#232732] dark:text-slate-400">
              {t('Belum ada kunci undangan pribadi untuk bundel ini.', 'No personal invite keys created yet.')}
            </div>
          ) : (
            <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-[#232732] dark:border-[#232732]">
              {keys.map((k) => (
                <li key={k.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white">{k.label}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {k.keyPrefix}•••• · {t('Dipakai', 'Used')} {k.usedCount}
                      {k.maxUses !== null ? `/${k.maxUses}` : '/∞'} ·{' '}
                      {k.expiresAt
                        ? formatDateTimeWib(k.expiresAt, locale, true)
                        : t('Tanpa batas', 'No expiry')}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRevokeKey(k.id)}
                    aria-label={t(`Cabut kunci ${k.label}`, `Revoke key ${k.label}`)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-red-600 hover:bg-red-50 dark:border-[#2C3240] dark:text-red-400 dark:hover:bg-red-950/30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t('Cabut', 'Revoke')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

// ── 3. Confirm Action Modal (Rotate Slug / Revoke Permanently) ──

export function ConfirmActionModal({
  title,
  description,
  confirmLabel,
  danger,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useApp();
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-[#232732] dark:bg-[#101319]">
        <div className="flex items-start gap-3">
          <span
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
              danger
                ? 'bg-red-100 text-red-600 dark:bg-red-950/50 dark:text-red-400'
                : 'bg-amber-100 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400'
            }`}
          >
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="confirm-action-title" className="font-display text-base font-bold text-slate-950 dark:text-white">
              {title}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {description}
            </p>
          </div>
        </div>
        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-[#2C3240] dark:text-slate-200 dark:hover:bg-[#171B24]"
          >
            {t('Batal', 'Cancel')}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${
              danger
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
