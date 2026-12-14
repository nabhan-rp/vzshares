import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import {
  generateStealthSlug,
  isPublicDirectoryVisible,
  normalizeAllowedEmails,
  resolvePrivacyConfig,
  validateCustomSlug,
  type ShareAccessMode,
  type SharePrivacyPreset,
  type ShareVisibility,
} from './access-policy';
import { cacheDelete, getCloudflareBindings } from './cf-env';
import {
  generateBundleSlug,
  toPublicBundle,
  type MirrorEntry,
  type PublicShareAccessKey,
  type PublicShareBundle,
  type ShareBundle,
  type ShareSlugTombstone,
} from './shares-core';

export interface CronRunSnapshot {
  lastRunAt: string | null;
  checkedBundles: number;
  checkedMirrors: number;
  aliveCount: number;
  deadCount: number;
  intervalMinutes: number;
}

interface StoredShareAccessKey {
  id: string;
  bundleSlug: string;
  ownerSub: string;
  label: string;
  keyPrefix: string;
  keyHash: string;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export function hashPassphrase(passphrase: string): { salt: string; hash: string } {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(passphrase, salt, 32).toString('hex');
  return { salt, hash };
}

export function verifyPassphrase(passphrase: string, salt?: string, expectedHash?: string): boolean {
  if (!salt || !expectedHash) return true;
  const candidate = scryptSync(passphrase, salt, 32);
  const expected = Buffer.from(expectedHash, 'hex');
  if (candidate.length !== expected.length) return false;
  return timingSafeEqual(candidate, expected);
}

function hashAccessKeySecret(plaintextKey: string): string {
  return createHash('sha256').update(plaintextKey, 'utf8').digest('hex');
}

interface GlobalStoreState {
  bundles: Map<string, ShareBundle>;
  tombstones: Map<string, ShareSlugTombstone>;
  accessKeys: Map<string, StoredShareAccessKey>;
  cron: CronRunSnapshot;
}

const globalForStore = globalThis as unknown as { __vzSharesStore?: GlobalStoreState };

function createSeedBundles(): Map<string, ShareBundle> {
  const now = Date.now();
  const min = (m: number) => new Date(now - m * 60_000).toISOString();
  const dayPlus = (d: number) => new Date(now + d * 86_400_000).toISOString();

  const lockedPass = hashPassphrase('vzshares');

  const seeds: ShareBundle[] = [
    {
      slug: 'vz-design-kit-2026',
      title: 'VZ Ecosystem Icon & Font Kit v2.4',
      fileName: 'vz-design-kit-v2.4.zip',
      fileSizeBytes: 24_851_200,
      mimeType: 'application/zip',
      sha256: '8f4b2e91c7d30a5e6b12f9d4c3e8a71b02c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8',
      createdAt: min(195),
      expiresAt: dayPlus(30),
      lastCheckedAt: min(12),
      ownerSub: 'vz-public',
      ownerLabel: 'VZ Community',
      hasPassword: false,
      visibility: 'public',
      privacyPreset: 'public_unlocked',
      accessMode: 'open',
      allowedEmails: [],
      requireKey: false,
      isActive: true,
      isRevoked: false,
      revokedAt: null,
      rotatedFromSlug: null,
      updatedAt: min(195),
      downloads: 418,
      notes: 'Paket aset tipografi terbuka dan panduan warna ekosistem VZ. Mirror mati dilewati otomatis.',
      mirrors: [
        {
          id: 'seed-m0',
          hostId: 'vzfiles',
          hostName: 'VZ Files',
          domain: 'files.vz.gay',
          url: 'https://files.vz.gay/',
          status: 'alive',
          httpStatus: 200,
          latencyMs: 68,
          lastCheckedAt: min(12),
          retention: 'Ekosistem VZ · Aktif',
        },
        {
          id: 'seed-m1',
          hostId: 'catbox',
          hostName: 'Catbox',
          domain: 'catbox.moe',
          url: 'https://catbox.moe/',
          status: 'alive',
          httpStatus: 200,
          latencyMs: 138,
          lastCheckedAt: min(12),
          retention: 'Permanen',
        },
        {
          id: 'seed-m2',
          hostId: 'gofile',
          hostName: 'Gofile',
          domain: 'gofile.io',
          url: 'https://gofile.io/',
          status: 'alive',
          httpStatus: 200,
          latencyMs: 214,
          lastCheckedAt: min(12),
          retention: 'Aktif selama diunduh',
        },
        {
          id: 'seed-m3',
          hostId: 'pixeldrain',
          hostName: 'Pixeldrain',
          domain: 'pixeldrain.com',
          url: 'https://pixeldrain.com/',
          status: 'alive',
          httpStatus: 200,
          latencyMs: 265,
          lastCheckedAt: min(12),
          retention: '120 hari tidak aktif',
        },
        {
          id: 'seed-m4',
          hostId: 'tmpfiles',
          hostName: 'TmpFiles',
          domain: 'tmpfiles.org',
          url: 'https://tmpfiles.org/dl/404-expired-vz-kit.zip',
          status: 'dead',
          httpStatus: 404,
          latencyMs: 184,
          lastCheckedAt: min(12),
          retention: '60 menit',
          errorMessage: 'HTTP 404 Not Found — tautan kedaluwarsa, dilewati otomatis',
        },
      ],
    },
    {
      slug: 'nurdb-cli-linux-x64',
      title: 'NurDB Portable Binary Release v0.9',
      fileName: 'nurdb-v0.9.2-linux-x64.tar.gz',
      fileSizeBytes: 68_420_000,
      mimeType: 'application/gzip',
      sha256: '3c91a2e4b7f8c1d0e5a6b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3',
      createdAt: min(540),
      expiresAt: null,
      lastCheckedAt: min(26),
      ownerSub: 'vz-public',
      ownerLabel: 'VZ Releases',
      hasPassword: false,
      visibility: 'public',
      privacyPreset: 'public_unlocked',
      accessMode: 'open',
      allowedEmails: [],
      requireKey: false,
      isActive: true,
      isRevoked: false,
      revokedAt: null,
      rotatedFromSlug: null,
      updatedAt: min(540),
      downloads: 1294,
      notes: 'Distribusi paralel lintas 5 mirror publik dengan pemeriksaan kesehatan setiap 30 menit.',
      mirrors: [
        {
          id: 'seed-n1',
          hostId: 'vikingfile',
          hostName: 'VikingFile',
          domain: 'vikingfile.com',
          url: 'https://vikingfile.com/',
          status: 'alive',
          httpStatus: 200,
          latencyMs: 162,
          lastCheckedAt: min(26),
          retention: '30+ hari',
        },
        {
          id: 'seed-n2',
          hostId: 'buzzheavier',
          hostName: 'Buzzheavier',
          domain: 'buzzheavier.com',
          url: 'https://buzzheavier.com/',
          status: 'alive',
          httpStatus: 200,
          latencyMs: 198,
          lastCheckedAt: min(26),
          retention: '30 hari tidak aktif',
        },
        {
          id: 'seed-n3',
          hostId: 'filebin',
          hostName: 'Filebin',
          domain: 'filebin.net',
          url: 'https://filebin.net/',
          status: 'degraded',
          httpStatus: 429,
          latencyMs: 410,
          lastCheckedAt: min(26),
          retention: '6 hari',
          errorMessage: 'HTTP 429 — batas permintaan sementara',
        },
        {
          id: 'seed-n4',
          hostId: 'uguu',
          hostName: 'Uguu.se',
          domain: 'uguu.se',
          url: 'https://uguu.se/expired-release-link.tar.gz',
          status: 'dead',
          httpStatus: 410,
          latencyMs: 145,
          lastCheckedAt: min(26),
          retention: '3 jam',
          errorMessage: 'HTTP 410 Gone — berkas sudah dihapus oleh host',
        },
      ],
    },
    {
      slug: 'media-press-pack',
      title: 'VZ Brand Press Pack (Protected)',
      fileName: 'vz-press-assets-2026.7z',
      fileSizeBytes: 112_900_000,
      mimeType: 'application/x-7z-compressed',
      createdAt: min(85),
      expiresAt: dayPlus(14),
      lastCheckedAt: min(12),
      ownerSub: 'vz-public',
      ownerLabel: 'VZ Editorial',
      hasPassword: true,
      passwordSalt: lockedPass.salt,
      passwordHash: lockedPass.hash,
      visibility: 'public',
      privacyPreset: 'public_locked',
      accessMode: 'pin',
      allowedEmails: [],
      requireKey: false,
      isActive: true,
      isRevoked: false,
      revokedAt: null,
      rotatedFromSlug: null,
      updatedAt: min(85),
      downloads: 87,
      notes: 'Bundel terproteksi sandi (gunakan sandi demo: vzshares).',
      mirrors: [
        {
          id: 'seed-p1',
          hostId: 'catbox',
          hostName: 'Catbox',
          domain: 'catbox.moe',
          url: 'https://catbox.moe/',
          status: 'alive',
          httpStatus: 200,
          latencyMs: 152,
          lastCheckedAt: min(12),
          retention: 'Permanen',
        },
        {
          id: 'seed-p2',
          hostId: 'quax',
          hostName: 'Qu.ax',
          domain: 'qu.ax',
          url: 'https://qu.ax/',
          status: 'alive',
          httpStatus: 200,
          latencyMs: 229,
          lastCheckedAt: min(12),
          retention: '30 hari',
        },
      ],
    },
  ];

  return new Map(seeds.map((b) => [b.slug, b]));
}

function getStore(): GlobalStoreState {
  if (!globalForStore.__vzSharesStore) {
    const bundles = createSeedBundles();
    globalForStore.__vzSharesStore = {
      bundles,
      tombstones: new Map(),
      accessKeys: new Map(),
      cron: {
        lastRunAt: new Date(Date.now() - 12 * 60_000).toISOString(),
        checkedBundles: bundles.size,
        checkedMirrors: 10,
        aliveCount: 7,
        deadCount: 2,
        intervalMinutes: 30,
      },
    };
  }
  return globalForStore.__vzSharesStore;
}

export function listBundles(ownerSub?: string | null): PublicShareBundle[] {
  const { bundles } = getStore();
  const items = Array.from(bundles.values()).filter((b) => {
    if (ownerSub) {
      return !b.isRevoked && (b.ownerSub === ownerSub || (b.ownerSub === 'vz-public' && isPublicDirectoryVisible(b)));
    }
    return isPublicDirectoryVisible(b);
  });

  return items
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(toPublicBundle);
}

export function getRawBundle(slug: string): ShareBundle | null {
  const bundle = getStore().bundles.get(slug) ?? null;
  if (!bundle || bundle.isRevoked) return null;
  return bundle;
}

export function getPublicBundle(slug: string): PublicShareBundle | null {
  const raw = getRawBundle(slug);
  return raw ? toPublicBundle(raw) : null;
}

export interface CreateBundleInput {
  slug?: string;
  title: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  sha256?: string;
  expiresInDays?: number | null;
  ownerSub?: string | null;
  ownerLabel?: string;
  password?: string;
  privacyPreset?: SharePrivacyPreset;
  visibility?: ShareVisibility;
  accessMode?: ShareAccessMode;
  allowedEmails?: string[];
  requireKey?: boolean;
  notes?: string;
  mirrors: MirrorEntry[];
}

function resolveSlugForCreate(
  store: GlobalStoreState,
  requestedSlug: string | undefined,
  seedTitle: string,
  visibility: ShareVisibility,
  ownerSub?: string | null
): string {
  const cleanRequested = (requestedSlug || '').trim().toLowerCase();
  if (cleanRequested) {
    const check = validateCustomSlug(cleanRequested);
    if (!check.valid) {
      throw new Error(check.reason || 'Slug kustom tidak valid.');
    }
    const existing = store.bundles.get(check.normalized);
    if (existing && !existing.isRevoked) {
      throw new Error(`Slug "/s/${check.normalized}" sudah digunakan oleh bundel lain.`);
    }
    const tomb = store.tombstones.get(check.normalized);
    if (tomb && !tomb.reclaimedAt) {
      throw new Error(
        `Slug "/s/${check.normalized}" berada dalam daftar Tombstone anti-reuse.`
      );
    }
    if (tomb && tomb.reclaimedAt && tomb.ownerSub !== ownerSub) {
      throw new Error(`Slug "/s/${check.normalized}" tidak tersedia.`);
    }
    return check.normalized;
  }

  for (let i = 0; i < 8; i += 1) {
    const candidate =
      visibility === 'stealth' || visibility === 'private'
        ? generateStealthSlug()
        : generateBundleSlug(seedTitle);
    if (!store.bundles.has(candidate) && !store.tombstones.has(candidate)) {
      return candidate;
    }
  }
  return visibility === 'stealth' || visibility === 'private'
    ? `${generateStealthSlug()}-${Math.floor(Math.random() * 90 + 10)}`
    : `${generateBundleSlug(seedTitle)}-${Math.floor(Math.random() * 90 + 10)}`;
}

export function createBundle(input: CreateBundleInput): PublicShareBundle {
  const store = getStore();
  const isExplicitUnlockedPreset =
    input.privacyPreset === 'public_unlocked' || input.privacyPreset === 'stealth_unlocked';
  const trimmedPass = isExplicitUnlockedPreset ? '' : (input.password || '').trim();
  const passData = trimmedPass ? hashPassphrase(trimmedPass) : null;
  const resolvedPrivacy = resolvePrivacyConfig({
    privacyPreset: input.privacyPreset,
    visibility: input.visibility,
    accessMode: input.accessMode,
    hasPassword: Boolean(passData),
    allowedEmails: input.allowedEmails,
    requireKey: input.requireKey,
  });

  const slug = resolveSlugForCreate(
    store,
    input.slug,
    input.title || input.fileName,
    resolvedPrivacy.visibility,
    input.ownerSub
  );

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt =
    input.expiresInDays && input.expiresInDays > 0
      ? new Date(now.getTime() + input.expiresInDays * 86_400_000).toISOString()
      : null;

  const bundle: ShareBundle = {
    slug,
    title: input.title.trim() || input.fileName,
    fileName: input.fileName.trim() || 'berkas.bin',
    fileSizeBytes: Math.max(0, Number(input.fileSizeBytes) || 0),
    mimeType: input.mimeType || 'application/octet-stream',
    sha256: input.sha256,
    createdAt: nowIso,
    expiresAt,
    lastCheckedAt: nowIso,
    ownerSub: input.ownerSub ?? null,
    ownerLabel: input.ownerLabel || 'Publik',
    hasPassword: Boolean(passData),
    passwordSalt: passData?.salt,
    passwordHash: passData?.hash,
    visibility: resolvedPrivacy.visibility,
    privacyPreset: resolvedPrivacy.privacyPreset,
    accessMode: resolvedPrivacy.accessMode,
    allowedEmails: resolvedPrivacy.allowedEmails,
    requireKey: resolvedPrivacy.requireKey,
    isActive: true,
    isRevoked: false,
    revokedAt: null,
    rotatedFromSlug: null,
    updatedAt: nowIso,
    downloads: 0,
    notes: input.notes?.trim() || undefined,
    mirrors: input.mirrors,
  };

  store.bundles.set(slug, bundle);
  void cacheDelete(`share:${slug}`);
  return toPublicBundle(bundle);
}

export function updateBundleMirrors(slug: string, mirrors: MirrorEntry[]): PublicShareBundle | null {
  const store = getStore();
  const existing = store.bundles.get(slug);
  if (!existing || existing.isRevoked) return null;
  existing.mirrors = mirrors;
  existing.lastCheckedAt = new Date().toISOString();
  store.bundles.set(slug, existing);
  void cacheDelete(`share:${slug}`);
  return toPublicBundle(existing);
}

export function incrementBundleDownloads(slug: string): number {
  const store = getStore();
  const existing = store.bundles.get(slug);
  if (!existing || existing.isRevoked) return 0;
  existing.downloads += 1;
  return existing.downloads;
}

export function deleteBundle(slug: string): boolean {
  const ok = getStore().bundles.delete(slug);
  void cacheDelete(`share:${slug}`);
  return ok;
}

export function getCronSnapshot(): CronRunSnapshot {
  return { ...getStore().cron };
}

export function recordCronSnapshot(snapshot: Omit<CronRunSnapshot, 'intervalMinutes'>): CronRunSnapshot {
  const store = getStore();
  store.cron = {
    ...snapshot,
    intervalMinutes: 30,
  };
  return { ...store.cron };
}

export function getAllRawBundles(): ShareBundle[] {
  return Array.from(getStore().bundles.values()).filter((b) => !b.isRevoked);
}

// ── Durable Async Cloudflare D1 + KV Persistence Helpers ────────────────────

interface D1BundleRow {
  slug: string;
  title: string;
  file_name: string;
  file_size_bytes: number;
  mime_type: string;
  sha256: string | null;
  owner_sub: string | null;
  owner_label: string;
  has_password: number;
  password_salt: string | null;
  password_hash: string | null;
  visibility?: string | null;
  privacy_preset?: string | null;
  access_mode?: string | null;
  allowed_emails_json?: string | null;
  require_key?: number | null;
  is_active?: number | null;
  is_revoked?: number | null;
  revoked_at?: string | null;
  rotated_from_slug?: string | null;
  updated_at?: string | null;
  downloads: number;
  notes: string | null;
  created_at: string;
  expires_at: string | null;
  last_checked_at: string | null;
}

interface D1MirrorRow {
  id: string;
  bundle_slug: string;
  host_id: string;
  host_name: string;
  domain: string;
  url: string;
  direct_url: string | null;
  status: string;
  http_status: number | null;
  latency_ms: number | null;
  retention: string;
  error_message: string | null;
  last_checked_at: string | null;
}

interface D1TombstoneRow {
  slug: string;
  owner_sub: string;
  bundle_title: string;
  replaced_by_slug: string | null;
  reason: string;
  revoked_at: string;
  reclaimed_at: string | null;
}

interface D1AccessKeyRow {
  id: string;
  bundle_slug: string;
  owner_sub: string;
  label: string;
  key_prefix: string;
  key_hash: string;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

let d1SharesSchemaReady = false;

async function ensureSharesD1Schema(): Promise<void> {
  if (d1SharesSchemaReady) return;
  const { DB } = getCloudflareBindings();
  if (!DB) return;
  try {
    await DB.batch([
      DB.prepare(
        `CREATE TABLE IF NOT EXISTS share_bundles (
          slug TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          file_name TEXT NOT NULL,
          file_size_bytes INTEGER NOT NULL DEFAULT 0,
          mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
          sha256 TEXT DEFAULT NULL,
          owner_sub TEXT DEFAULT NULL,
          owner_label TEXT NOT NULL DEFAULT 'Publik',
          has_password INTEGER NOT NULL DEFAULT 0,
          password_salt TEXT DEFAULT NULL,
          password_hash TEXT DEFAULT NULL,
          visibility TEXT NOT NULL DEFAULT 'public',
          privacy_preset TEXT NOT NULL DEFAULT 'public_unlocked',
          access_mode TEXT NOT NULL DEFAULT 'open',
          allowed_emails_json TEXT NOT NULL DEFAULT '[]',
          require_key INTEGER NOT NULL DEFAULT 0,
          is_active INTEGER NOT NULL DEFAULT 1,
          is_revoked INTEGER NOT NULL DEFAULT 0,
          revoked_at TEXT DEFAULT NULL,
          rotated_from_slug TEXT DEFAULT NULL,
          updated_at TEXT DEFAULT NULL,
          downloads INTEGER NOT NULL DEFAULT 0,
          notes TEXT DEFAULT NULL,
          created_at TEXT NOT NULL,
          expires_at TEXT DEFAULT NULL,
          last_checked_at TEXT DEFAULT NULL,
          deleted_at TEXT DEFAULT NULL
        )`
      ),
      DB.prepare(
        `CREATE TABLE IF NOT EXISTS share_mirrors (
          id TEXT PRIMARY KEY,
          bundle_slug TEXT NOT NULL,
          host_id TEXT NOT NULL,
          host_name TEXT NOT NULL,
          domain TEXT NOT NULL,
          url TEXT NOT NULL,
          direct_url TEXT DEFAULT NULL,
          status TEXT NOT NULL DEFAULT 'unchecked',
          http_status INTEGER DEFAULT NULL,
          latency_ms INTEGER DEFAULT NULL,
          retention TEXT NOT NULL DEFAULT 'Sesuai host',
          error_message TEXT DEFAULT NULL,
          last_checked_at TEXT DEFAULT NULL
        )`
      ),
      DB.prepare(
        `CREATE TABLE IF NOT EXISTS cron_link_runs (
          id TEXT PRIMARY KEY,
          started_at TEXT NOT NULL,
          finished_at TEXT NOT NULL,
          checked_bundles INTEGER NOT NULL DEFAULT 0,
          checked_mirrors INTEGER NOT NULL DEFAULT 0,
          alive_count INTEGER NOT NULL DEFAULT 0,
          dead_count INTEGER NOT NULL DEFAULT 0
        )`
      ),
      DB.prepare(
        `CREATE TABLE IF NOT EXISTS share_slug_tombstones (
          slug TEXT PRIMARY KEY,
          owner_sub TEXT NOT NULL,
          bundle_title TEXT NOT NULL DEFAULT '',
          replaced_by_slug TEXT DEFAULT NULL,
          reason TEXT NOT NULL DEFAULT 'revoked',
          revoked_at TEXT NOT NULL,
          reclaimed_at TEXT DEFAULT NULL
        )`
      ),
      DB.prepare(
        `CREATE TABLE IF NOT EXISTS share_access_keys (
          id TEXT PRIMARY KEY,
          bundle_slug TEXT NOT NULL,
          owner_sub TEXT NOT NULL,
          label TEXT NOT NULL,
          key_prefix TEXT NOT NULL,
          key_hash TEXT NOT NULL UNIQUE,
          max_uses INTEGER DEFAULT NULL,
          used_count INTEGER NOT NULL DEFAULT 0,
          expires_at TEXT DEFAULT NULL,
          created_at TEXT NOT NULL,
          last_used_at TEXT DEFAULT NULL,
          revoked_at TEXT DEFAULT NULL
        )`
      ),
    ]);

    const alterCols = [
      `ALTER TABLE share_bundles ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'`,
      `ALTER TABLE share_bundles ADD COLUMN privacy_preset TEXT NOT NULL DEFAULT 'public_unlocked'`,
      `ALTER TABLE share_bundles ADD COLUMN access_mode TEXT NOT NULL DEFAULT 'open'`,
      `ALTER TABLE share_bundles ADD COLUMN allowed_emails_json TEXT NOT NULL DEFAULT '[]'`,
      `ALTER TABLE share_bundles ADD COLUMN require_key INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE share_bundles ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE share_bundles ADD COLUMN is_revoked INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE share_bundles ADD COLUMN revoked_at TEXT DEFAULT NULL`,
      `ALTER TABLE share_bundles ADD COLUMN rotated_from_slug TEXT DEFAULT NULL`,
      `ALTER TABLE share_bundles ADD COLUMN updated_at TEXT DEFAULT NULL`,
    ];
    for (const sql of alterCols) {
      await DB.prepare(sql).run().catch(() => {});
    }

    d1SharesSchemaReady = true;
  } catch {
    // Allow retry on subsequent invocation if transient D1 error
  }
}

function safeParseEmailJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? normalizeAllowedEmails(parsed.map(String)) : [];
  } catch {
    return [];
  }
}

function mapD1RowsToBundle(row: D1BundleRow, mirrorRows: D1MirrorRow[]): ShareBundle {
  const mirrors: MirrorEntry[] = mirrorRows.map((m) => ({
    id: m.id,
    hostId: m.host_id,
    hostName: m.host_name,
    domain: m.domain,
    url: m.url,
    directUrl: m.direct_url ?? undefined,
    status:
      m.status === 'alive' || m.status === 'degraded' || m.status === 'dead'
        ? m.status
        : 'unchecked',
    httpStatus: m.http_status,
    latencyMs: m.latency_ms,
    retention: m.retention || 'Sesuai host',
    errorMessage: m.error_message ?? undefined,
    lastCheckedAt: m.last_checked_at,
  }));

  const hasPassword = Boolean(row.has_password);
  const resolved = resolvePrivacyConfig({
    privacyPreset: row.privacy_preset as SharePrivacyPreset | undefined,
    visibility: row.visibility as ShareVisibility | undefined,
    accessMode: row.access_mode as ShareAccessMode | undefined,
    hasPassword,
    allowedEmails: safeParseEmailJson(row.allowed_emails_json),
    requireKey: Boolean(row.require_key),
  });

  return {
    slug: row.slug,
    title: row.title,
    fileName: row.file_name,
    fileSizeBytes: Number(row.file_size_bytes) || 0,
    mimeType: row.mime_type || 'application/octet-stream',
    sha256: row.sha256 ?? undefined,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    lastCheckedAt: row.last_checked_at,
    ownerSub: row.owner_sub,
    ownerLabel: row.owner_label || 'Publik',
    hasPassword,
    passwordSalt: row.password_salt ?? undefined,
    passwordHash: row.password_hash ?? undefined,
    visibility: resolved.visibility,
    privacyPreset: resolved.privacyPreset,
    accessMode: resolved.accessMode,
    allowedEmails: resolved.allowedEmails,
    requireKey: resolved.requireKey,
    isActive: row.is_active === undefined || row.is_active === null ? true : Boolean(row.is_active),
    isRevoked: Boolean(row.is_revoked),
    revokedAt: row.revoked_at ?? null,
    rotatedFromSlug: row.rotated_from_slug ?? null,
    updatedAt: row.updated_at ?? row.created_at,
    downloads: Number(row.downloads) || 0,
    notes: row.notes ?? undefined,
    mirrors,
  };
}

async function hydrateD1Mirrors(bundleRows: D1BundleRow[]): Promise<ShareBundle[]> {
  if (bundleRows.length === 0) return [];
  const { DB } = getCloudflareBindings();
  if (!DB) return [];
  const slugs = bundleRows.map((b) => b.slug);
  const placeholders = slugs.map(() => '?').join(',');
  const { results: mirrorRows } = await DB.prepare(
    `SELECT * FROM share_mirrors WHERE bundle_slug IN (${placeholders})`
  )
    .bind(...slugs)
    .all<D1MirrorRow>();

  const mirrorsBySlug = new Map<string, D1MirrorRow[]>();
  for (const m of mirrorRows || []) {
    const list = mirrorsBySlug.get(m.bundle_slug) || [];
    list.push(m);
    mirrorsBySlug.set(m.bundle_slug, list);
  }

  const store = getStore();
  return bundleRows.map((row) => {
    const bundle = mapD1RowsToBundle(row, mirrorsBySlug.get(row.slug) || []);
    store.bundles.set(bundle.slug, bundle);
    return bundle;
  });
}

export async function listBundlesAsync(ownerSub?: string | null): Promise<PublicShareBundle[]> {
  const { DB } = getCloudflareBindings();
  if (!DB) return listBundles(ownerSub);

  try {
    await ensureSharesD1Schema();
    const stmt = ownerSub
      ? DB.prepare(
          `SELECT * FROM share_bundles
           WHERE deleted_at IS NULL AND COALESCE(is_revoked, 0) = 0
             AND (owner_sub = ? OR (owner_sub = 'vz-public' AND COALESCE(visibility, 'public') = 'public'))
           ORDER BY created_at DESC LIMIT 80`
        ).bind(ownerSub)
      : DB.prepare(
          `SELECT * FROM share_bundles
           WHERE deleted_at IS NULL
             AND COALESCE(is_revoked, 0) = 0
             AND COALESCE(is_active, 1) = 1
             AND COALESCE(visibility, 'public') = 'public'
           ORDER BY created_at DESC LIMIT 80`
        );
    const { results: bundleRows } = await stmt.all<D1BundleRow>();
    if (!bundleRows || bundleRows.length === 0) {
      return listBundles(ownerSub);
    }

    const hydrated = await hydrateD1Mirrors(bundleRows);
    return hydrated
      .filter((b) => (ownerSub ? !b.isRevoked : isPublicDirectoryVisible(b)))
      .map(toPublicBundle);
  } catch {
    return listBundles(ownerSub);
  }
}

export async function listOwnerBundlesAsync(ownerSub: string): Promise<PublicShareBundle[]> {
  if (!ownerSub) return [];
  const memBundles = Array.from(getStore().bundles.values()).filter(
    (b) => b.ownerSub === ownerSub && !b.isRevoked
  );

  const { DB } = getCloudflareBindings();
  if (!DB) {
    return memBundles
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(toPublicBundle);
  }

  try {
    await ensureSharesD1Schema();
    const { results: bundleRows } = await DB.prepare(
      `SELECT * FROM share_bundles
       WHERE deleted_at IS NULL AND COALESCE(is_revoked, 0) = 0 AND owner_sub = ?
       ORDER BY created_at DESC LIMIT 200`
    )
      .bind(ownerSub)
      .all<D1BundleRow>();

    if (!bundleRows || bundleRows.length === 0) {
      return memBundles
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map(toPublicBundle);
    }

    const hydrated = await hydrateD1Mirrors(bundleRows);
    return hydrated.map(toPublicBundle);
  } catch {
    return memBundles
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(toPublicBundle);
  }
}

export async function getRawBundleAsync(slug: string): Promise<ShareBundle | null> {
  const { DB } = getCloudflareBindings();
  if (!DB) return getRawBundle(slug);

  try {
    await ensureSharesD1Schema();
    const row = await DB.prepare(
      `SELECT * FROM share_bundles WHERE slug = ? AND deleted_at IS NULL LIMIT 1`
    )
      .bind(slug)
      .first<D1BundleRow>();
    if (!row) {
      return getRawBundle(slug);
    }

    const { results: mirrorRows } = await DB.prepare(
      `SELECT * FROM share_mirrors WHERE bundle_slug = ?`
    )
      .bind(slug)
      .all<D1MirrorRow>();
    const bundle = mapD1RowsToBundle(row, mirrorRows || []);
    if (bundle.isRevoked) return null;
    getStore().bundles.set(slug, bundle);
    return bundle;
  } catch {
    return getRawBundle(slug);
  }
}

export async function getAllRawBundlesAsync(): Promise<ShareBundle[]> {
  const { DB } = getCloudflareBindings();
  if (!DB) return getAllRawBundles();

  try {
    await ensureSharesD1Schema();
    const { results: bundleRows } = await DB.prepare(
      `SELECT * FROM share_bundles WHERE deleted_at IS NULL AND COALESCE(is_revoked, 0) = 0 ORDER BY created_at DESC LIMIT 120`
    ).all<D1BundleRow>();
    if (!bundleRows || bundleRows.length === 0) return getAllRawBundles();
    return await hydrateD1Mirrors(bundleRows);
  } catch {
    return getAllRawBundles();
  }
}

export async function getSlugTombstoneAsync(slug: string): Promise<ShareSlugTombstone | null> {
  const clean = (slug || '').trim().toLowerCase();
  if (!clean) return null;

  const mem = getStore().tombstones.get(clean);
  const { DB } = getCloudflareBindings();
  if (!DB) return mem ?? null;

  try {
    await ensureSharesD1Schema();
    const row = await DB.prepare(
      `SELECT * FROM share_slug_tombstones WHERE slug = ? LIMIT 1`
    )
      .bind(clean)
      .first<D1TombstoneRow>();
    if (!row) return mem ?? null;
    const tb: ShareSlugTombstone = {
      slug: row.slug,
      ownerSub: row.owner_sub,
      bundleTitle: row.bundle_title,
      replacedBySlug: row.replaced_by_slug ?? null,
      reason: row.reason,
      revokedAt: row.revoked_at,
      reclaimedAt: row.reclaimed_at ?? null,
    };
    getStore().tombstones.set(clean, tb);
    return tb;
  } catch {
    return mem ?? null;
  }
}

export async function listOwnerTombstonesAsync(ownerSub: string): Promise<ShareSlugTombstone[]> {
  if (!ownerSub) return [];
  const memList = Array.from(getStore().tombstones.values()).filter(
    (t) => t.ownerSub === ownerSub
  );

  const { DB } = getCloudflareBindings();
  if (!DB) {
    return memList.sort((a, b) => b.revokedAt.localeCompare(a.revokedAt));
  }

  try {
    await ensureSharesD1Schema();
    const { results } = await DB.prepare(
      `SELECT * FROM share_slug_tombstones WHERE owner_sub = ? ORDER BY revoked_at DESC LIMIT 200`
    )
      .bind(ownerSub)
      .all<D1TombstoneRow>();
    if (!results || results.length === 0) {
      return memList.sort((a, b) => b.revokedAt.localeCompare(a.revokedAt));
    }
    return results.map((r) => {
      const tb: ShareSlugTombstone = {
        slug: r.slug,
        ownerSub: r.owner_sub,
        bundleTitle: r.bundle_title,
        replacedBySlug: r.replaced_by_slug ?? null,
        reason: r.reason,
        revokedAt: r.revoked_at,
        reclaimedAt: r.reclaimed_at ?? null,
      };
      getStore().tombstones.set(tb.slug, tb);
      return tb;
    });
  } catch {
    return memList.sort((a, b) => b.revokedAt.localeCompare(a.revokedAt));
  }
}

export async function createBundleAsync(input: CreateBundleInput): Promise<PublicShareBundle> {
  const store = getStore();
  const cleanRequested = (input.slug || '').trim().toLowerCase();
  if (cleanRequested) {
    const check = validateCustomSlug(cleanRequested);
    if (!check.valid) {
      throw new Error(check.reason || 'Slug kustom tidak valid.');
    }
    // Check D1 for slug collision or active tombstone too
    const existing = await getRawBundleAsync(check.normalized);
    if (existing && !existing.isRevoked) {
      throw new Error(`Slug "/s/${check.normalized}" sudah digunakan.`);
    }
    const tomb = await getSlugTombstoneAsync(check.normalized);
    if (tomb && !tomb.reclaimedAt) {
      throw new Error(`Slug "/s/${check.normalized}" sudah dicabut (Tombstone) dan dikunci.`);
    }
    if (tomb && tomb.reclaimedAt && tomb.ownerSub !== input.ownerSub) {
      throw new Error(`Slug "/s/${check.normalized}" tidak tersedia.`);
    }
  }

  const isExplicitUnlockedPreset =
    input.privacyPreset === 'public_unlocked' || input.privacyPreset === 'stealth_unlocked';
  const trimmedPass = isExplicitUnlockedPreset ? '' : (input.password || '').trim();
  const passData = trimmedPass ? hashPassphrase(trimmedPass) : null;
  const resolvedPrivacy = resolvePrivacyConfig({
    privacyPreset: input.privacyPreset,
    visibility: input.visibility,
    accessMode: input.accessMode,
    hasPassword: Boolean(passData),
    allowedEmails: input.allowedEmails,
    requireKey: input.requireKey,
  });

  const slug = resolveSlugForCreate(
    store,
    cleanRequested || undefined,
    input.title || input.fileName,
    resolvedPrivacy.visibility,
    input.ownerSub
  );

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt =
    input.expiresInDays && input.expiresInDays > 0
      ? new Date(now.getTime() + input.expiresInDays * 86_400_000).toISOString()
      : null;

  const bundle: ShareBundle = {
    slug,
    title: input.title.trim() || input.fileName,
    fileName: input.fileName.trim() || 'berkas.bin',
    fileSizeBytes: Math.max(0, Number(input.fileSizeBytes) || 0),
    mimeType: input.mimeType || 'application/octet-stream',
    sha256: input.sha256,
    createdAt: nowIso,
    expiresAt,
    lastCheckedAt: nowIso,
    ownerSub: input.ownerSub ?? null,
    ownerLabel: input.ownerLabel || 'Publik',
    hasPassword: Boolean(passData),
    passwordSalt: passData?.salt,
    passwordHash: passData?.hash,
    visibility: resolvedPrivacy.visibility,
    privacyPreset: resolvedPrivacy.privacyPreset,
    accessMode: resolvedPrivacy.accessMode,
    allowedEmails: resolvedPrivacy.allowedEmails,
    requireKey: resolvedPrivacy.requireKey,
    isActive: true,
    isRevoked: false,
    revokedAt: null,
    rotatedFromSlug: null,
    updatedAt: nowIso,
    downloads: 0,
    notes: input.notes?.trim() || undefined,
    mirrors: input.mirrors,
  };

  store.bundles.set(slug, bundle);

  const { DB } = getCloudflareBindings();
  if (DB) {
    try {
      await ensureSharesD1Schema();
      const stmts = [
        DB.prepare(
          `INSERT INTO share_bundles
           (slug, title, file_name, file_size_bytes, mime_type, sha256, owner_sub, owner_label, has_password, password_salt, password_hash, visibility, privacy_preset, access_mode, allowed_emails_json, require_key, is_active, is_revoked, revoked_at, rotated_from_slug, updated_at, downloads, notes, created_at, expires_at, last_checked_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, NULL, NULL, ?, 0, ?, ?, ?, ?)`
        ).bind(
          bundle.slug,
          bundle.title,
          bundle.fileName,
          bundle.fileSizeBytes,
          bundle.mimeType,
          bundle.sha256 ?? null,
          bundle.ownerSub,
          bundle.ownerLabel,
          bundle.hasPassword ? 1 : 0,
          bundle.passwordSalt ?? null,
          bundle.passwordHash ?? null,
          bundle.visibility ?? 'public',
          bundle.privacyPreset ?? 'public_unlocked',
          bundle.accessMode ?? 'open',
          JSON.stringify(bundle.allowedEmails ?? []),
          bundle.requireKey ? 1 : 0,
          nowIso,
          bundle.notes ?? null,
          bundle.createdAt,
          bundle.expiresAt,
          bundle.lastCheckedAt
        ),
        ...bundle.mirrors.map((m) =>
          DB.prepare(
            `INSERT INTO share_mirrors
             (id, bundle_slug, host_id, host_name, domain, url, direct_url, status, http_status, latency_ms, retention, error_message, last_checked_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).bind(
            m.id,
            bundle.slug,
            m.hostId,
            m.hostName,
            m.domain,
            m.url,
            m.directUrl ?? null,
            m.status,
            m.httpStatus,
            m.latencyMs,
            m.retention,
            m.errorMessage ?? null,
            m.lastCheckedAt
          )
        ),
      ];
      await DB.batch(stmts);
    } catch {
      // Non-fatal D1 write failure preserves in-isolate creation
    }
  }
  await cacheDelete(`share:${slug}`);
  return toPublicBundle(bundle);
}

export async function updateOwnerBundleAsync(
  slug: string,
  ownerSub: string,
  patch: {
    title?: string;
    notes?: string;
    newSlug?: string;
    privacyPreset?: SharePrivacyPreset;
    visibility?: ShareVisibility;
    accessMode?: ShareAccessMode;
    allowedEmails?: string[];
    requireKey?: boolean;
    isActive?: boolean;
    password?: string;
    clearPassword?: boolean;
    expiresInDays?: number | null;
  }
): Promise<{ bundle?: PublicShareBundle; error?: string; statusCode?: number }> {
  const existing = await getRawBundleAsync(slug);
  if (!existing || existing.isRevoked) {
    return { error: 'Bundel tidak ditemukan.', statusCode: 404 };
  }
  if (!existing.ownerSub || existing.ownerSub !== ownerSub) {
    return { error: 'Anda tidak memiliki izin mengubah tautan ini.', statusCode: 403 };
  }

  let targetSlug = existing.slug;
  const cleanNewSlug = (patch.newSlug || '').trim().toLowerCase();
  if (cleanNewSlug && cleanNewSlug !== existing.slug) {
    const check = validateCustomSlug(cleanNewSlug);
    if (!check.valid) {
      return { error: check.reason || 'Slug kustom tidak valid.', statusCode: 400 };
    }
    const occupied = await getRawBundleAsync(check.normalized);
    if (occupied && !occupied.isRevoked) {
      return { error: `Slug "/s/${check.normalized}" sudah digunakan.`, statusCode: 409 };
    }
    const tomb = await getSlugTombstoneAsync(check.normalized);
    if (tomb && !tomb.reclaimedAt) {
      return { error: `Slug "/s/${check.normalized}" berada dalam daftar Tombstone.`, statusCode: 409 };
    }
    if (tomb && tomb.reclaimedAt && tomb.ownerSub !== ownerSub) {
      return { error: `Slug "/s/${check.normalized}" tidak tersedia.`, statusCode: 409 };
    }
    targetSlug = check.normalized;
  }

  const requestedUnlockedPreset =
    patch.privacyPreset === 'public_unlocked' || patch.privacyPreset === 'stealth_unlocked';

  let hasPassword = existing.hasPassword;
  let passwordSalt = existing.passwordSalt;
  let passwordHash = existing.passwordHash;
  if (requestedUnlockedPreset || patch.clearPassword) {
    hasPassword = false;
    passwordSalt = undefined;
    passwordHash = undefined;
  } else if (patch.password && patch.password.trim()) {
    const hashed = hashPassphrase(patch.password.trim());
    hasPassword = true;
    passwordSalt = hashed.salt;
    passwordHash = hashed.hash;
  }

  const resolvedPrivacy = resolvePrivacyConfig({
    privacyPreset: patch.privacyPreset ?? existing.privacyPreset,
    visibility: patch.visibility ?? existing.visibility,
    accessMode: patch.accessMode ?? existing.accessMode,
    hasPassword,
    allowedEmails: patch.allowedEmails ?? existing.allowedEmails,
    requireKey: patch.requireKey ?? existing.requireKey,
  });

  if (
    resolvedPrivacy.privacyPreset === 'public_unlocked' ||
    resolvedPrivacy.privacyPreset === 'stealth_unlocked'
  ) {
    hasPassword = false;
    passwordSalt = undefined;
    passwordHash = undefined;
  }

  if (
    (resolvedPrivacy.privacyPreset === 'public_locked' ||
      resolvedPrivacy.privacyPreset === 'stealth_locked') &&
    !hasPassword
  ) {
    return {
      error: 'Mode privasi terkunci PIN wajib memiliki kata sandi/PIN.',
      statusCode: 400,
    };
  }

  const nowIso = new Date().toISOString();
  let expiresAt = existing.expiresAt;
  if (patch.expiresInDays !== undefined) {
    expiresAt =
      patch.expiresInDays && patch.expiresInDays > 0
        ? new Date(Date.now() + patch.expiresInDays * 86_400_000).toISOString()
        : null;
  }

  const updated: ShareBundle = {
    ...existing,
    slug: targetSlug,
    title: patch.title !== undefined ? patch.title.trim() || existing.title : existing.title,
    notes: patch.notes !== undefined ? patch.notes.trim() || undefined : existing.notes,
    hasPassword,
    passwordSalt,
    passwordHash,
    visibility: resolvedPrivacy.visibility,
    privacyPreset: resolvedPrivacy.privacyPreset,
    accessMode: resolvedPrivacy.accessMode,
    allowedEmails: resolvedPrivacy.allowedEmails,
    requireKey: resolvedPrivacy.requireKey,
    isActive: patch.isActive !== undefined ? patch.isActive : existing.isActive !== false,
    expiresAt,
    updatedAt: nowIso,
    rotatedFromSlug: targetSlug !== existing.slug ? existing.slug : existing.rotatedFromSlug ?? null,
  };

  const store = getStore();
  if (targetSlug !== existing.slug) {
    store.bundles.delete(existing.slug);
    const tomb: ShareSlugTombstone = {
      slug: existing.slug,
      ownerSub,
      bundleTitle: existing.title,
      replacedBySlug: targetSlug,
      reason: 'renamed',
      revokedAt: nowIso,
      reclaimedAt: null,
    };
    store.tombstones.set(existing.slug, tomb);
    for (const k of store.accessKeys.values()) {
      if (k.bundleSlug === existing.slug) {
        k.bundleSlug = targetSlug;
      }
    }
  }
  store.bundles.set(targetSlug, updated);

  const { DB } = getCloudflareBindings();
  if (DB) {
    try {
      await ensureSharesD1Schema();
      if (targetSlug !== existing.slug) {
        await DB.batch([
          DB.prepare(
            `UPDATE share_bundles
             SET slug = ?, title = ?, notes = ?, has_password = ?, password_salt = ?, password_hash = ?,
                 visibility = ?, privacy_preset = ?, access_mode = ?, allowed_emails_json = ?,
                 require_key = ?, is_active = ?, expires_at = ?, rotated_from_slug = ?, updated_at = ?
             WHERE slug = ? AND owner_sub = ?`
          ).bind(
            updated.slug,
            updated.title,
            updated.notes ?? null,
            updated.hasPassword ? 1 : 0,
            updated.passwordSalt ?? null,
            updated.passwordHash ?? null,
            updated.visibility ?? 'public',
            updated.privacyPreset ?? 'public_unlocked',
            updated.accessMode ?? 'open',
            JSON.stringify(updated.allowedEmails ?? []),
            updated.requireKey ? 1 : 0,
            updated.isActive !== false ? 1 : 0,
            updated.expiresAt,
            existing.slug,
            nowIso,
            existing.slug,
            ownerSub
          ),
          DB.prepare(`UPDATE share_mirrors SET bundle_slug = ? WHERE bundle_slug = ?`).bind(
            targetSlug,
            existing.slug
          ),
          DB.prepare(`UPDATE share_access_keys SET bundle_slug = ? WHERE bundle_slug = ?`).bind(
            targetSlug,
            existing.slug
          ),
          DB.prepare(
            `INSERT INTO share_slug_tombstones (slug, owner_sub, bundle_title, replaced_by_slug, reason, revoked_at, reclaimed_at)
             VALUES (?, ?, ?, ?, 'renamed', ?, NULL)
             ON CONFLICT(slug) DO UPDATE SET replaced_by_slug = excluded.replaced_by_slug, reason = 'renamed', revoked_at = excluded.revoked_at, reclaimed_at = NULL`
          ).bind(existing.slug, ownerSub, existing.title, targetSlug, nowIso),
        ]);
      } else {
        await DB.prepare(
          `UPDATE share_bundles
           SET title = ?, notes = ?, has_password = ?, password_salt = ?, password_hash = ?,
               visibility = ?, privacy_preset = ?, access_mode = ?, allowed_emails_json = ?,
               require_key = ?, is_active = ?, expires_at = ?, updated_at = ?
           WHERE slug = ? AND owner_sub = ?`
        )
          .bind(
            updated.title,
            updated.notes ?? null,
            updated.hasPassword ? 1 : 0,
            updated.passwordSalt ?? null,
            updated.passwordHash ?? null,
            updated.visibility ?? 'public',
            updated.privacyPreset ?? 'public_unlocked',
            updated.accessMode ?? 'open',
            JSON.stringify(updated.allowedEmails ?? []),
            updated.requireKey ? 1 : 0,
            updated.isActive !== false ? 1 : 0,
            updated.expiresAt,
            nowIso,
            existing.slug,
            ownerSub
          )
          .run();
      }
    } catch {
      // Non-fatal
    }
  }

  await cacheDelete(`share:${existing.slug}`);
  if (targetSlug !== existing.slug) {
    await cacheDelete(`share:${targetSlug}`);
  }
  return { bundle: toPublicBundle(updated), statusCode: 200 };
}

export async function rotateBundleSlugAsync(
  slug: string,
  ownerSub: string,
  requestedNewSlug?: string
): Promise<{
  ok?: boolean;
  oldSlug?: string;
  bundle?: PublicShareBundle;
  tombstone?: ShareSlugTombstone;
  error?: string;
  statusCode?: number;
}> {
  const existing = await getRawBundleAsync(slug);
  if (!existing || existing.isRevoked) {
    return { error: 'Bundel tidak ditemukan.', statusCode: 404 };
  }
  if (!existing.ownerSub || existing.ownerSub !== ownerSub) {
    return { error: 'Anda tidak memiliki izin merotasi slug ini.', statusCode: 403 };
  }

  const store = getStore();
  let nextSlug: string;
  if (requestedNewSlug && requestedNewSlug.trim()) {
    const check = validateCustomSlug(requestedNewSlug.trim());
    if (!check.valid) {
      return { error: check.reason || 'Slug baru tidak valid.', statusCode: 400 };
    }
    if (check.normalized === existing.slug) {
      return { error: 'Slug baru tidak boleh sama dengan slug saat ini.', statusCode: 400 };
    }
    const occupied = await getRawBundleAsync(check.normalized);
    if (occupied) {
      return { error: `Slug "/s/${check.normalized}" sudah digunakan.`, statusCode: 409 };
    }
    const tomb = await getSlugTombstoneAsync(check.normalized);
    if (tomb && !tomb.reclaimedAt) {
      return { error: `Slug "/s/${check.normalized}" berada di daftar Tombstone.`, statusCode: 409 };
    }
    nextSlug = check.normalized;
  } else {
    nextSlug = resolveSlugForCreate(
      store,
      undefined,
      existing.title,
      existing.visibility ?? 'public',
      ownerSub
    );
  }

  const nowIso = new Date().toISOString();
  const rotated: ShareBundle = {
    ...existing,
    slug: nextSlug,
    rotatedFromSlug: existing.slug,
    updatedAt: nowIso,
  };
  const tombstone: ShareSlugTombstone = {
    slug: existing.slug,
    ownerSub,
    bundleTitle: existing.title,
    replacedBySlug: nextSlug,
    reason: 'rotated',
    revokedAt: nowIso,
    reclaimedAt: null,
  };

  store.bundles.delete(existing.slug);
  store.bundles.set(nextSlug, rotated);
  store.tombstones.set(existing.slug, tombstone);
  for (const k of store.accessKeys.values()) {
    if (k.bundleSlug === existing.slug) {
      k.bundleSlug = nextSlug;
    }
  }

  const { DB } = getCloudflareBindings();
  if (DB) {
    try {
      await ensureSharesD1Schema();
      await DB.batch([
        DB.prepare(
          `UPDATE share_bundles SET slug = ?, rotated_from_slug = ?, updated_at = ? WHERE slug = ? AND owner_sub = ?`
        ).bind(nextSlug, existing.slug, nowIso, existing.slug, ownerSub),
        DB.prepare(`UPDATE share_mirrors SET bundle_slug = ? WHERE bundle_slug = ?`).bind(
          nextSlug,
          existing.slug
        ),
        DB.prepare(`UPDATE share_access_keys SET bundle_slug = ? WHERE bundle_slug = ?`).bind(
          nextSlug,
          existing.slug
        ),
        DB.prepare(
          `INSERT INTO share_slug_tombstones (slug, owner_sub, bundle_title, replaced_by_slug, reason, revoked_at, reclaimed_at)
           VALUES (?, ?, ?, ?, 'rotated', ?, NULL)
           ON CONFLICT(slug) DO UPDATE SET replaced_by_slug = excluded.replaced_by_slug, reason = 'rotated', revoked_at = excluded.revoked_at, reclaimed_at = NULL`
        ).bind(existing.slug, ownerSub, existing.title, nextSlug, nowIso),
      ]);
    } catch {
      // Non-fatal
    }
  }

  await cacheDelete(`share:${existing.slug}`);
  await cacheDelete(`share:${nextSlug}`);

  return {
    ok: true,
    oldSlug: existing.slug,
    bundle: toPublicBundle(rotated),
    tombstone,
    statusCode: 200,
  };
}

export async function revokeBundleWithTombstoneAsync(
  slug: string,
  ownerSub: string,
  reason = 'revoked'
): Promise<{
  ok: boolean;
  tombstone?: ShareSlugTombstone;
  error?: string;
  statusCode?: number;
}> {
  const existing = await getRawBundleAsync(slug);
  if (!existing || existing.isRevoked) {
    return { ok: false, error: 'Bundel tidak ditemukan.', statusCode: 404 };
  }
  if (!existing.ownerSub || existing.ownerSub !== ownerSub) {
    return { ok: false, error: 'Anda tidak memiliki izin mencabut tautan ini.', statusCode: 403 };
  }

  const nowIso = new Date().toISOString();
  const tombstone: ShareSlugTombstone = {
    slug: existing.slug,
    ownerSub,
    bundleTitle: existing.title,
    replacedBySlug: null,
    reason,
    revokedAt: nowIso,
    reclaimedAt: null,
  };

  const store = getStore();
  store.bundles.delete(existing.slug);
  store.tombstones.set(existing.slug, tombstone);

  const { DB } = getCloudflareBindings();
  if (DB) {
    try {
      await ensureSharesD1Schema();
      await DB.batch([
        DB.prepare(
          `UPDATE share_bundles SET is_active = 0, is_revoked = 1, revoked_at = ?, deleted_at = ?, updated_at = ? WHERE slug = ? AND owner_sub = ?`
        ).bind(nowIso, nowIso, nowIso, existing.slug, ownerSub),
        DB.prepare(
          `INSERT INTO share_slug_tombstones (slug, owner_sub, bundle_title, replaced_by_slug, reason, revoked_at, reclaimed_at)
           VALUES (?, ?, ?, NULL, ?, ?, NULL)
           ON CONFLICT(slug) DO UPDATE SET reason = excluded.reason, revoked_at = excluded.revoked_at, reclaimed_at = NULL`
        ).bind(existing.slug, ownerSub, existing.title, reason, nowIso),
      ]);
    } catch {
      // Non-fatal
    }
  }

  await cacheDelete(`share:${existing.slug}`);
  return { ok: true, tombstone, statusCode: 200 };
}

export async function reclaimTombstoneSlugAsync(
  slug: string,
  ownerSub: string
): Promise<{ ok: boolean; error?: string; statusCode?: number }> {
  const tomb = await getSlugTombstoneAsync(slug);
  if (!tomb) {
    return { ok: false, error: 'Catatan Tombstone tidak ditemukan.', statusCode: 404 };
  }
  if (tomb.ownerSub !== ownerSub) {
    return { ok: false, error: 'Anda tidak memiliki izin memulihkan slug ini.', statusCode: 403 };
  }
  if (tomb.reclaimedAt) {
    return { ok: true, statusCode: 200 };
  }

  const nowIso = new Date().toISOString();
  tomb.reclaimedAt = nowIso;
  getStore().tombstones.set(tomb.slug, tomb);

  const { DB } = getCloudflareBindings();
  if (DB) {
    try {
      await ensureSharesD1Schema();
      await DB.prepare(
        `UPDATE share_slug_tombstones SET reclaimed_at = ? WHERE slug = ? AND owner_sub = ?`
      )
        .bind(nowIso, tomb.slug, ownerSub)
        .run();
    } catch {
      // Non-fatal
    }
  }

  return { ok: true, statusCode: 200 };
}

// ── Personal Invite Keys (?key=pk_...) ─────────────────────────────────────

function toPublicAccessKey(row: StoredShareAccessKey): PublicShareAccessKey {
  return {
    id: row.id,
    bundleSlug: row.bundleSlug,
    label: row.label,
    keyPrefix: row.keyPrefix,
    maxUses: row.maxUses,
    usedCount: row.usedCount,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  };
}

export async function listShareAccessKeysAsync(
  bundleSlug: string,
  ownerSub: string
): Promise<PublicShareAccessKey[]> {
  const mem = Array.from(getStore().accessKeys.values()).filter(
    (k) => k.bundleSlug === bundleSlug && k.ownerSub === ownerSub && !k.revokedAt
  );

  const { DB } = getCloudflareBindings();
  if (!DB) {
    return mem
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(toPublicAccessKey);
  }

  try {
    await ensureSharesD1Schema();
    const { results } = await DB.prepare(
      `SELECT * FROM share_access_keys
       WHERE bundle_slug = ? AND owner_sub = ? AND revoked_at IS NULL
       ORDER BY created_at DESC LIMIT 100`
    )
      .bind(bundleSlug, ownerSub)
      .all<D1AccessKeyRow>();

    if (!results || results.length === 0) {
      return mem
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(toPublicAccessKey);
    }

    return results.map((r) => {
      const rec: StoredShareAccessKey = {
        id: r.id,
        bundleSlug: r.bundle_slug,
        ownerSub: r.owner_sub,
        label: r.label,
        keyPrefix: r.key_prefix,
        keyHash: r.key_hash,
        maxUses: r.max_uses,
        usedCount: Number(r.used_count) || 0,
        expiresAt: r.expires_at,
        createdAt: r.created_at,
        lastUsedAt: r.last_used_at,
        revokedAt: r.revoked_at,
      };
      getStore().accessKeys.set(rec.id, rec);
      return toPublicAccessKey(rec);
    });
  } catch {
    return mem
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(toPublicAccessKey);
  }
}

export async function createShareAccessKeyAsync(input: {
  bundleSlug: string;
  ownerSub: string;
  label?: string;
  maxUses?: number | null;
  expiresInDays?: number | null;
}): Promise<{
  key?: PublicShareAccessKey;
  plaintextKey?: string;
  error?: string;
  statusCode?: number;
}> {
  const bundle = await getRawBundleAsync(input.bundleSlug);
  if (!bundle || bundle.isRevoked) {
    return { error: 'Bundel tidak ditemukan.', statusCode: 404 };
  }
  if (!bundle.ownerSub || bundle.ownerSub !== input.ownerSub) {
    return { error: 'Anda tidak memiliki izin membuat kunci untuk bundel ini.', statusCode: 403 };
  }

  const plaintextKey = `pk_${randomBytes(16).toString('base64url')}`;
  const keyHash = hashAccessKeySecret(plaintextKey);
  const keyPrefix = plaintextKey.slice(0, 9);
  const id = `key_${randomUUID().slice(0, 12)}`;
  const nowIso = new Date().toISOString();
  const maxUses =
    typeof input.maxUses === 'number' && Number.isFinite(input.maxUses) && input.maxUses > 0
      ? Math.min(10000, Math.floor(input.maxUses))
      : null;
  const expiresAt =
    typeof input.expiresInDays === 'number' && Number.isFinite(input.expiresInDays) && input.expiresInDays > 0
      ? new Date(Date.now() + Math.min(365, input.expiresInDays) * 86_400_000).toISOString()
      : null;
  const label = (input.label || 'Undangan Pribadi').trim().slice(0, 64) || 'Undangan Pribadi';

  const record: StoredShareAccessKey = {
    id,
    bundleSlug: bundle.slug,
    ownerSub: input.ownerSub,
    label,
    keyPrefix,
    keyHash,
    maxUses,
    usedCount: 0,
    expiresAt,
    createdAt: nowIso,
    lastUsedAt: null,
    revokedAt: null,
  };

  getStore().accessKeys.set(id, record);

  const { DB } = getCloudflareBindings();
  if (DB) {
    try {
      await ensureSharesD1Schema();
      await DB.prepare(
        `INSERT INTO share_access_keys (id, bundle_slug, owner_sub, label, key_prefix, key_hash, max_uses, used_count, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      )
        .bind(id, bundle.slug, input.ownerSub, label, keyPrefix, keyHash, maxUses, expiresAt, nowIso)
        .run();
    } catch {
      // Non-fatal
    }
  }

  return {
    key: toPublicAccessKey(record),
    plaintextKey,
    statusCode: 201,
  };
}

export async function revokeShareAccessKeyAsync(
  bundleSlug: string,
  ownerSub: string,
  keyId: string
): Promise<boolean> {
  const nowIso = new Date().toISOString();
  let memOk = false;
  const existing = getStore().accessKeys.get(keyId);
  if (existing && existing.bundleSlug === bundleSlug && existing.ownerSub === ownerSub && !existing.revokedAt) {
    existing.revokedAt = nowIso;
    memOk = true;
  }

  const { DB } = getCloudflareBindings();
  if (DB) {
    try {
      await ensureSharesD1Schema();
      const res = await DB.prepare(
        `UPDATE share_access_keys SET revoked_at = ? WHERE id = ? AND bundle_slug = ? AND owner_sub = ? AND revoked_at IS NULL`
      )
        .bind(nowIso, keyId, bundleSlug, ownerSub)
        .run();
      return memOk || Boolean(res?.success);
    } catch {
      return memOk;
    }
  }

  return memOk;
}

export async function verifyAndConsumeShareAccessKeyAsync(
  bundleSlug: string,
  providedKey: string,
  consume = true
): Promise<{ valid: boolean; keyId?: string }> {
  const clean = (providedKey || '').trim();
  if (!clean || clean.length < 8) return { valid: false };
  const candidateHash = hashAccessKeySecret(clean);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let matched: StoredShareAccessKey | undefined;
  for (const k of getStore().accessKeys.values()) {
    if (k.bundleSlug === bundleSlug && k.keyHash === candidateHash) {
      matched = k;
      break;
    }
  }

  const { DB } = getCloudflareBindings();
  if (!matched && DB) {
    try {
      await ensureSharesD1Schema();
      const row = await DB.prepare(
        `SELECT * FROM share_access_keys WHERE bundle_slug = ? AND key_hash = ? LIMIT 1`
      )
        .bind(bundleSlug, candidateHash)
        .first<D1AccessKeyRow>();
      if (row) {
        matched = {
          id: row.id,
          bundleSlug: row.bundle_slug,
          ownerSub: row.owner_sub,
          label: row.label,
          keyPrefix: row.key_prefix,
          keyHash: row.key_hash,
          maxUses: row.max_uses,
          usedCount: Number(row.used_count) || 0,
          expiresAt: row.expires_at,
          createdAt: row.created_at,
          lastUsedAt: row.last_used_at,
          revokedAt: row.revoked_at,
        };
        getStore().accessKeys.set(matched.id, matched);
      }
    } catch {
      // ignore
    }
  }

  if (!matched || matched.revokedAt) return { valid: false };
  if (matched.expiresAt) {
    const exp = Date.parse(matched.expiresAt);
    if (Number.isFinite(exp) && exp <= nowMs) return { valid: false };
  }
  if (matched.maxUses !== null && matched.usedCount >= matched.maxUses) {
    return { valid: false };
  }

  if (consume) {
    matched.usedCount += 1;
    matched.lastUsedAt = nowIso;
    if (DB) {
      try {
        await DB.prepare(
          `UPDATE share_access_keys SET used_count = used_count + 1, last_used_at = ? WHERE id = ?`
        )
          .bind(nowIso, matched.id)
          .run();
      } catch {
        // non-fatal
      }
    }
  }

  return { valid: true, keyId: matched.id };
}

export async function updateBundleMirrorsAsync(
  slug: string,
  mirrors: MirrorEntry[]
): Promise<PublicShareBundle | null> {
  const existing = await getRawBundleAsync(slug);
  if (!existing || existing.isRevoked) return null;

  const lastCheckedAt = new Date().toISOString();
  existing.mirrors = mirrors;
  existing.lastCheckedAt = lastCheckedAt;
  getStore().bundles.set(slug, existing);

  const { DB } = getCloudflareBindings();
  if (DB) {
    try {
      await ensureSharesD1Schema();
      const stmts = [
        DB.prepare(`UPDATE share_bundles SET last_checked_at = ? WHERE slug = ?`).bind(
          lastCheckedAt,
          slug
        ),
        ...mirrors.map((m) =>
          DB.prepare(
            `UPDATE share_mirrors SET status = ?, http_status = ?, latency_ms = ?, error_message = ?, last_checked_at = ? WHERE id = ?`
          ).bind(m.status, m.httpStatus, m.latencyMs, m.errorMessage ?? null, m.lastCheckedAt, m.id)
        ),
      ];
      await DB.batch(stmts);
    } catch {
      // Non-fatal
    }
  }
  await cacheDelete(`share:${slug}`);
  return toPublicBundle(existing);
}

export async function incrementBundleDownloadsAsync(slug: string): Promise<number> {
  const existing = await getRawBundleAsync(slug);
  if (!existing || existing.isRevoked) return 0;
  existing.downloads += 1;
  getStore().bundles.set(slug, existing);

  const { DB } = getCloudflareBindings();
  if (DB) {
    try {
      await DB.prepare(`UPDATE share_bundles SET downloads = downloads + 1 WHERE slug = ?`)
        .bind(slug)
        .run();
    } catch {
      // Non-fatal
    }
  }
  return existing.downloads;
}

export async function deleteBundleAsync(slug: string): Promise<boolean> {
  const memDeleted = getStore().bundles.delete(slug);
  let dbDeleted = false;
  const { DB } = getCloudflareBindings();
  if (DB) {
    try {
      await ensureSharesD1Schema();
      const res = await DB.prepare(`UPDATE share_bundles SET deleted_at = ? WHERE slug = ?`)
        .bind(new Date().toISOString(), slug)
        .run();
      dbDeleted = Boolean(res?.success);
    } catch {
      // Non-fatal
    }
  }
  await cacheDelete(`share:${slug}`);
  return memDeleted || dbDeleted;
}

export async function getCronSnapshotAsync(): Promise<CronRunSnapshot> {
  const { DB } = getCloudflareBindings();
  if (!DB) return getCronSnapshot();

  try {
    await ensureSharesD1Schema();
    const row = await DB.prepare(
      `SELECT finished_at, checked_bundles, checked_mirrors, alive_count, dead_count
       FROM cron_link_runs ORDER BY finished_at DESC LIMIT 1`
    ).first<{
      finished_at: string;
      checked_bundles: number;
      checked_mirrors: number;
      alive_count: number;
      dead_count: number;
    }>();
    if (!row) return getCronSnapshot();
    const snap: CronRunSnapshot = {
      lastRunAt: row.finished_at,
      checkedBundles: Number(row.checked_bundles) || 0,
      checkedMirrors: Number(row.checked_mirrors) || 0,
      aliveCount: Number(row.alive_count) || 0,
      deadCount: Number(row.dead_count) || 0,
      intervalMinutes: 30,
    };
    getStore().cron = snap;
    return snap;
  } catch {
    return getCronSnapshot();
  }
}

export async function recordCronSnapshotAsync(
  snapshot: Omit<CronRunSnapshot, 'intervalMinutes'>
): Promise<CronRunSnapshot> {
  const store = getStore();
  store.cron = {
    ...snapshot,
    intervalMinutes: 30,
  };

  const { DB } = getCloudflareBindings();
  if (DB) {
    try {
      await ensureSharesD1Schema();
      const nowIso = snapshot.lastRunAt || new Date().toISOString();
      await DB.prepare(
        `INSERT INTO cron_link_runs (id, started_at, finished_at, checked_bundles, checked_mirrors, alive_count, dead_count)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          `cron_${Date.now()}`,
          nowIso,
          nowIso,
          snapshot.checkedBundles,
          snapshot.checkedMirrors,
          snapshot.aliveCount,
          snapshot.deadCount
        )
        .run();
    } catch {
      // Non-fatal
    }
  }

  return { ...store.cron };
}
