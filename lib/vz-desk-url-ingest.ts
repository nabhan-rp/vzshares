/**
 * VZ Desk & VZ Library Ecosystem URL Ingestion + Domain Allowlist + 6-Matrix Guardrail
 *
 * Strictly restricts server-side URL fetching to verified VZ Desk (`*.vz.gay` productivity
 * apps) and VZ Library (`library.vz.gay`, `books.vz.gay`, etc.) domains—rejecting arbitrary
 * third-party URLs and unsafe cross-domain redirects to prevent SSRF and R2 transit spikes.
 */

import { zipSync } from 'fflate';
import { getCloudflareBindings, type ServiceBindingLike } from './cf-env';
import { validateSafePublicUrl } from './shares-core';
import { DIRECT_WORKER_MAX_BYTES } from './upload-router';
import {
  evaluateVzMatrixViolations,
  extractProtectionMatrixFromSources,
  getVzFormatInfo,
  inspectVzUploadBuffer,
  isZipMagicBytes,
  VZ_PACKAGE_SCHEMA,
  type VzGuardViolation,
  type VzPackageInspectionResult,
} from './vz-package-guard';
import { verifyVzPackageWithServiceBinding } from './vz-service-bridge';

/**
 * Cap ingested VZ Desk packages at 32 MiB (comfortably inside DIRECT_WORKER_MAX_BYTES = 40 MiB)
 * so mirror fan-out runs purely in-memory with zero R2 transit bucket overhead.
 */
export const MAX_VZ_URL_INGEST_BYTES = Math.min(32 * 1024 * 1024, DIRECT_WORKER_MAX_BYTES);
const MAX_REDIRECT_HOPS = 5;
const SAFE_TOKEN_RE = /^[a-zA-Z0-9._-]{2,128}$/;

export interface VzEcosystemHostSpec {
  host: string;
  appType: string;
  appName: string;
  extension: string;
  mimeType: string;
  group: 'desk' | 'library';
}

export const VZ_ECOSYSTEM_HOST_SPECS: VzEcosystemHostSpec[] = [
  // 17 Core VZ Desk Productivity Apps (+ standard subdomain aliases)
  { host: 'docs.vz.gay', appType: 'docs', appName: 'VZ Docs', extension: '.vzdoc', mimeType: 'application/vnd.vzdesk.doc+zip', group: 'desk' },
  { host: 'sheets.vz.gay', appType: 'sheets', appName: 'VZ Sheets', extension: '.vzsheet', mimeType: 'application/vnd.vzdesk.sheet+zip', group: 'desk' },
  { host: 'presentations.vz.gay', appType: 'presentations', appName: 'VZ Presentations', extension: '.vzslide', mimeType: 'application/vnd.vzdesk.slide+zip', group: 'desk' },
  { host: 'slides.vz.gay', appType: 'presentations', appName: 'VZ Presentations', extension: '.vzslide', mimeType: 'application/vnd.vzdesk.slide+zip', group: 'desk' },
  { host: 'forms.vz.gay', appType: 'forms', appName: 'VZ Forms', extension: '.vzform', mimeType: 'application/vnd.vzdesk.form+zip', group: 'desk' },
  { host: 'diary.vz.gay', appType: 'diary', appName: 'VZ Diary', extension: '.vzdiary', mimeType: 'application/vnd.vzdesk.diary+zip', group: 'desk' },
  { host: 'press.vz.gay', appType: 'press', appName: 'VZ Press', extension: '.vzpress', mimeType: 'application/vnd.vzdesk.press+zip', group: 'desk' },
  { host: 'flowcharts.vz.gay', appType: 'flowcharts', appName: 'VZ Flowcharts', extension: '.vzflow', mimeType: 'application/vnd.vzdesk.flow+zip', group: 'desk' },
  { host: 'flow.vz.gay', appType: 'flowcharts', appName: 'VZ Flowcharts', extension: '.vzflow', mimeType: 'application/vnd.vzdesk.flow+zip', group: 'desk' },
  { host: 'draw.vz.gay', appType: 'draw', appName: 'VZ Draw', extension: '.vzdraw', mimeType: 'application/vnd.vzdesk.draw+zip', group: 'desk' },
  { host: 'craft.vz.gay', appType: 'craft', appName: 'VZ Craft', extension: '.vzcraft', mimeType: 'application/vnd.vzdesk.craft+zip', group: 'desk' },
  { host: 'design.vz.gay', appType: 'design', appName: 'VZ Design', extension: '.vzdesign', mimeType: 'application/vnd.vzdesk.design+zip', group: 'desk' },
  { host: 'motion.vz.gay', appType: 'motion', appName: 'VZ Motion', extension: '.vzmotion', mimeType: 'application/vnd.vzdesk.motion+zip', group: 'desk' },
  { host: 'math.vz.gay', appType: 'math', appName: 'VZ Math', extension: '.vzmath', mimeType: 'application/vnd.vzdesk.math+zip', group: 'desk' },
  { host: 'ekonometrics.vz.gay', appType: 'ekonometrics', appName: 'VZ Ekonometrics', extension: '.vzekon', mimeType: 'application/vnd.vzdesk.ekon+zip', group: 'desk' },
  { host: 'ekon.vz.gay', appType: 'ekonometrics', appName: 'VZ Ekonometrics', extension: '.vzekon', mimeType: 'application/vnd.vzdesk.ekon+zip', group: 'desk' },
  { host: 'eco.vz.gay', appType: 'ekonometrics', appName: 'VZ Ekonometrics', extension: '.vzekon', mimeType: 'application/vnd.vzdesk.ekon+zip', group: 'desk' },
  { host: 'metrics.vz.gay', appType: 'metrics', appName: 'VZ Metrics', extension: '.vzmetric', mimeType: 'application/vnd.vzdesk.metric+zip', group: 'desk' },
  { host: 'chat.vz.gay', appType: 'chat', appName: 'VZ Chat', extension: '.vzchat', mimeType: 'application/vnd.vzdesk.chat+zip', group: 'desk' },
  { host: 'groups.vz.gay', appType: 'groups', appName: 'VZ Groups', extension: '.vzgroup', mimeType: 'application/vnd.vzdesk.group+zip', group: 'desk' },
  { host: 'contacts.vz.gay', appType: 'contacts', appName: 'VZ Contacts', extension: '.vzcontact', mimeType: 'application/vnd.vzdesk.contact+zip', group: 'desk' },
  // Companion VZ Desk & Publishing Hosts
  { host: 'desk.vz.gay', appType: 'docs', appName: 'VZ Desk', extension: '.vzdoc', mimeType: 'application/vnd.vzdesk.doc+zip', group: 'desk' },
  { host: 'view.vz.gay', appType: 'docs', appName: 'VZ View', extension: '.vzdoc', mimeType: 'application/vnd.vzdesk.doc+zip', group: 'desk' },
  { host: 'pub.vz.gay', appType: 'docs', appName: 'VZ Pub', extension: '.vzdoc', mimeType: 'application/vnd.vzdesk.doc+zip', group: 'desk' },
  { host: 'cite.vz.gay', appType: 'cite', appName: 'VZ Cite', extension: '.vzcite', mimeType: 'application/vnd.vzdesk.cite+zip', group: 'desk' },
  { host: 'data.vz.gay', appType: 'sheets', appName: 'VZ Data', extension: '.vzsheet', mimeType: 'application/vnd.vzdesk.sheet+zip', group: 'desk' },
  { host: 'anf.vz.gay', appType: 'docs', appName: 'VZ ANF', extension: '.vzdoc', mimeType: 'application/vnd.vzdesk.doc+zip', group: 'desk' },
  // VZ Library Ecosystem Hosts (books, comics, manga, knowledge)
  { host: 'library.vz.gay', appType: 'books', appName: 'VZ Library', extension: '.vzbook', mimeType: 'application/vnd.vzlibrary.book+zip', group: 'library' },
  { host: 'books.vz.gay', appType: 'books', appName: 'VZ Books', extension: '.vzbook', mimeType: 'application/vnd.vzlibrary.book+zip', group: 'library' },
  { host: 'comic.vz.gay', appType: 'comic', appName: 'VZ Comic', extension: '.vzcomic', mimeType: 'application/vnd.vzlibrary.comic+zip', group: 'library' },
  { host: 'manga.vz.gay', appType: 'manga', appName: 'VZ Manga', extension: '.vzmanga', mimeType: 'application/vnd.vzlibrary.manga+zip', group: 'library' },
  { host: 'science.vz.gay', appType: 'books', appName: 'VZ Science', extension: '.vzbook', mimeType: 'application/vnd.vzlibrary.book+zip', group: 'library' },
  { host: 'knowledge.vz.gay', appType: 'books', appName: 'VZ Knowledge', extension: '.vzbook', mimeType: 'application/vnd.vzlibrary.book+zip', group: 'library' },
];

export const VZ_ECOSYSTEM_HOST_MAP = new Map<string, VzEcosystemHostSpec>(
  VZ_ECOSYSTEM_HOST_SPECS.map((s) => [s.host.toLowerCase(), s])
);

export const VZ_DESK_APP_SUBDOMAINS: string[] = VZ_ECOSYSTEM_HOST_SPECS.filter(
  (s) => s.group === 'desk'
).map((s) => s.host);

export const VZ_LIBRARY_SUBDOMAINS: string[] = VZ_ECOSYSTEM_HOST_SPECS.filter(
  (s) => s.group === 'library'
).map((s) => s.host);

export const ALLOWED_VZ_ECOSYSTEM_HOSTS = new Set<string>(
  VZ_ECOSYSTEM_HOST_SPECS.map((s) => s.host.toLowerCase())
);

export interface ValidatedVzEcosystemUrl {
  valid: boolean;
  reason?: string;
  normalizedUrl?: string;
  origin?: string;
  hostname?: string;
  hostSpec?: VzEcosystemHostSpec;
  shareKind?: 'unlisted' | 'ugc' | 'doc_query' | 'direct_package' | 'library_item' | 'unknown';
  slugOrDocId?: string;
  candidateApiUrls: string[];
}

export interface VzDeskUrlIngestResult {
  ok: boolean;
  statusCode: number;
  canonicalSourceUrl: string;
  sourceLabel: string;
  fileName: string;
  mimeType: string;
  extension: string;
  fileSizeBytes: number;
  packageBytes: Uint8Array | null;
  inspection: VzPackageInspectionResult | null;
  error?: string;
  errorEn?: string;
}

/**
 * Validates that a pasted URL strictly uses HTTPS and points ONLY to an allowlisted
 * VZ Desk or VZ Library hostname (`*.vz.gay`), preventing arbitrary URL mirroring and SSRF.
 */
export function parseAndValidateVzEcosystemUrl(rawUrl: string): ValidatedVzEcosystemUrl {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed || trimmed.length > 2048) {
    return {
      valid: false,
      reason: 'Masukkan URL berbagi VZ Desk atau VZ Library yang valid (maks. 2048 karakter).',
      candidateApiUrls: [],
    };
  }

  const baseSafety = validateSafePublicUrl(trimmed);
  if (!baseSafety.valid || !baseSafety.normalizedUrl || !baseSafety.hostname) {
    return {
      valid: false,
      reason: baseSafety.reason || 'URL tidak valid atau tidak aman.',
      candidateApiUrls: [],
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(baseSafety.normalizedUrl);
  } catch {
    return {
      valid: false,
      reason: 'Format URL tidak valid.',
      candidateApiUrls: [],
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      reason: 'Tautan ekosistem VZ Desk wajib menggunakan protokol HTTPS.',
      candidateApiUrls: [],
    };
  }

  if (parsed.port && parsed.port !== '443') {
    return {
      valid: false,
      reason: 'Port kustom tidak diizinkan untuk tautan ekosistem VZ Desk.',
      candidateApiUrls: [],
    };
  }

  const hostname = parsed.hostname.toLowerCase();
  const hostSpec = VZ_ECOSYSTEM_HOST_MAP.get(hostname);
  if (!hostSpec || !ALLOWED_VZ_ECOSYSTEM_HOSTS.has(hostname)) {
    return {
      valid: false,
      reason:
        `Domain "${hostname}" berada di luar daftar putih VZ Desk / VZ Library. ` +
        'Demi keamanan dan efisiensi server, fitur ini hanya mendukung domain resmi *.vz.gay milik keluarga VZ Desk & VZ Library.',
      candidateApiUrls: [],
    };
  }

  const path = parsed.pathname.replace(/\/+$/, '') || '/';
  const candidates: string[] = [];
  let shareKind: ValidatedVzEcosystemUrl['shareKind'] = 'unknown';
  let slugOrDocId: string | undefined;

  const unlistedMatch = path.match(/^\/s\/([a-zA-Z0-9._-]{2,128})$/i);
  const ugcMatch = path.match(/^\/p\/([a-zA-Z0-9._-]{2,128})$/i);
  const libraryMatch = path.match(/^\/(?:book|books|comic|manga|read|item|doc)\/([a-zA-Z0-9._-]{2,128})$/i);
  const queryShare =
    parsed.searchParams.get('s') ||
    parsed.searchParams.get('share') ||
    parsed.searchParams.get('slug');
  const queryDocId =
    parsed.searchParams.get('doc') ||
    parsed.searchParams.get('docId') ||
    parsed.searchParams.get('id');

  const isDirectPackagePath =
    /\.(?:vz[a-z0-9]{1,16}(?:\.zip)?|vzdoc\.json|vzcite\.json)$/i.test(path) ||
    path.startsWith('/api/compat/vzdesk') ||
    path.startsWith('/api/public/');

  if (isDirectPackagePath) {
    shareKind = 'direct_package';
    candidates.push(parsed.toString());
  } else if (unlistedMatch) {
    shareKind = 'unlisted';
    slugOrDocId = unlistedMatch[1];
    candidates.push(`${parsed.origin}/api/public/unlisted/${encodeURIComponent(slugOrDocId)}`);
    if (hostname !== 'desk.vz.gay') {
      candidates.push(`https://desk.vz.gay/api/public/unlisted/${encodeURIComponent(slugOrDocId)}`);
    }
  } else if (ugcMatch) {
    shareKind = 'ugc';
    slugOrDocId = ugcMatch[1];
    candidates.push(`${parsed.origin}/api/public/ugc/${encodeURIComponent(slugOrDocId)}`);
    if (hostname !== 'desk.vz.gay') {
      candidates.push(`https://desk.vz.gay/api/public/ugc/${encodeURIComponent(slugOrDocId)}`);
    }
  } else if (queryShare && SAFE_TOKEN_RE.test(queryShare.trim())) {
    shareKind = 'unlisted';
    slugOrDocId = queryShare.trim();
    candidates.push(`${parsed.origin}/api/public/unlisted/${encodeURIComponent(slugOrDocId)}`);
    if (hostname !== 'desk.vz.gay') {
      candidates.push(`https://desk.vz.gay/api/public/unlisted/${encodeURIComponent(slugOrDocId)}`);
    }
  } else if (queryDocId && SAFE_TOKEN_RE.test(queryDocId.trim())) {
    shareKind = 'doc_query';
    slugOrDocId = queryDocId.trim();
    candidates.push(`${parsed.origin}/api/compat/policy?docId=${encodeURIComponent(slugOrDocId)}`);
    if (hostname !== 'desk.vz.gay') {
      candidates.push(`https://desk.vz.gay/api/compat/policy?docId=${encodeURIComponent(slugOrDocId)}`);
    }
  } else if (hostSpec.group === 'library' && libraryMatch) {
    shareKind = 'library_item';
    slugOrDocId = libraryMatch[1];
    candidates.push(
      `${parsed.origin}/api/compat/vzdesk?slug=${encodeURIComponent(slugOrDocId)}`,
      `${parsed.origin}/api/public/unlisted/${encodeURIComponent(slugOrDocId)}`,
      parsed.toString()
    );
  } else {
    // Allow direct endpoint lookup on allowlisted domain (will fail closed if HTML or non-VZ)
    candidates.push(parsed.toString());
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    origin: parsed.origin,
    hostname,
    hostSpec,
    shareKind,
    slugOrDocId,
    candidateApiUrls: Array.from(new Set(candidates)),
  };
}

/**
 * Inspects leading payload bytes for executables or server scripts masquerading as `.vz*` files
 * (adopted from `vzconvert/src/utils/remoteUrlIngestion.ts`).
 */
export function hasDangerousExecutableMagic(bytes: Uint8Array): boolean {
  if (bytes.length < 2) return false;
  // Windows PE / MZ executable
  if (bytes[0] === 0x4d && bytes[1] === 0x5a) return true;
  // Linux ELF
  if (bytes.length >= 4 && bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
    return true;
  }
  // Mach-O 32/64 & universal binaries
  if (
    bytes.length >= 4 &&
    ((bytes[0] === 0xfe && bytes[1] === 0xed && bytes[2] === 0xfa && (bytes[3] === 0xce || bytes[3] === 0xcf)) ||
      ((bytes[0] === 0xce || bytes[0] === 0xcf) && bytes[1] === 0xfa && bytes[2] === 0xed && bytes[3] === 0xfe) ||
      (bytes[0] === 0xca && bytes[1] === 0xfe && bytes[2] === 0xba && bytes[3] === 0xbe))
  ) {
    return true;
  }
  // Shell shebang or PHP/JSP/ASP tags at start of file
  const headText = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.length, 64))).trimStart().toLowerCase();
  if (headText.startsWith('#!') || headText.startsWith('<?php') || headText.startsWith('<%')) {
    return true;
  }
  return false;
}

function sanitizeFileSlug(input: string, fallback = 'dokumen-vz'): string {
  const cleaned = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

function parseContentDispositionFileName(headerVal: string | null): string | null {
  if (!headerVal) return null;
  const starMatch = headerVal.match(/filename\*\s*=\s*(?:UTF-8'')?([^;\s]+)/i);
  if (starMatch) {
    try {
      const decoded = decodeURIComponent(starMatch[1].replace(/^["']|["']$/g, ''));
      const base = decoded.split(/[\\/]/).pop()?.trim();
      if (base) return base;
    } catch {
      // ignore invalid encoding
    }
  }
  const plainMatch = headerVal.match(/filename\s*=\s*"?([^";\r\n]+)"?/i);
  if (plainMatch) {
    const base = plainMatch[1].split(/[\\/]/).pop()?.trim();
    if (base) return base;
  }
  return null;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function readResponseBytesBounded(res: Response, maxBytes: number): Promise<{ bytes: Uint8Array | null; exceeded: boolean }> {
  const lenHeader = res.headers.get('content-length');
  if (lenHeader) {
    const declared = Number(lenHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { bytes: null, exceeded: true };
    }
  }

  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    return buf.byteLength > maxBytes ? { bytes: null, exceeded: true } : { bytes: buf, exceeded: false };
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { bytes: null, exceeded: true };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes: merged, exceeded: false };
}

/**
 * Fetches an allowlisted VZ Desk/Library URL manually hop-by-hop (`redirect: 'manual'`),
 * validating every redirect destination against `ALLOWED_VZ_ECOSYSTEM_HOSTS`.
 */
async function fetchAllowlistedVzEndpoint(params: {
  url: string;
  hostSpec: VzEcosystemHostSpec;
  fetchImpl?: typeof fetch;
  serviceFetcher?: ServiceBindingLike;
  ecosystemApiKey?: string;
}): Promise<{ response: Response; finalUrl: string } | { errorStatus: number; errorMessage: string }> {
  const { VZDESK_SERVICE, VZLIBRARY_SERVICE } = getCloudflareBindings();
  const activeBinding =
    params.serviceFetcher ??
    (params.hostSpec.group === 'library' ? VZLIBRARY_SERVICE : VZDESK_SERVICE);
  const effectiveFetch = params.fetchImpl ?? fetch;

  let currentUrl = params.url;
  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    const recheck = parseAndValidateVzEcosystemUrl(currentUrl);
    if (!recheck.valid || !recheck.normalizedUrl) {
      return {
        errorStatus: 403,
        errorMessage:
          recheck.reason ||
          'Pengalihan (redirect) menuju domain di luar ekosistem VZ Desk/Library ditolak.',
      };
    }

    const headers: Record<string, string> = {
      Accept: 'application/json, application/vnd.vzdesk.doc+zip, application/zip, application/octet-stream;q=0.9',
      'User-Agent': 'VZ-Shares-Ingest/1.0 (+https://shares.vz.gay)',
    };
    const ecoKey = params.ecosystemApiKey || process.env.VZ_ECOSYSTEM_API_KEY;
    if (ecoKey) {
      headers['X-VZ-Ecosystem-Key'] = ecoKey;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);

    let res: Response;
    try {
      res = activeBinding
        ? await activeBinding.fetch(recheck.normalizedUrl, {
            method: 'GET',
            headers,
            redirect: 'manual',
            signal: controller.signal,
          })
        : await effectiveFetch(recheck.normalizedUrl, {
            method: 'GET',
            headers,
            redirect: 'manual',
            signal: controller.signal,
          });
    } catch {
      clearTimeout(timer);
      return {
        errorStatus: 502,
        errorMessage: 'Gagal menghubungi server ekosistem VZ Desk/Library (timeout atau gangguan jaringan).',
      };
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return {
          errorStatus: 502,
          errorMessage: 'Server sumber mengirim respons pengalihan tanpa header Location.',
        };
      }
      try {
        currentUrl = new URL(location, recheck.normalizedUrl).toString();
      } catch {
        return {
          errorStatus: 403,
          errorMessage: 'Header Location pengalihan tidak valid.',
        };
      }
      continue;
    }

    return { response: res, finalUrl: recheck.normalizedUrl };
  }

  return {
    errorStatus: 502,
    errorMessage: 'Terlalu banyak pengalihan (redirect) dari tautan VZ Desk.',
  };
}

function buildBlockedInspection(params: {
  fileName: string;
  extension: string;
  hostSpec: VzEcosystemHostSpec;
  title?: string;
  ownerName?: string;
  sourceDocId?: string;
  visibility?: string;
  matrix: VzPackageInspectionResult['matrix'];
  violations: VzGuardViolation[];
}): VzPackageInspectionResult {
  const format = getVzFormatInfo(params.extension) ?? {
    extension: params.extension,
    appType: params.hostSpec.appType,
    appName: params.hostSpec.appName,
    subdomain: params.hostSpec.host,
    mimeType: params.hostSpec.mimeType,
    kind: 'package-v2' as const,
  };

  return {
    isVzFile: true,
    isWrappedZip: false,
    fileName: params.fileName,
    extension: params.extension,
    format,
    kind: 'vz-package-v2',
    title: params.title,
    ownerName: params.ownerName,
    sourceDocId: params.sourceDocId,
    sourceSubdomain: params.hostSpec.host,
    visibility: params.visibility,
    checksumVerified: null,
    remotePolicyVerified: true,
    matrix: params.matrix,
    allowedToUpload: false,
    violations: params.violations,
  };
}

function inferAppTypeAndFormat(
  sources: Array<Record<string, unknown> | null>,
  hostSpec: VzEcosystemHostSpec
): { extension: string; appType: string; appName: string; mimeType: string; subdomain: string } {
  for (const src of sources) {
    if (!src) continue;
    const rawExt =
      typeof src.nativeExtension === 'string'
        ? src.nativeExtension
        : typeof src.extension === 'string'
          ? src.extension
          : null;
    if (rawExt) {
      const info = getVzFormatInfo(rawExt);
      if (info) {
        return {
          extension: info.extension,
          appType: info.appType,
          appName: info.appName,
          mimeType: info.mimeType,
          subdomain: info.subdomain,
        };
      }
    }

    const typeHint =
      typeof src.type === 'string'
        ? src.type.trim().toLowerCase()
        : typeof src.appType === 'string'
          ? src.appType.trim().toLowerCase()
          : null;
    if (typeHint) {
      const matched = VZ_ECOSYSTEM_HOST_SPECS.find((s) => s.appType === typeHint);
      if (matched) {
        return {
          extension: matched.extension,
          appType: matched.appType,
          appName: matched.appName,
          mimeType: matched.mimeType,
          subdomain: matched.host,
        };
      }
    }
  }

  return {
    extension: hostSpec.extension,
    appType: hostSpec.appType,
    appName: hostSpec.appName,
    mimeType: hostSpec.mimeType,
    subdomain: hostSpec.host,
  };
}

/**
 * Fetches an allowlisted VZ Desk or VZ Library share URL server-side, evaluates the
 * 6-matrix protection rules (View, Comments, Edit, Download, Copy, Create Shortcuts),
 * and produces a valid Open Package v2 `.vz*` archive ready for mirror fan-out or download.
 */
export async function ingestVzDeskLinkToPackage(params: {
  rawUrl: string;
  fetchImpl?: typeof fetch;
  serviceFetcher?: ServiceBindingLike;
  ecosystemApiKey?: string;
  maxBytes?: number;
}): Promise<VzDeskUrlIngestResult> {
  const maxBytes = Math.min(params.maxBytes ?? MAX_VZ_URL_INGEST_BYTES, MAX_VZ_URL_INGEST_BYTES);
  const validated = parseAndValidateVzEcosystemUrl(params.rawUrl);

  if (!validated.valid || !validated.normalizedUrl || !validated.hostSpec) {
    return {
      ok: false,
      statusCode: 403,
      canonicalSourceUrl: String(params.rawUrl || '').trim(),
      sourceLabel: 'Domain Ditolak',
      fileName: 'blocked.vzdoc',
      mimeType: 'application/octet-stream',
      extension: '.vzdoc',
      fileSizeBytes: 0,
      packageBytes: null,
      inspection: null,
      error: validated.reason || 'Domain URL tidak termasuk ekosistem VZ Desk / VZ Library.',
      errorEn: 'URL domain is outside the VZ Desk / VZ Library allowlist.',
    };
  }

  const hostSpec = validated.hostSpec;
  const canonicalSourceUrl = validated.normalizedUrl;

  let chosenResponse: Response | null = null;
  let lastFetchErrorStatus = 404;
  let lastFetchErrorMessage =
    'Dokumen VZ Desk tidak ditemukan atau sudah tidak dibagikan secara publik.';

  for (const candidateUrl of validated.candidateApiUrls) {
    const attempt = await fetchAllowlistedVzEndpoint({
      url: candidateUrl,
      hostSpec,
      fetchImpl: params.fetchImpl,
      serviceFetcher: params.serviceFetcher,
      ecosystemApiKey: params.ecosystemApiKey,
    });

    if ('errorStatus' in attempt) {
      if (attempt.errorStatus === 403) {
        return {
          ok: false,
          statusCode: 403,
          canonicalSourceUrl,
          sourceLabel: hostSpec.appName,
          fileName: `${sanitizeFileSlug(validated.slugOrDocId || hostSpec.appType)}${hostSpec.extension}`,
          mimeType: hostSpec.mimeType,
          extension: hostSpec.extension,
          fileSizeBytes: 0,
          packageBytes: null,
          inspection: null,
          error: attempt.errorMessage,
        };
      }
      lastFetchErrorStatus = attempt.errorStatus;
      lastFetchErrorMessage = attempt.errorMessage;
      continue;
    }

    const res = attempt.response;
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        statusCode: 403,
        canonicalSourceUrl,
        sourceLabel: hostSpec.appName,
        fileName: `${sanitizeFileSlug(validated.slugOrDocId || hostSpec.appType)}${hostSpec.extension}`,
        mimeType: hostSpec.mimeType,
        extension: hostSpec.extension,
        fileSizeBytes: 0,
        packageBytes: null,
        inspection: buildBlockedInspection({
          fileName: `${sanitizeFileSlug(validated.slugOrDocId || hostSpec.appType)}${hostSpec.extension}`,
          extension: hostSpec.extension,
          hostSpec,
          sourceDocId: validated.slugOrDocId,
          visibility: 'private',
          matrix: {
            view: false,
            comments: false,
            edit: false,
            download: false,
            copy: false,
            createShortcuts: false,
          },
          violations: evaluateVzMatrixViolations({
            view: false,
            comments: false,
            edit: false,
            download: false,
            copy: false,
            createShortcuts: false,
          }),
        }),
        error: 'Dokumen berstatus Privat / Terbatas — izin View ditolak oleh server VZ Desk.',
        errorEn: 'Document is Private or Restricted — View access denied by VZ Desk.',
      };
    }

    if (!res.ok) {
      lastFetchErrorStatus = res.status >= 500 ? 502 : 404;
      continue;
    }

    chosenResponse = res;
    break;
  }

  if (!chosenResponse) {
    return {
      ok: false,
      statusCode: lastFetchErrorStatus,
      canonicalSourceUrl,
      sourceLabel: hostSpec.appName,
      fileName: `${sanitizeFileSlug(validated.slugOrDocId || hostSpec.appType)}${hostSpec.extension}`,
      mimeType: hostSpec.mimeType,
      extension: hostSpec.extension,
      fileSizeBytes: 0,
      packageBytes: null,
      inspection: null,
      error: lastFetchErrorMessage,
    };
  }

  const bounded = await readResponseBytesBounded(chosenResponse, maxBytes);
  if (bounded.exceeded || !bounded.bytes) {
    return {
      ok: false,
      statusCode: 413,
      canonicalSourceUrl,
      sourceLabel: hostSpec.appName,
      fileName: `${sanitizeFileSlug(validated.slugOrDocId || hostSpec.appType)}${hostSpec.extension}`,
      mimeType: hostSpec.mimeType,
      extension: hostSpec.extension,
      fileSizeBytes: 0,
      packageBytes: null,
      inspection: null,
      error: `Ukuran dokumen dari tautan VZ Desk melebihi batas aman server (${Math.round(maxBytes / (1024 * 1024))} MiB).`,
    };
  }

  const rawBytes = bounded.bytes;
  if (hasDangerousExecutableMagic(rawBytes)) {
    return {
      ok: false,
      statusCode: 403,
      canonicalSourceUrl,
      sourceLabel: hostSpec.appName,
      fileName: 'blocked.vzdoc',
      mimeType: 'application/octet-stream',
      extension: hostSpec.extension,
      fileSizeBytes: 0,
      packageBytes: null,
      inspection: null,
      error: 'Payload eksekutabel/skrip berbahaya terdeteksi dan ditolak oleh guardrail server.',
    };
  }

  const contentType = (chosenResponse.headers.get('content-type') || '').toLowerCase();
  const dispositionName = parseContentDispositionFileName(chosenResponse.headers.get('content-disposition'));

  // Branch A: Binary `.vz*` archive or `.vz*.zip` directly returned from endpoint
  if (
    isZipMagicBytes(rawBytes) ||
    (dispositionName && /\.(?:vz[a-z0-9]{1,16}(?:\.zip)?|vzdoc\.json|vzcite\.json)$/i.test(dispositionName))
  ) {
    const effectiveName =
      dispositionName ||
      `${sanitizeFileSlug(validated.slugOrDocId || hostSpec.appType)}${hostSpec.extension}`;

    const localInspection = await inspectVzUploadBuffer(rawBytes, effectiveName);
    const verifiedInspection = localInspection.sourceDocId
      ? await verifyVzPackageWithServiceBinding(localInspection)
      : localInspection;

    if (!verifiedInspection.isVzFile) {
      return {
        ok: false,
        statusCode: 403,
        canonicalSourceUrl,
        sourceLabel: hostSpec.appName,
        fileName: effectiveName,
        mimeType: hostSpec.mimeType,
        extension: hostSpec.extension,
        fileSizeBytes: 0,
        packageBytes: null,
        inspection: null,
        error: 'Berkas yang diunduh dari tautan tersebut bukan format paket VZ Desk (.vz*) yang valid.',
      };
    }

    if (!verifiedInspection.allowedToUpload) {
      const firstV = verifiedInspection.violations[0];
      return {
        ok: false,
        statusCode: 403,
        canonicalSourceUrl,
        sourceLabel: verifiedInspection.format?.appName || hostSpec.appName,
        fileName: effectiveName,
        mimeType: verifiedInspection.format?.mimeType || hostSpec.mimeType,
        extension: verifiedInspection.extension || hostSpec.extension,
        fileSizeBytes: 0,
        packageBytes: null,
        inspection: verifiedInspection,
        error:
          firstV?.messageId ||
          'Tautan VZ Desk diblokir oleh matriks perlindungan 6-izin.',
        errorEn: firstV?.messageEn,
      };
    }

    return {
      ok: true,
      statusCode: 200,
      canonicalSourceUrl,
      sourceLabel: verifiedInspection.format?.appName || hostSpec.appName,
      fileName: effectiveName,
      mimeType: verifiedInspection.isWrappedZip
        ? 'application/zip'
        : verifiedInspection.format?.mimeType || hostSpec.mimeType,
      extension: verifiedInspection.extension || hostSpec.extension,
      fileSizeBytes: rawBytes.byteLength,
      packageBytes: rawBytes,
      inspection: verifiedInspection,
    };
  }

  // Branch B: JSON API payload from VZ Desk / VZ Library (`/api/public/unlisted/...`, `/api/public/ugc/...`, `/api/compat/policy`)
  const decodedText = new TextDecoder().decode(rawBytes).trim();
  let jsonRoot: Record<string, unknown> | null = null;
  if (contentType.includes('json') || decodedText.startsWith('{')) {
    try {
      const parsed = JSON.parse(decodedText) as unknown;
      jsonRoot = asRecord(parsed);
    } catch {
      jsonRoot = null;
    }
  }

  if (!jsonRoot) {
    return {
      ok: false,
      statusCode: 403,
      canonicalSourceUrl,
      sourceLabel: hostSpec.appName,
      fileName: `${sanitizeFileSlug(validated.slugOrDocId || hostSpec.appType)}${hostSpec.extension}`,
      mimeType: hostSpec.mimeType,
      extension: hostSpec.extension,
      fileSizeBytes: 0,
      packageBytes: null,
      inspection: null,
      error:
        'Tautan tidak mengembalikan data JSON atau paket .vz* publik dari VZ Desk (kemungkinan halaman memerlukan login SSO privat).',
    };
  }

  const docObj = asRecord(jsonRoot.document) ?? asRecord(jsonRoot.data) ?? asRecord(jsonRoot.item);
  const sharingObj = asRecord(jsonRoot.sharing) ?? asRecord(docObj?.sharing);
  const payloadObj = asRecord(jsonRoot.payload) ?? asRecord(docObj?.payload);
  const policyObj = asRecord(jsonRoot.policy) ?? asRecord(jsonRoot.permissions);

  const sources = [jsonRoot, docObj, sharingObj, payloadObj, policyObj];
  const inferred = inferAppTypeAndFormat(sources, hostSpec);

  const title =
    (typeof docObj?.title === 'string' && docObj.title.trim()) ||
    (typeof jsonRoot.title === 'string' && jsonRoot.title.trim()) ||
    validated.slugOrDocId ||
    `Dokumen ${inferred.appName}`;

  const ownerName =
    (typeof docObj?.ownerName === 'string' && docObj.ownerName.trim()) ||
    (typeof jsonRoot.ownerName === 'string' && jsonRoot.ownerName.trim()) ||
    (typeof docObj?.author === 'string' && docObj.author.trim()) ||
    undefined;

  const sourceDocId =
    (typeof docObj?.id === 'string' && docObj.id.trim()) ||
    (typeof jsonRoot.docId === 'string' && jsonRoot.docId.trim()) ||
    (typeof jsonRoot.sourceDocId === 'string' && jsonRoot.sourceDocId.trim()) ||
    (typeof jsonRoot.id === 'string' && jsonRoot.id.trim()) ||
    validated.slugOrDocId;

  const extracted = extractProtectionMatrixFromSources(sources);
  const isTakenDown =
    jsonRoot.takenDown === true ||
    docObj?.takenDown === true ||
    String(jsonRoot.status || docObj?.status || '').toLowerCase() === 'taken_down';

  if (isTakenDown) {
    extracted.matrix.view = false;
  }

  const violations = evaluateVzMatrixViolations(extracted.matrix, {
    commEncrypted: extracted.commEncrypted,
  });

  const safeFileName = `${sanitizeFileSlug(title, sanitizeFileSlug(sourceDocId || inferred.appType))}${inferred.extension}`;

  if (violations.length > 0) {
    return {
      ok: false,
      statusCode: 403,
      canonicalSourceUrl,
      sourceLabel: inferred.appName,
      fileName: safeFileName,
      mimeType: inferred.mimeType,
      extension: inferred.extension,
      fileSizeBytes: 0,
      packageBytes: null,
      inspection: buildBlockedInspection({
        fileName: safeFileName,
        extension: inferred.extension,
        hostSpec,
        title,
        ownerName,
        sourceDocId,
        visibility: isTakenDown ? 'taken_down' : extracted.visibility,
        matrix: extracted.matrix,
        violations,
      }),
      error: isTakenDown
        ? 'Dokumen VZ Desk ini telah diturunkan (taken down) dan dilarang didistribusikan.'
        : violations[0]?.messageId ||
          'Tautan VZ Desk diblokir oleh matriks perlindungan 6-izin.',
      errorEn: violations[0]?.messageEn,
    };
  }

  // Build authentic Open Package v2 `.vz*` ZIP container
  const nowIso = new Date().toISOString();
  const contentDocument = {
    schema: VZ_PACKAGE_SCHEMA,
    schemaVersion: '2.0.0',
    id: sourceDocId,
    type: inferred.appType,
    title,
    ownerName: ownerName || 'Pengguna VZ Desk',
    sourceShareUrl: canonicalSourceUrl,
    sharing: {
      visibility: extracted.visibility ?? 'unlisted',
      unlistedRole: extracted.matrix.edit
        ? 'editor'
        : extracted.matrix.comments
          ? 'commenter'
          : 'viewer',
      unlistedCanEdit: extracted.matrix.edit,
      permissions: {
        allowView: extracted.matrix.view,
        allowComments: extracted.matrix.comments,
        allowEdit: extracted.matrix.edit,
        allowDownload: extracted.matrix.download,
        allowCopy: extracted.matrix.copy,
        allowShortcut: extracted.matrix.createShortcuts,
      },
    },
    commEncrypted: false,
    payload: payloadObj ?? docObj ?? jsonRoot,
  };

  const encoder = new TextEncoder();
  const contentBytes = encoder.encode(JSON.stringify(contentDocument, null, 2));
  if (contentBytes.byteLength > maxBytes - 64 * 1024) {
    return {
      ok: false,
      statusCode: 413,
      canonicalSourceUrl,
      sourceLabel: inferred.appName,
      fileName: safeFileName,
      mimeType: inferred.mimeType,
      extension: inferred.extension,
      fileSizeBytes: 0,
      packageBytes: null,
      inspection: null,
      error: 'Konten dokumen melebihi batas ukuran pengemasan .vz*.',
    };
  }

  const contentSha256 = await computeSha256Hex(contentBytes);
  const manifestObj = {
    schema: VZ_PACKAGE_SCHEMA,
    schemaVersion: '2.0.0',
    appId: `desk-${inferred.appType}`,
    appType: inferred.appType,
    extension: inferred.extension,
    mimeType: inferred.mimeType,
    subdomain: inferred.subdomain,
    sourceDocId,
    sourceShareUrl: canonicalSourceUrl,
    ownerName: ownerName || 'Pengguna VZ Desk',
    title,
    folder: 'VZ Desk',
    version: 1,
    contentSha256,
    sharing: contentDocument.sharing,
    createdAt: (typeof docObj?.createdAt === 'string' && docObj.createdAt) || nowIso,
    updatedAt: (typeof docObj?.updatedAt === 'string' && docObj.updatedAt) || nowIso,
    exportedAt: nowIso,
    embeddedAssets: [],
  };

  const manifestBytes = encoder.encode(JSON.stringify(manifestObj, null, 2));
  const mimeBytes = encoder.encode(inferred.mimeType);
  const readmeBytes = encoder.encode(
    `VZ Desk Open Package v2 (${inferred.extension})\n` +
      `Title: ${title}\n` +
      `Source: ${canonicalSourceUrl}\n` +
      `Content-SHA256: ${contentSha256}\n` +
      `Open this file directly in https://${inferred.subdomain} or https://desk.vz.gay.\n`
  );

  const packageBytes = zipSync({
    mimetype: [mimeBytes, { level: 0 }],
    'manifest.json': [manifestBytes, { level: 6 }],
    'content.json': [contentBytes, { level: 6 }],
    'README.txt': [readmeBytes, { level: 6 }],
  });

  const finalInspection = await inspectVzUploadBuffer(packageBytes, safeFileName);
  finalInspection.remotePolicyVerified = true;

  if (!finalInspection.allowedToUpload) {
    return {
      ok: false,
      statusCode: 403,
      canonicalSourceUrl,
      sourceLabel: inferred.appName,
      fileName: safeFileName,
      mimeType: inferred.mimeType,
      extension: inferred.extension,
      fileSizeBytes: 0,
      packageBytes: null,
      inspection: finalInspection,
      error: finalInspection.violations[0]?.messageId || 'Dokumen diblokir oleh matriks 6-izin.',
    };
  }

  return {
    ok: true,
    statusCode: 200,
    canonicalSourceUrl,
    sourceLabel: inferred.appName,
    fileName: safeFileName,
    mimeType: inferred.mimeType,
    extension: inferred.extension,
    fileSizeBytes: packageBytes.byteLength,
    packageBytes,
    inspection: finalInspection,
  };
}
