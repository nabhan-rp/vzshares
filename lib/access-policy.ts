/**
 * Pure Access Policy Engine for VZ Shares (VZ RTC-style privacy, stealth, private SSO/allowlist,
 * personal invite keys ?key=..., temporary pause, expiration, tombstone anti-reuse, and R2 single-file SHA-256 helpers).
 *
 * Intentionally side-effect free so it is shared identically by SSR pages, Cloudflare Workers API routes, and unit tests.
 */

export type ShareVisibility = 'public' | 'stealth' | 'private';

export type SharePrivacyPreset =
  | 'public_unlocked'
  | 'public_locked'
  | 'stealth_unlocked'
  | 'stealth_locked';

export type ShareAccessMode = 'open' | 'pin' | 'sso_only' | 'allowlist';

export type ShareAccessDecisionCode =
  | 'allowed'
  | 'owner_bypass'
  | 'revoked_tombstone'
  | 'paused'
  | 'expired'
  | 'sso_required'
  | 'email_not_allowed'
  | 'key_required'
  | 'key_invalid'
  | 'pin_required'
  | 'pin_invalid';

export interface ShareAccessPolicySubject {
  slug: string;
  ownerSub: string | null;
  visibility: ShareVisibility;
  privacyPreset: SharePrivacyPreset;
  accessMode: ShareAccessMode;
  allowedEmails: string[];
  requireKey: boolean;
  hasPassword: boolean;
  isActive: boolean;
  isRevoked: boolean;
  expiresAt: string | null;
}

export interface ShareAccessEvaluationInput {
  bundle: ShareAccessPolicySubject | null;
  tombstoned?: boolean;
  viewerSub?: string | null;
  viewerEmail?: string | null;
  providedPin?: string | null;
  pinVerified?: boolean;
  providedKey?: string | null;
  keyVerified?: boolean;
  nowMs?: number;
}

export interface ShareAccessEvaluationResult {
  allowed: boolean;
  code: ShareAccessDecisionCode;
  httpStatus: number;
  isOwner: boolean;
  needsSso: boolean;
  needsKey: boolean;
  needsPin: boolean;
  messageId: string;
  messageEn: string;
}

const RESERVED_SLUGS = new Set([
  'api',
  'admin',
  'auth',
  'bundles',
  'dashboard',
  'docs',
  'health',
  'hosts',
  'llms',
  'llms-full',
  'login',
  'logout',
  'manifest',
  'offline',
  'robots',
  's',
  'share-target',
  'sitemap',
  'static',
  'upload',
  'uploads',
]);

export function normalizeAllowedEmails(raw: string | string[] | null | undefined): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(/[\s,;]+/g);
  const out = new Set<string>();
  for (const item of items) {
    const email = String(item || '').trim().toLowerCase();
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254) {
      out.add(email);
    }
  }
  return Array.from(out).slice(0, 100);
}

export function validateCustomSlug(raw: string): {
  valid: boolean;
  normalized: string;
  reason?: string;
} {
  const normalized = (raw || '').trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized: '', reason: 'Slug tidak boleh kosong.' };
  }
  if (normalized.length < 3 || normalized.length > 48) {
    return { valid: false, normalized, reason: 'Panjang slug harus 3–48 karakter.' };
  }
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung (-).',
    };
  }
  if (normalized.includes('--')) {
    return { valid: false, normalized, reason: 'Slug tidak boleh mengandung tanda hubung ganda (--).' };
  }
  if (RESERVED_SLUGS.has(normalized)) {
    return { valid: false, normalized, reason: 'Slug ini dicadangkan oleh sistem VZ Shares.' };
  }
  return { valid: true, normalized };
}

export function generateStealthSlug(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  const bytes = new Uint8Array(12);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length; i += 1) {
      out += alphabet[bytes[i] % alphabet.length];
    }
  } else {
    for (let i = 0; i < 12; i += 1) {
      out += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }
  return `st-${out}`;
}

export function resolvePrivacyConfig(input: {
  privacyPreset?: SharePrivacyPreset | null;
  visibility?: ShareVisibility | null;
  accessMode?: ShareAccessMode | null;
  hasPassword: boolean;
  allowedEmails?: string[];
  requireKey?: boolean;
}): {
  visibility: ShareVisibility;
  privacyPreset: SharePrivacyPreset;
  accessMode: ShareAccessMode;
  allowedEmails: string[];
  requireKey: boolean;
} {
  const allowedEmails = normalizeAllowedEmails(input.allowedEmails);
  const requireKey = Boolean(input.requireKey);

  let privacyPreset: SharePrivacyPreset;
  if (
    input.privacyPreset === 'public_unlocked' ||
    input.privacyPreset === 'public_locked' ||
    input.privacyPreset === 'stealth_unlocked' ||
    input.privacyPreset === 'stealth_locked'
  ) {
    privacyPreset = input.privacyPreset;
  } else if (input.visibility === 'stealth' || input.visibility === 'private') {
    privacyPreset = input.hasPassword ? 'stealth_locked' : 'stealth_unlocked';
  } else {
    privacyPreset = input.hasPassword ? 'public_locked' : 'public_unlocked';
  }

  let accessMode: ShareAccessMode;
  if (input.accessMode === 'allowlist' && allowedEmails.length > 0) {
    accessMode = 'allowlist';
  } else if (input.accessMode === 'sso_only') {
    accessMode = 'sso_only';
  } else if (input.hasPassword || privacyPreset === 'public_locked' || privacyPreset === 'stealth_locked') {
    accessMode = 'pin';
  } else {
    accessMode = 'open';
  }

  // Private controls (SSO-only, Allowlist, or Require Key) automatically keep bundle off public directory.
  const isPrivateControlActive =
    accessMode === 'sso_only' || accessMode === 'allowlist' || requireKey;

  let visibility: ShareVisibility;
  if (isPrivateControlActive || input.visibility === 'private') {
    visibility = 'private';
  } else if (privacyPreset === 'stealth_unlocked' || privacyPreset === 'stealth_locked') {
    visibility = 'stealth';
  } else {
    visibility = 'public';
  }

  return {
    visibility,
    privacyPreset,
    accessMode,
    allowedEmails,
    requireKey,
  };
}

export function isPublicDirectoryVisible(bundle: {
  visibility?: ShareVisibility;
  isActive?: boolean;
  isRevoked?: boolean;
  expiresAt?: string | null;
}, nowMs = Date.now()): boolean {
  if ((bundle.visibility ?? 'public') !== 'public') return false;
  if (bundle.isActive === false) return false;
  if (bundle.isRevoked === true) return false;
  if (bundle.expiresAt) {
    const exp = Date.parse(bundle.expiresAt);
    if (Number.isFinite(exp) && exp <= nowMs) return false;
  }
  return true;
}

export function evaluateShareAccess(input: ShareAccessEvaluationInput): ShareAccessEvaluationResult {
  const { bundle } = input;
  const nowMs = input.nowMs ?? Date.now();

  if (input.tombstoned || (bundle && bundle.isRevoked)) {
    return {
      allowed: false,
      code: 'revoked_tombstone',
      httpStatus: 410,
      isOwner: false,
      needsSso: false,
      needsKey: false,
      needsPin: false,
      messageId: 'Tautan ini telah dicabut permanen atau dirotasi ke slug baru oleh pemiliknya.',
      messageEn: 'This link has been permanently revoked or rotated to a new slug by its owner.',
    };
  }

  if (!bundle) {
    return {
      allowed: false,
      code: 'revoked_tombstone',
      httpStatus: 404,
      isOwner: false,
      needsSso: false,
      needsKey: false,
      needsPin: false,
      messageId: 'Bundel tidak ditemukan.',
      messageEn: 'Bundle not found.',
    };
  }

  const isOwner = Boolean(
    input.viewerSub &&
      bundle.ownerSub &&
      bundle.ownerSub !== 'vz-public' &&
      input.viewerSub === bundle.ownerSub
  );

  // Expiration applies to visitors (owner sees banner & can extend in dashboard)
  if (bundle.expiresAt) {
    const expMs = Date.parse(bundle.expiresAt);
    if (Number.isFinite(expMs) && expMs <= nowMs && !isOwner) {
      return {
        allowed: false,
        code: 'expired',
        httpStatus: 410,
        isOwner,
        needsSso: false,
        needsKey: false,
        needsPin: false,
        messageId: 'Masa aktif tautan bundel ini telah berakhir.',
        messageEn: 'This share bundle has expired.',
      };
    }
  }

  // Owner always bypasses pause, SSO, allowlist, invite key, and PIN gates for inspection/testing.
  if (isOwner) {
    return {
      allowed: true,
      code: 'owner_bypass',
      httpStatus: 200,
      isOwner: true,
      needsSso: false,
      needsKey: false,
      needsPin: false,
      messageId: 'Mode Pemilik Aktif — seluruh gerbang akses dilewati otomatis untuk akun Anda.',
      messageEn: 'Owner Mode Active — all access gates are bypassed for your account.',
    };
  }

  // Temporary pause
  if (!bundle.isActive) {
    return {
      allowed: false,
      code: 'paused',
      httpStatus: 403,
      isOwner: false,
      needsSso: false,
      needsKey: false,
      needsPin: false,
      messageId: 'Tautan ini sedang dinonaktifkan sementara (dijeda) oleh pemiliknya.',
      messageEn: 'This link is temporarily paused by its owner.',
    };
  }

  // Private SSO / Email Allowlist gate
  if (bundle.accessMode === 'sso_only' || bundle.accessMode === 'allowlist') {
    if (!input.viewerSub) {
      return {
        allowed: false,
        code: 'sso_required',
        httpStatus: 401,
        isOwner: false,
        needsSso: true,
        needsKey: bundle.requireKey,
        needsPin: bundle.hasPassword,
        messageId: 'Tautan ini bersifat privat. Masuk dengan Akun VZ untuk melanjutkan.',
        messageEn: 'This link is private. Sign in with your VZ Account to continue.',
      };
    }
    if (bundle.accessMode === 'allowlist') {
      const normalizedViewerEmail = (input.viewerEmail || '').trim().toLowerCase();
      const allowedSet = new Set(normalizeAllowedEmails(bundle.allowedEmails));
      if (!normalizedViewerEmail || !allowedSet.has(normalizedViewerEmail)) {
        return {
          allowed: false,
          code: 'email_not_allowed',
          httpStatus: 403,
          isOwner: false,
          needsSso: false,
          needsKey: false,
          needsPin: false,
          messageId: 'Email Akun VZ Anda tidak terdaftar dalam daftar izin (allowlist) tautan ini.',
          messageEn: 'Your VZ Account email is not on the allowlist for this link.',
        };
      }
    }
  }

  // Personal Invite Key (?key=pk_...) gate
  if (bundle.requireKey) {
    const rawKey = (input.providedKey || '').trim();
    if (!rawKey) {
      return {
        allowed: false,
        code: 'key_required',
        httpStatus: 403,
        isOwner: false,
        needsSso: false,
        needsKey: true,
        needsPin: bundle.hasPassword,
        messageId: 'Tautan ini memerlukan Kunci Undangan Pribadi (?key=...) untuk dibuka.',
        messageEn: 'This link requires a Personal Invite Key (?key=...) to unlock.',
      };
    }
    if (!input.keyVerified) {
      return {
        allowed: false,
        code: 'key_invalid',
        httpStatus: 403,
        isOwner: false,
        needsSso: false,
        needsKey: true,
        needsPin: bundle.hasPassword,
        messageId: 'Kunci undangan tidak valid, sudah dicabut, atau kuota pemakaiannya habis.',
        messageEn: 'Invite key is invalid, revoked, or has reached its maximum uses.',
      };
    }
  }

  // PIN / Password gate (applies to public_locked, stealth_locked, or combined private + PIN)
  if (bundle.hasPassword) {
    const rawPin = (input.providedPin || '').trim();
    if (!rawPin) {
      return {
        allowed: false,
        code: 'pin_required',
        httpStatus: 401,
        isOwner: false,
        needsSso: false,
        needsKey: false,
        needsPin: true,
        messageId: 'Masukkan PIN / sandi bundel untuk membuka tautan unduhan.',
        messageEn: 'Enter the bundle PIN / passphrase to unlock download mirrors.',
      };
    }
    if (!input.pinVerified) {
      return {
        allowed: false,
        code: 'pin_invalid',
        httpStatus: 403,
        isOwner: false,
        needsSso: false,
        needsKey: false,
        needsPin: true,
        messageId: 'PIN atau sandi tidak sesuai.',
        messageEn: 'Incorrect PIN or passphrase.',
      };
    }
  }

  return {
    allowed: true,
    code: 'allowed',
    httpStatus: 200,
    isOwner: false,
    needsSso: false,
    needsKey: false,
    needsPin: false,
    messageId: 'Akses disetujui.',
    messageEn: 'Access granted.',
  };
}

// ── R2 Single-File Content-Addressed Key & SHA-256 Diff Verification Helpers ──

const SHA256_HEX_RE = /^[a-f0-9]{64}$/;

export function isValidSha256Hex(value: string | null | undefined): value is string {
  return typeof value === 'string' && SHA256_HEX_RE.test(value.trim().toLowerCase());
}

export function normalizeSha256Hex(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const clean = value.trim().toLowerCase();
  return SHA256_HEX_RE.test(clean) ? clean : null;
}

export function buildR2SingleFileKey(sha256Hex: string): string {
  const clean = normalizeSha256Hex(sha256Hex);
  if (!clean) {
    throw new Error('Invalid SHA-256 hex digest for R2 single-file key.');
  }
  return `transit/sha256/${clean}`;
}

export function verifySha256Diff(
  expectedSha256: string | null | undefined,
  actualSha256: string | null | undefined
): { matched: boolean; expected: string | null; actual: string | null } {
  const expected = normalizeSha256Hex(expectedSha256);
  const actual = normalizeSha256Hex(actualSha256);
  if (!expected || !actual) {
    return { matched: false, expected, actual };
  }
  let diff = 0;
  for (let i = 0; i < 64; i += 1) {
    diff |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
  }
  return { matched: diff === 0, expected, actual };
}
