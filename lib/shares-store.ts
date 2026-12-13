import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { cacheDelete, getCloudflareBindings } from './cf-env';
import {
  generateBundleSlug,
  toPublicBundle,
  type MirrorEntry,
  type PublicShareBundle,
  type ShareBundle,
} from './shares-core';

export interface CronRunSnapshot {
  lastRunAt: string | null;
  checkedBundles: number;
  checkedMirrors: number;
  aliveCount: number;
  deadCount: number;
  intervalMinutes: number;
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

interface GlobalStoreState {
  bundles: Map<string, ShareBundle>;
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
    if (!ownerSub) return true;
    return b.ownerSub === ownerSub || b.ownerSub === 'vz-public';
  });

  return items
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(toPublicBundle);
}

export function getRawBundle(slug: string): ShareBundle | null {
  return getStore().bundles.get(slug) ?? null;
}

export function getPublicBundle(slug: string): PublicShareBundle | null {
  const raw = getRawBundle(slug);
  return raw ? toPublicBundle(raw) : null;
}

export function createBundle(input: {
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
  notes?: string;
  mirrors: MirrorEntry[];
}): PublicShareBundle {
  const store = getStore();
  let slug = (input.slug || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '').slice(0, 40);
  if (!slug || store.bundles.has(slug)) {
    slug = generateBundleSlug(input.title || input.fileName);
  }

  const now = new Date();
  const expiresAt =
    input.expiresInDays && input.expiresInDays > 0
      ? new Date(now.getTime() + input.expiresInDays * 86_400_000).toISOString()
      : null;

  const trimmedPass = (input.password || '').trim();
  const passData = trimmedPass ? hashPassphrase(trimmedPass) : null;

  const bundle: ShareBundle = {
    slug,
    title: input.title.trim() || input.fileName,
    fileName: input.fileName.trim() || 'berkas.bin',
    fileSizeBytes: Math.max(0, Number(input.fileSizeBytes) || 0),
    mimeType: input.mimeType || 'application/octet-stream',
    sha256: input.sha256,
    createdAt: now.toISOString(),
    expiresAt,
    lastCheckedAt: now.toISOString(),
    ownerSub: input.ownerSub ?? null,
    ownerLabel: input.ownerLabel || 'Publik',
    hasPassword: Boolean(passData),
    passwordSalt: passData?.salt,
    passwordHash: passData?.hash,
    downloads: 0,
    notes: input.notes?.trim() || undefined,
    mirrors: input.mirrors,
  };

  store.bundles.set(slug, bundle);

  // Sync to Cloudflare D1 & invalidate KV cache when deployed on Workers
  const { DB } = getCloudflareBindings();
  if (DB) {
    const stmts = [
      DB.prepare(
        `INSERT INTO share_bundles
         (slug, title, file_name, file_size_bytes, mime_type, sha256, owner_sub, owner_label, has_password, password_salt, password_hash, downloads, notes, created_at, expires_at, last_checked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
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
    void DB.batch(stmts).catch(() => {});
  }
  void cacheDelete(`share:${slug}`);

  return toPublicBundle(bundle);
}

export function updateBundleMirrors(slug: string, mirrors: MirrorEntry[]): PublicShareBundle | null {
  const store = getStore();
  const existing = store.bundles.get(slug);
  if (!existing) return null;
  existing.mirrors = mirrors;
  existing.lastCheckedAt = new Date().toISOString();
  store.bundles.set(slug, existing);

  const { DB } = getCloudflareBindings();
  if (DB) {
    const stmts = [
      DB.prepare(`UPDATE share_bundles SET last_checked_at = ? WHERE slug = ?`).bind(
        existing.lastCheckedAt,
        slug
      ),
      ...mirrors.map((m) =>
        DB.prepare(
          `UPDATE share_mirrors SET status = ?, http_status = ?, latency_ms = ?, error_message = ?, last_checked_at = ? WHERE id = ?`
        ).bind(m.status, m.httpStatus, m.latencyMs, m.errorMessage ?? null, m.lastCheckedAt, m.id)
      ),
    ];
    void DB.batch(stmts).catch(() => {});
  }
  void cacheDelete(`share:${slug}`);

  return toPublicBundle(existing);
}

export function incrementBundleDownloads(slug: string): number {
  const store = getStore();
  const existing = store.bundles.get(slug);
  if (!existing) return 0;
  existing.downloads += 1;

  const { DB } = getCloudflareBindings();
  if (DB) {
    void DB.prepare(`UPDATE share_bundles SET downloads = downloads + 1 WHERE slug = ?`)
      .bind(slug)
      .run()
      .catch(() => {});
  }

  return existing.downloads;
}

export function deleteBundle(slug: string): boolean {
  const ok = getStore().bundles.delete(slug);
  const { DB } = getCloudflareBindings();
  if (DB) {
    void DB.prepare(`UPDATE share_bundles SET deleted_at = ? WHERE slug = ?`)
      .bind(new Date().toISOString(), slug)
      .run()
      .catch(() => {});
  }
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

  const { DB } = getCloudflareBindings();
  if (DB) {
    const nowIso = snapshot.lastRunAt || new Date().toISOString();
    void DB.prepare(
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
      .run()
      .catch(() => {});
  }

  return { ...store.cron };
}

export function getAllRawBundles(): ShareBundle[] {
  return Array.from(getStore().bundles.values());
}
