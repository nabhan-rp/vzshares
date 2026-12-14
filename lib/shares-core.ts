import type {
  ShareAccessMode,
  SharePrivacyPreset,
  ShareVisibility,
} from './access-policy';
import { HOST_MAP } from './hosts-registry';

export type MirrorStatus = 'alive' | 'degraded' | 'dead' | 'unchecked';

export interface MirrorEntry {
  id: string;
  hostId: string;
  hostName: string;
  domain: string;
  url: string;
  directUrl?: string;
  status: MirrorStatus;
  httpStatus: number | null;
  latencyMs: number | null;
  lastCheckedAt: string | null;
  retention: string;
  errorMessage?: string;
  isPrimaryFailover?: boolean;
}

export interface ShareBundle {
  slug: string;
  title: string;
  fileName: string;
  fileSizeBytes: number;
  mimeType: string;
  sha256?: string;
  createdAt: string;
  expiresAt: string | null;
  lastCheckedAt: string | null;
  ownerSub: string | null;
  ownerLabel: string;
  hasPassword: boolean;
  passwordSalt?: string;
  passwordHash?: string;
  visibility?: ShareVisibility;
  privacyPreset?: SharePrivacyPreset;
  accessMode?: ShareAccessMode;
  allowedEmails?: string[];
  requireKey?: boolean;
  isActive?: boolean;
  isRevoked?: boolean;
  revokedAt?: string | null;
  rotatedFromSlug?: string | null;
  updatedAt?: string | null;
  downloads: number;
  mirrors: MirrorEntry[];
  notes?: string;
}

export interface PublicShareBundle extends Omit<ShareBundle, 'passwordSalt' | 'passwordHash'> {
  health: BundleHealthSummary;
  primaryMirrorId: string | null;
  canonicalUrl: string;
  aliasUrl: string;
}

export interface ShareSlugTombstone {
  slug: string;
  ownerSub: string;
  bundleTitle: string;
  replacedBySlug: string | null;
  reason: string;
  revokedAt: string;
  reclaimedAt: string | null;
}

export interface PublicShareAccessKey {
  id: string;
  bundleSlug: string;
  label: string;
  keyPrefix: string;
  maxUses: number | null;
  usedCount: number;
  expiresAt: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface BundleHealthSummary {
  total: number;
  alive: number;
  degraded: number;
  dead: number;
  unchecked: number;
  availabilityPct: number;
}

export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  hostname?: string;
  reason?: string;
}

const PRIVATE_IPV4_RANGES: Array<[number, number]> = [
  [ipToNum('0.0.0.0'), ipToNum('0.255.255.255')],
  [ipToNum('10.0.0.0'), ipToNum('10.255.255.255')],
  [ipToNum('100.64.0.0'), ipToNum('100.127.255.255')],
  [ipToNum('127.0.0.0'), ipToNum('127.255.255.255')],
  [ipToNum('169.254.0.0'), ipToNum('169.254.255.255')],
  [ipToNum('172.16.0.0'), ipToNum('172.31.255.255')],
  [ipToNum('192.0.0.0'), ipToNum('192.0.0.255')],
  [ipToNum('192.0.2.0'), ipToNum('192.0.2.255')],
  [ipToNum('192.168.0.0'), ipToNum('192.168.255.255')],
  [ipToNum('198.18.0.0'), ipToNum('198.19.255.255')],
  [ipToNum('224.0.0.0'), ipToNum('255.255.255.255')],
];

function ipToNum(ip: string): number {
  const parts = ip.split('.').map((p) => Number(p));
  return (((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0);
}

function isIpv4Literal(host: string): boolean {
  const parts = host.split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

function isPrivateOrLocalHostname(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, '');

  if (
    host === 'localhost' ||
    host === 'localhost.localdomain' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal' ||
    host === '169.254.169.254'
  ) {
    return true;
  }

  // Block integer/hex/octal encoded IPv4 bypass attempts like http://2130706433 or 0x7f000001
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) {
    return true;
  }

  if (isIpv4Literal(host)) {
    const num = ipToNum(host);
    return PRIVATE_IPV4_RANGES.some(([start, end]) => num >= start && num <= end);
  }

  // IPv6 private / loopback / link-local / IPv4-mapped ranges
  if (host.includes(':')) {
    const clean = host.toLowerCase();
    if (
      clean === '::1' ||
      clean === '::' ||
      clean.startsWith('fe80:') ||
      clean.startsWith('fc') ||
      clean.startsWith('fd') ||
      clean.startsWith('::ffff:')
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Validates that a mirror or remote upload URL is a public HTTP/HTTPS target
 * and cannot reach loopback, RFC1918 private networks, cloud metadata, or unsafe schemes.
 */
export function validateSafePublicUrl(raw: string): UrlValidationResult {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { valid: false, reason: 'URL tidak boleh kosong.' };
  }
  if (trimmed.length > 2048) {
    return { valid: false, reason: 'URL terlalu panjang (maksimal 2048 karakter).' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Format URL tidak valid.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, reason: 'Hanya protokol http:// dan https:// yang diizinkan.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'Kredensial di dalam URL tidak diizinkan.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || (!hostname.includes('.') && !hostname.includes(':'))) {
    return { valid: false, reason: 'Nama domain publik tidak valid.' };
  }

  if (isPrivateOrLocalHostname(hostname)) {
    return { valid: false, reason: 'Alamat lokal atau jaringan privat diblokir demi keamanan.' };
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    hostname,
  };
}

/**
 * Ranks mirrors for Auto-Failover selection.
 * Order:
 *  1. status: alive (0) < degraded (1) < unchecked (2) < dead (3)
 *  2. latencyMs ascending (unknown latency ranked after measured alive mirrors)
 *  3. host reliability descending
 *  4. permanent retention first
 */
export function rankMirrorsForFailover(mirrors: MirrorEntry[]): MirrorEntry[] {
  const statusWeight: Record<MirrorStatus, number> = {
    alive: 0,
    degraded: 1,
    unchecked: 2,
    dead: 3,
  };

  return [...mirrors].sort((a, b) => {
    const sw = statusWeight[a.status] - statusWeight[b.status];
    if (sw !== 0) return sw;

    const aLat = a.latencyMs ?? 99999;
    const bLat = b.latencyMs ?? 99999;
    if (aLat !== bLat) return aLat - bLat;

    const aRel = HOST_MAP[a.hostId]?.reliability ?? 80;
    const bRel = HOST_MAP[b.hostId]?.reliability ?? 80;
    if (aRel !== bRel) return bRel - aRel;

    const aPerm = HOST_MAP[a.hostId]?.retentionDays === null ? 1 : 0;
    const bPerm = HOST_MAP[b.hostId]?.retentionDays === null ? 1 : 0;
    return bPerm - aPerm;
  });
}

export function selectPrimaryFailoverMirror(mirrors: MirrorEntry[]): MirrorEntry | null {
  if (mirrors.length === 0) return null;
  const ranked = rankMirrorsForFailover(mirrors);
  const candidate = ranked.find((m) => m.status === 'alive' || m.status === 'degraded' || m.status === 'unchecked');
  return candidate ?? null;
}

export function computeBundleHealth(mirrors: MirrorEntry[]): BundleHealthSummary {
  const total = mirrors.length;
  let alive = 0;
  let degraded = 0;
  let dead = 0;
  let unchecked = 0;

  for (const m of mirrors) {
    if (m.status === 'alive') alive += 1;
    else if (m.status === 'degraded') degraded += 1;
    else if (m.status === 'dead') dead += 1;
    else unchecked += 1;
  }

  const availabilityPct = total === 0 ? 0 : Math.round(((alive + degraded * 0.5) / total) * 100);
  return { total, alive, degraded, dead, unchecked, availabilityPct };
}

export function classifyHttpStatus(httpStatus: number | null): MirrorStatus {
  if (httpStatus === null) return 'dead';
  if (httpStatus >= 200 && httpStatus < 400) return 'alive';
  if (httpStatus === 429 || httpStatus === 403 || httpStatus === 503) return 'degraded';
  return 'dead';
}

export function toPublicBundle(bundle: ShareBundle): PublicShareBundle {
  const ranked = rankMirrorsForFailover(bundle.mirrors);
  const primary = selectPrimaryFailoverMirror(ranked);
  const mirrorsWithPrimary = ranked.map((m) => ({
    ...m,
    isPrimaryFailover: primary ? m.id === primary.id : false,
  }));

  const { passwordSalt: _salt, passwordHash: _hash, ...rest } = bundle;
  void _salt;
  void _hash;

  return {
    ...rest,
    mirrors: mirrorsWithPrimary,
    health: computeBundleHealth(mirrorsWithPrimary),
    primaryMirrorId: primary?.id ?? null,
    canonicalUrl: `https://shares.vz.gay/s/${bundle.slug}`,
    aliasUrl: `https://share.vz.gay/s/${bundle.slug}`,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDateTimeWib(
  iso: string | null | undefined,
  locale: 'id' | 'en',
  includeTime = true
): string {
  if (!iso) return locale === 'id' ? 'Belum diperiksa' : 'Not checked yet';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return String(iso);
  // Shift to fixed WIB (UTC+7) using pure UTC getters so SSR and browser render identical text.
  const wib = new Date(parsed.getTime() + 7 * 3_600_000);
  const months = locale === 'id' ? MONTHS_ID : MONTHS_EN;
  const day = wib.getUTCDate();
  const month = months[wib.getUTCMonth()];
  const year = wib.getUTCFullYear();
  if (!includeTime) {
    return `${day} ${month} ${year}`;
  }
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mm = String(wib.getUTCMinutes()).padStart(2, '0');
  const sep = locale === 'id' ? '.' : ':';
  return `${day} ${month} ${year}, ${hh}${sep}${mm} WIB`;
}

export function formatInteger(value: number, locale: 'id' | 'en'): string {
  const safe = Number.isFinite(value) ? Math.trunc(value) : 0;
  const sep = locale === 'id' ? '.' : ',';
  return String(safe).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

export function generateBundleSlug(seedText?: string): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const cleanPrefix = (seedText || '')
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 14);

  let rand = '';
  for (let i = 0; i < 6; i += 1) {
    rand += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return cleanPrefix ? `${cleanPrefix}-${rand}` : `vz-${rand}`;
}

export type ExportFormat = 'bundle' | 'links' | 'markdown' | 'bbcode' | 'html';

export function formatMirrorExports(bundle: PublicShareBundle, format: ExportFormat): string {
  const activeMirrors = bundle.mirrors.filter((m) => m.status !== 'dead');
  const list = activeMirrors.length > 0 ? activeMirrors : bundle.mirrors;

  switch (format) {
    case 'bundle':
      return bundle.canonicalUrl;
    case 'links':
      return list.map((m) => m.url).join('\n');
    case 'markdown':
      return [
        `### ${bundle.title} (${formatBytes(bundle.fileSizeBytes)})`,
        `[Auto-Failover Bundle — shares.vz.gay](${bundle.canonicalUrl})`,
        '',
        ...list.map((m) => `- [${m.hostName}](${m.url})`),
      ].join('\n');
    case 'bbcode':
      return [
        `[b]${bundle.title}[/b] (${formatBytes(bundle.fileSizeBytes)})`,
        `[url=${bundle.canonicalUrl}]VZ Shares Auto-Failover[/url]`,
        ...list.map((m) => `[url=${m.url}]${m.hostName}[/url]`),
      ].join('\n');
    case 'html':
      return [
        `<p><strong>${escapeHtml(bundle.title)}</strong> (${formatBytes(bundle.fileSizeBytes)}) — <a href="${escapeHtml(bundle.canonicalUrl)}">VZ Shares Bundle</a></p>`,
        '<ul>',
        ...list.map((m) => `  <li><a href="${escapeHtml(m.url)}" rel="noopener noreferrer">${escapeHtml(m.hostName)}</a></li>`),
        '</ul>',
      ].join('\n');
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildVzAccountsAuthorizeUrl(params: {
  issuer: string;
  clientId: string;
  redirectUri: string;
  state: string;
  nonce: string;
  codeChallenge: string;
  scope?: string;
}): string {
  const issuer = params.issuer.replace(/\/+$/, '');
  const url = new URL(`${issuer}/oauth/authorize`);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', params.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('scope', params.scope || 'openid profile email');
  url.searchParams.set('state', params.state);
  url.searchParams.set('nonce', params.nonce);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return url.toString();
}
