/**
 * VZ Desk Ecosystem `.vz*` Package Inspector, 6-Matrix Protection Guardrail & `.vz*.zip` Auto-Wrapper
 *
 * Pure, isomorphic module (runs identically in browser, Node.js tests, and Cloudflare Workers).
 * Compatible with official `nabhan-rp/vzdesk` Open Package v2 (`vz-desk-package-v2`),
 * Universal Cloud Shortcuts (`vz-desk-shortcut-v1`, `.vzdesk`), VZ Cite (`.vzcite`),
 * VZ Library packages (`.vzbook`, `.vzcomic`, `.vzmanga`), and legacy `.vzdoc.json` / `.vzcite.json`.
 */

import { unzipSync, zipSync } from 'fflate';
import { HOST_MAP } from './hosts-registry';

export const VZ_PACKAGE_SCHEMA = 'vz-desk-package-v2' as const;
export const VZ_SHORTCUT_SCHEMA = 'vz-desk-shortcut-v1' as const;

export const MAX_VZ_INSPECT_JSON_BYTES = 4 * 1024 * 1024; // 4 MiB JSON entry cap (ZIP-bomb guard)
export const MAX_VZ_INSPECT_ZIP_ENTRIES = 256;
export const MAX_VZ_CLIENT_INSPECT_BYTES = 64 * 1024 * 1024; // 64 MiB safe full-package inspection cap

export interface VzFormatInfo {
  extension: string;
  appType: string;
  appName: string;
  subdomain: string;
  mimeType: string;
  kind: 'package-v2' | 'shortcut-v1' | 'legacy-json';
}

export const VZ_ECOSYSTEM_FORMATS: VzFormatInfo[] = [
  // Documents & Publishing
  { extension: '.vzdoc', appType: 'docs', appName: 'VZ Docs', subdomain: 'docs.vz.gay', mimeType: 'application/vnd.vzdesk.doc+zip', kind: 'package-v2' },
  { extension: '.vzsheet', appType: 'sheets', appName: 'VZ Sheets', subdomain: 'sheets.vz.gay', mimeType: 'application/vnd.vzdesk.sheet+zip', kind: 'package-v2' },
  { extension: '.vzslide', appType: 'presentations', appName: 'VZ Presentations', subdomain: 'slides.vz.gay', mimeType: 'application/vnd.vzdesk.slide+zip', kind: 'package-v2' },
  { extension: '.vzform', appType: 'forms', appName: 'VZ Forms', subdomain: 'forms.vz.gay', mimeType: 'application/vnd.vzdesk.form+zip', kind: 'package-v2' },
  { extension: '.vzdiary', appType: 'diary', appName: 'VZ Diary', subdomain: 'diary.vz.gay', mimeType: 'application/vnd.vzdesk.diary+zip', kind: 'package-v2' },
  { extension: '.vzpress', appType: 'press', appName: 'VZ Press', subdomain: 'press.vz.gay', mimeType: 'application/vnd.vzdesk.press+zip', kind: 'package-v2' },
  { extension: '.vzcite', appType: 'cite', appName: 'VZ Cite', subdomain: 'cite.vz.gay', mimeType: 'application/vnd.vzdesk.cite+zip', kind: 'package-v2' },
  // Visual, Design & 3D
  { extension: '.vzflow', appType: 'flowcharts', appName: 'VZ Flowcharts', subdomain: 'flow.vz.gay', mimeType: 'application/vnd.vzdesk.flow+zip', kind: 'package-v2' },
  { extension: '.vzdraw', appType: 'draw', appName: 'VZ Draw', subdomain: 'draw.vz.gay', mimeType: 'application/vnd.vzdesk.draw+zip', kind: 'package-v2' },
  { extension: '.vzcraft', appType: 'craft', appName: 'VZ Craft', subdomain: 'craft.vz.gay', mimeType: 'application/vnd.vzdesk.craft+zip', kind: 'package-v2' },
  { extension: '.vzdesign', appType: 'design', appName: 'VZ Design', subdomain: 'design.vz.gay', mimeType: 'application/vnd.vzdesk.design+zip', kind: 'package-v2' },
  { extension: '.vzmotion', appType: 'motion', appName: 'VZ Motion', subdomain: 'motion.vz.gay', mimeType: 'application/vnd.vzdesk.motion+zip', kind: 'package-v2' },
  // Analytics & Math
  { extension: '.vzmath', appType: 'math', appName: 'VZ Math', subdomain: 'math.vz.gay', mimeType: 'application/vnd.vzdesk.math+zip', kind: 'package-v2' },
  { extension: '.vzekon', appType: 'ekonometrics', appName: 'VZ Ekonometrics', subdomain: 'ekon.vz.gay', mimeType: 'application/vnd.vzdesk.ekon+zip', kind: 'package-v2' },
  { extension: '.vzmetric', appType: 'metrics', appName: 'VZ Metrics', subdomain: 'metrics.vz.gay', mimeType: 'application/vnd.vzdesk.metric+zip', kind: 'package-v2' },
  // Communication
  { extension: '.vzchat', appType: 'chat', appName: 'VZ Chat', subdomain: 'chat.vz.gay', mimeType: 'application/vnd.vzdesk.chat+zip', kind: 'package-v2' },
  { extension: '.vzgroup', appType: 'groups', appName: 'VZ Groups', subdomain: 'groups.vz.gay', mimeType: 'application/vnd.vzdesk.group+zip', kind: 'package-v2' },
  { extension: '.vzcontact', appType: 'contacts', appName: 'VZ Contacts', subdomain: 'contacts.vz.gay', mimeType: 'application/vnd.vzdesk.contact+zip', kind: 'package-v2' },
  // VZ Library Native Packages
  { extension: '.vzbook', appType: 'books', appName: 'VZ Books', subdomain: 'books.vz.gay', mimeType: 'application/vnd.vzlibrary.book+zip', kind: 'package-v2' },
  { extension: '.vzcomic', appType: 'comic', appName: 'VZ Comic', subdomain: 'comic.vz.gay', mimeType: 'application/vnd.vzlibrary.comic+zip', kind: 'package-v2' },
  { extension: '.vzmanga', appType: 'manga', appName: 'VZ Manga', subdomain: 'manga.vz.gay', mimeType: 'application/vnd.vzlibrary.manga+zip', kind: 'package-v2' },
  // Universal Cloud Shortcut & Legacy JSON
  { extension: '.vzdesk', appType: 'shortcut', appName: 'VZ Desk Shortcut', subdomain: 'desk.vz.gay', mimeType: 'application/vnd.vzdesk.shortcut+json', kind: 'shortcut-v1' },
  { extension: '.vzdoc.json', appType: 'docs', appName: 'VZ Docs (Legacy JSON)', subdomain: 'docs.vz.gay', mimeType: 'application/json', kind: 'legacy-json' },
  { extension: '.vzcite.json', appType: 'cite', appName: 'VZ Cite (Legacy JSON)', subdomain: 'cite.vz.gay', mimeType: 'application/json', kind: 'legacy-json' },
];

const VZ_FORMAT_BY_EXT = new Map<string, VzFormatInfo>(
  VZ_ECOSYSTEM_FORMATS.map((f) => [f.extension.toLowerCase(), f])
);

/**
 * 6-Matrix Protection Model matching VZ Desk (`SharePolicy` + `SharePermissionsMatrix`):
 * 1. view            — Public/unlisted viewability (false if visibility is private/restricted or explicitly disabled)
 * 2. comments        — Commenting permission (viewer vs commenter/editor)
 * 3. edit            — Editing permission (unlistedCanEdit / editor)
 * 4. download        — Download permission (`!noDownload` / `allowDownload`)
 * 5. copy            — Copy/duplicate permission (`allowCopy`)
 * 6. createShortcuts — Create shortcut / reference permission (`allowShortcut`)
 */
export interface VzProtectionMatrix {
  view: boolean;
  comments: boolean;
  edit: boolean;
  download: boolean;
  copy: boolean;
  createShortcuts: boolean;
}

export type VzMatrixKey = keyof VzProtectionMatrix;

export interface VzGuardViolation {
  code:
    | 'matrix_no_view'
    | 'matrix_no_download'
    | 'matrix_no_copy'
    | 'matrix_no_shortcuts'
    | 'encrypted_comm_vault'
    | 'checksum_mismatch'
    | 'untrusted_shortcut_url'
    | 'unsafe_archive_structure';
  matrixKey?: VzMatrixKey;
  messageId: string;
  messageEn: string;
}

export interface VzPackageInspectionResult {
  isVzFile: boolean;
  isWrappedZip: boolean;
  fileName: string;
  innerFileName?: string;
  extension: string;
  format: VzFormatInfo | null;
  kind: 'vz-package-v2' | 'vz-shortcut-v1' | 'vz-legacy-json' | 'vz-wrapped-zip' | 'unknown';
  title?: string;
  ownerName?: string;
  sourceDocId?: string;
  sourceSubdomain?: string;
  visibility?: string;
  checksumVerified: boolean | null;
  remotePolicyVerified?: boolean;
  matrix: VzProtectionMatrix;
  allowedToUpload: boolean;
  violations: VzGuardViolation[];
}

export interface VzMirrorExtensionCompatibility {
  recommendZipWrap: boolean;
  strictHosts: Array<{ id: string; name: string }>;
  permissiveHosts: Array<{ id: string; name: string }>;
}

/**
 * Known public mirrors that restrict unfamiliar/custom binary extensions (like `.vzdoc`, `.vzsheet`)
 * or apply strict MIME/extension allowlists where `.vz*.zip` wrapping guarantees acceptance.
 */
const STRICT_EXTENSION_HOST_IDS = new Set<string>([
  'catbox',
  'litterbox',
  'pomf',
  'quax',
  'uguu',
  '0x0',
  'x0',
  'fileditch',
  'freeimage',
  'imgbb',
  'streamtape',
  'voesx',
  'vidaraso',
  'lulustream',
  'bysesx',
  'streamwish',
  'streamruby',
  'anonmp4',
  'mixdropag',
]);

export function extractVzExtension(fileName: string): string {
  const lower = String(fileName || '').trim().toLowerCase();
  if (!lower) return '';
  if (lower.endsWith('.vzdoc.json.zip')) return '.vzdoc.json.zip';
  if (lower.endsWith('.vzcite.json.zip')) return '.vzcite.json.zip';
  if (lower.endsWith('.vzdoc.json')) return '.vzdoc.json';
  if (lower.endsWith('.vzcite.json')) return '.vzcite.json';

  const wrappedMatch = lower.match(/(\.vz[a-z0-9]{1,16})\.zip$/i);
  if (wrappedMatch) return `${wrappedMatch[1]}.zip`;

  const vzMatch = lower.match(/(\.vz[a-z0-9]{1,16})$/i);
  if (vzMatch) return vzMatch[1];

  const dot = lower.lastIndexOf('.');
  return dot >= 0 ? lower.slice(dot) : '';
}

export function isVzEcosystemFileName(fileName: string): boolean {
  const lower = String(fileName || '').trim().toLowerCase();
  if (!lower) return false;
  if (lower.endsWith('.vzdoc.json') || lower.endsWith('.vzcite.json')) return true;
  if (/\.vz[a-z0-9]{1,16}$/i.test(lower)) return true;
  return false;
}

export function isWrappedVzZipFileName(fileName: string): boolean {
  const lower = String(fileName || '').trim().toLowerCase();
  if (!lower) return false;
  if (lower.endsWith('.vzdoc.json.zip') || lower.endsWith('.vzcite.json.zip')) return true;
  return /\.vz[a-z0-9]{1,16}\.zip$/i.test(lower);
}

export function getVzFormatInfo(fileNameOrExt: string): VzFormatInfo | null {
  const ext = extractVzExtension(fileNameOrExt).replace(/\.zip$/i, '');
  if (!ext) return null;
  const known = VZ_FORMAT_BY_EXT.get(ext);
  if (known) return known;
  if (/^\.vz[a-z0-9]{1,16}$/i.test(ext)) {
    const suffix = ext.slice(3);
    const label = suffix ? `VZ ${suffix.charAt(0).toUpperCase()}${suffix.slice(1)}` : 'VZ Package';
    return {
      extension: ext,
      appType: suffix || 'desk',
      appName: label,
      subdomain: 'desk.vz.gay',
      mimeType: `application/vnd.vzdesk.${suffix || 'package'}+zip`,
      kind: 'package-v2',
    };
  }
  return null;
}

export function isZipMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

export function isTrustedVzShortcutUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'vz.gay' || host.endsWith('.vz.gay');
  } catch {
    return false;
  }
}

function hasUnsafeZipPath(entryPath: string): boolean {
  if (!entryPath || entryPath.includes('\0')) return true;
  const normalized = entryPath.replace(/\\/g, '/');
  if (
    normalized.startsWith('/') ||
    normalized.startsWith('..') ||
    normalized.includes('../') ||
    normalized.includes('/..') ||
    /^[a-zA-Z]:/.test(normalized)
  ) {
    return true;
  }
  return false;
}

function safeJsonParse<T>(rawText: string): T | null {
  try {
    return JSON.parse(rawText, (key, value) => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return undefined;
      }
      return value;
    }) as T;
  } catch {
    return null;
  }
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function readBoolFlag(obj: Record<string, unknown> | null, keys: string[]): boolean | undefined {
  if (!obj) return undefined;
  for (const key of keys) {
    if (typeof obj[key] === 'boolean') return obj[key] as boolean;
  }
  return undefined;
}

/**
 * Extracts and normalizes the 6-matrix protection flags from any combination of
 * `manifest.json`, `content.json`, `.vzdesk` shortcut JSON, or VZ Desk remote policy response.
 * Uses fail-closed merging: if any metadata layer explicitly restricts a permission, the restriction wins.
 */
export function extractProtectionMatrixFromSources(
  sources: Array<Record<string, unknown> | null | undefined>
): {
  matrix: VzProtectionMatrix;
  visibility?: string;
  commEncrypted: boolean;
} {
  let view = true;
  let comments = false;
  let edit = false;
  let download = true;
  let copy = true;
  let createShortcuts = true;
  let visibility: string | undefined;
  let commEncrypted = false;

  const inspectLayer = (obj: Record<string, unknown> | null | undefined) => {
    if (!obj) return;

    if (obj.commEncrypted === true) commEncrypted = true;

    const vis = typeof obj.visibility === 'string' ? obj.visibility.trim().toLowerCase() : undefined;
    if (vis) {
      visibility = vis;
      if (vis === 'private' || vis === 'restricted') {
        view = false;
      }
    }

    const roleRaw =
      typeof obj.unlistedRole === 'string'
        ? obj.unlistedRole.trim().toLowerCase()
        : typeof obj.role === 'string'
          ? obj.role.trim().toLowerCase()
          : undefined;
    if (roleRaw === 'commenter') {
      comments = true;
    } else if (roleRaw === 'editor') {
      comments = true;
      edit = true;
    }

    if (obj.unlistedCanEdit === true) {
      edit = true;
      comments = true;
    }

    // Explicit matrix / permission flags
    const explicitView = readBoolFlag(obj, ['view', 'allowView', 'canView']);
    const explicitNoView = readBoolFlag(obj, ['noView', 'disallowView', 'blockView']);
    if (explicitView === false || explicitNoView === true) view = false;

    const explicitComments = readBoolFlag(obj, ['comments', 'allowComments', 'canComment', 'comment']);
    const explicitNoComments = readBoolFlag(obj, ['noComments', 'disallowComments']);
    if (explicitComments === true) comments = true;
    if (explicitComments === false || explicitNoComments === true) comments = false;

    const explicitEdit = readBoolFlag(obj, ['edit', 'allowEdit', 'canEdit']);
    const explicitNoEdit = readBoolFlag(obj, ['noEdit', 'disallowEdit']);
    if (explicitEdit === true) edit = true;
    if (explicitEdit === false || explicitNoEdit === true) edit = false;

    const explicitDownload = readBoolFlag(obj, ['download', 'allowDownload', 'canDownload']);
    const explicitNoDownload = readBoolFlag(obj, ['noDownload', 'disallowDownload', 'blockDownload']);
    if (explicitDownload === false || explicitNoDownload === true) download = false;

    const explicitCopy = readBoolFlag(obj, ['copy', 'allowCopy', 'canCopy', 'canCopyToPrivate']);
    const explicitNoCopy = readBoolFlag(obj, ['noCopy', 'disallowCopy', 'blockCopy']);
    if (explicitCopy === false || explicitNoCopy === true) copy = false;

    const explicitShortcut = readBoolFlag(obj, [
      'createShortcuts',
      'createShortcut',
      'allowShortcut',
      'allowShortcuts',
      'allowCreateShortcuts',
      'canCreateShortcut',
      'canAddShortcut',
      'shortcuts',
    ]);
    const explicitNoShortcut = readBoolFlag(obj, [
      'noShortcut',
      'noShortcuts',
      'disallowShortcut',
      'blockShortcut',
    ]);
    if (explicitShortcut === false || explicitNoShortcut === true) createShortcuts = false;

    // Recurse into standard VZ Desk nested containers
    inspectLayer(asRecord(obj.sharing));
    inspectLayer(asRecord(obj.permissions));
    inspectLayer(asRecord(obj.protectionMatrix));
    inspectLayer(asRecord(obj.accessMatrix));
    inspectLayer(asRecord(obj.securityPolicy));
    inspectLayer(asRecord(obj.payload));
  };

  for (const src of sources) {
    inspectLayer(src);
  }

  return {
    matrix: {
      view,
      comments,
      edit,
      download,
      copy,
      createShortcuts,
    },
    visibility,
    commEncrypted,
  };
}

/**
 * Evaluates a normalized 6-matrix protection object into guardrail violations.
 */
export function evaluateVzMatrixViolations(
  matrix: VzProtectionMatrix,
  opts?: { commEncrypted?: boolean }
): VzGuardViolation[] {
  const violations: VzGuardViolation[] = [];

  if (!matrix.view) {
    violations.push({
      code: 'matrix_no_view',
      matrixKey: 'view',
      messageId: 'Izin Lihat (View) dibatasi/privat — berkas internal ini tidak boleh disebarkan ke mirror publik.',
      messageEn: 'View permission is restricted/private — this file cannot be distributed to public mirrors.',
    });
  }

  if (!matrix.download) {
    violations.push({
      code: 'matrix_no_download',
      matrixKey: 'download',
      messageId: 'Mode Tanpa Unduh (No Download) aktif — unggahan ke mirror publik diblokir otomatis.',
      messageEn: 'No Download protection is active — uploading to public mirrors is blocked.',
    });
  }

  if (!matrix.copy) {
    violations.push({
      code: 'matrix_no_copy',
      matrixKey: 'copy',
      messageId: 'Izin Salin (Copy) dilarang oleh pemilik berkas — replikasi ke mirror eksternal diblokir.',
      messageEn: 'Copy permission is disabled by the file owner — external mirror replication is blocked.',
    });
  }

  if (!matrix.createShortcuts) {
    violations.push({
      code: 'matrix_no_shortcuts',
      matrixKey: 'createShortcuts',
      messageId: 'Izin Buat Pintasan (Create Shortcuts) dilarang — pembuatan tautan bundel eksternal diblokir.',
      messageEn: 'Create Shortcuts permission is disabled — creating external bundle links is blocked.',
    });
  }

  if (opts?.commEncrypted) {
    violations.push({
      code: 'encrypted_comm_vault',
      messageId: 'Berkas berisi brankas komunikasi terenkripsi VZ Desk yang dilarang diunggah ke mirror publik.',
      messageEn: 'File contains an encrypted VZ Desk communication vault that cannot be uploaded to public mirrors.',
    });
  }

  return violations;
}

/**
 * Merges a live remote 6-matrix policy (fetched via Cloudflare Service Binding `VZDESK_SERVICE`)
 * into an existing package inspection result using fail-closed rules.
 */
export function applyRemoteVzPolicyOverlay(
  inspection: VzPackageInspectionResult,
  remotePolicy: Record<string, unknown> | null | undefined
): VzPackageInspectionResult {
  if (!remotePolicy) return inspection;

  const extracted = extractProtectionMatrixFromSources([remotePolicy]);
  const mergedMatrix: VzProtectionMatrix = {
    view: inspection.matrix.view && extracted.matrix.view,
    comments: inspection.matrix.comments || extracted.matrix.comments,
    edit: inspection.matrix.edit || extracted.matrix.edit,
    download: inspection.matrix.download && extracted.matrix.download,
    copy: inspection.matrix.copy && extracted.matrix.copy,
    createShortcuts: inspection.matrix.createShortcuts && extracted.matrix.createShortcuts,
  };

  // Preserve non-matrix structural violations (checksum, unsafe archive, untrusted shortcut URL)
  const structuralViolations = inspection.violations.filter(
    (v) =>
      v.code === 'checksum_mismatch' ||
      v.code === 'untrusted_shortcut_url' ||
      v.code === 'unsafe_archive_structure'
  );
  const matrixViolations = evaluateVzMatrixViolations(mergedMatrix, {
    commEncrypted: extracted.commEncrypted,
  });
  const violations = [...structuralViolations, ...matrixViolations];

  return {
    ...inspection,
    visibility: extracted.visibility ?? inspection.visibility,
    remotePolicyVerified: true,
    matrix: mergedMatrix,
    violations,
    allowedToUpload: violations.length === 0,
  };
}

/**
 * Inspects any uploaded file buffer + filename to determine whether it is a VZ Desk `.vz*`
 * package, `.vzdesk` shortcut, legacy `.vzdoc.json`, or a `.zip` wrapping a `.vz*` file,
 * and evaluates its full 6-matrix protection rules.
 */
export async function inspectVzUploadBuffer(
  bytes: Uint8Array,
  fileName: string,
  depth = 0
): Promise<VzPackageInspectionResult> {
  const safeName = String(fileName || '').trim();
  const lower = safeName.toLowerCase();
  const isNamedVz = isVzEcosystemFileName(safeName);
  const isNamedWrappedZip = isWrappedVzZipFileName(safeName);
  const isGenericZip = lower.endsWith('.zip') && isZipMagicBytes(bytes);

  const defaultPass: VzPackageInspectionResult = {
    isVzFile: false,
    isWrappedZip: false,
    fileName: safeName,
    extension: extractVzExtension(safeName),
    format: null,
    kind: 'unknown',
    checksumVerified: null,
    matrix: {
      view: true,
      comments: false,
      edit: false,
      download: true,
      copy: true,
      createShortcuts: true,
    },
    allowedToUpload: true,
    violations: [],
  };

  if (!isNamedVz && !isNamedWrappedZip && !isGenericZip) {
    return defaultPass;
  }

  // Case 1: Outer `.zip` wrapper (either `.vz*.zip` or generic `.zip` that may conceal a `.vz*` file)
  if ((isNamedWrappedZip || isGenericZip) && depth === 0 && isZipMagicBytes(bytes)) {
    if (bytes.byteLength > MAX_VZ_CLIENT_INSPECT_BYTES) {
      // Too large to unzip in-memory safely; if explicitly named `.vz*.zip`, flag cleanly without crashing
      if (isNamedWrappedZip) {
        const format = getVzFormatInfo(safeName);
        return {
          ...defaultPass,
          isVzFile: true,
          isWrappedZip: true,
          extension: extractVzExtension(safeName),
          format,
          kind: 'vz-wrapped-zip',
        };
      }
      return defaultPass;
    }

    let outerEntries: Record<string, Uint8Array>;
    try {
      outerEntries = unzipSync(bytes);
    } catch {
      if (isNamedWrappedZip) {
        return {
          ...defaultPass,
          isVzFile: true,
          isWrappedZip: true,
          format: getVzFormatInfo(safeName),
          kind: 'vz-wrapped-zip',
          allowedToUpload: false,
          violations: [
            {
              code: 'unsafe_archive_structure',
              messageId: 'Arsip .vz*.zip rusak atau tidak dapat dibaca.',
              messageEn: 'The .vz*.zip archive is corrupted or unreadable.',
            },
          ],
        };
      }
      return defaultPass;
    }

    const entryNames = Object.keys(outerEntries);
    for (const entryName of entryNames) {
      if (hasUnsafeZipPath(entryName)) {
        if (isNamedWrappedZip) {
          return {
            ...defaultPass,
            isVzFile: true,
            isWrappedZip: true,
            format: getVzFormatInfo(safeName),
            kind: 'vz-wrapped-zip',
            allowedToUpload: false,
            violations: [
              {
                code: 'unsafe_archive_structure',
                messageId: 'Struktur arsip .vz*.zip tidak aman (path traversal terdeteksi).',
                messageEn: 'Unsafe path detected inside .vz*.zip archive.',
              },
            ],
          };
        }
        continue;
      }

      const base = entryName.split('/').pop() || entryName;
      if (isVzEcosystemFileName(base)) {
        const innerBytes = outerEntries[entryName];
        const innerResult = await inspectVzUploadBuffer(innerBytes, base, depth + 1);
        return {
          ...innerResult,
          isVzFile: true,
          isWrappedZip: true,
          fileName: safeName,
          innerFileName: base,
          extension: extractVzExtension(safeName),
        };
      }
    }

    // If generic `.zip` contains no `.vz*` files, treat as normal non-VZ zip
    if (!isNamedWrappedZip) {
      return defaultPass;
    }
  }

  const format = getVzFormatInfo(safeName);

  // Case 2: Open Package v2 ZIP container (`.vzdoc`, `.vzsheet`, `.vzcite`, etc.)
  if (isZipMagicBytes(bytes)) {
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(bytes);
    } catch {
      return {
        ...defaultPass,
        isVzFile: true,
        format,
        kind: 'vz-package-v2',
        allowedToUpload: false,
        violations: [
          {
            code: 'unsafe_archive_structure',
            messageId: 'Paket .vz* tidak dapat dibuka atau struktur ZIP rusak.',
            messageEn: 'Unable to open .vz* package: invalid ZIP structure.',
          },
        ],
      };
    }

    const entryKeys = Object.keys(entries);
    if (entryKeys.length > MAX_VZ_INSPECT_ZIP_ENTRIES) {
      return {
        ...defaultPass,
        isVzFile: true,
        format,
        kind: 'vz-package-v2',
        allowedToUpload: false,
        violations: [
          {
            code: 'unsafe_archive_structure',
            messageId: 'Paket .vz* melebihi batas jumlah entri arsip yang diizinkan.',
            messageEn: 'The .vz* package exceeds the maximum allowed archive entry count.',
          },
        ],
      };
    }

    for (const key of entryKeys) {
      if (hasUnsafeZipPath(key)) {
        return {
          ...defaultPass,
          isVzFile: true,
          format,
          kind: 'vz-package-v2',
          allowedToUpload: false,
          violations: [
            {
              code: 'unsafe_archive_structure',
              messageId: 'Entri path berbahaya terdeteksi di dalam paket .vz*.',
              messageEn: 'Unsafe path traversal entry detected inside .vz* package.',
            },
          ],
        };
      }
    }

    const decoder = new TextDecoder();
    const manifestBytes = entries['manifest.json'];
    const contentBytes = entries['content.json'];
    const violations: VzGuardViolation[] = [];

    if (
      (manifestBytes && manifestBytes.byteLength > MAX_VZ_INSPECT_JSON_BYTES) ||
      (contentBytes && contentBytes.byteLength > MAX_VZ_INSPECT_JSON_BYTES)
    ) {
      return {
        ...defaultPass,
        isVzFile: true,
        format,
        kind: 'vz-package-v2',
        allowedToUpload: false,
        violations: [
          {
            code: 'unsafe_archive_structure',
            messageId: 'Metadata JSON di dalam paket .vz* melampaui batas aman.',
            messageEn: 'JSON metadata inside .vz* package exceeds safe size limits.',
          },
        ],
      };
    }

    const manifestJson = manifestBytes
      ? safeJsonParse<Record<string, unknown>>(decoder.decode(manifestBytes))
      : null;
    const contentJson = contentBytes
      ? safeJsonParse<Record<string, unknown>>(decoder.decode(contentBytes))
      : null;

    let checksumVerified: boolean | null = null;
    if (manifestJson && typeof manifestJson.contentSha256 === 'string' && contentBytes) {
      const expected = manifestJson.contentSha256.trim().toLowerCase();
      if (/^[a-f0-9]{64}$/.test(expected)) {
        const actual = await computeSha256Hex(contentBytes);
        checksumVerified = actual === expected;
        if (!checksumVerified) {
          violations.push({
            code: 'checksum_mismatch',
            messageId: 'Verifikasi integritas SHA-256 paket .vz* gagal — berkas kemungkinan telah dimodifikasi.',
            messageEn: 'SHA-256 integrity verification failed — the .vz* package may have been tampered with.',
          });
        }
      }
    }

    const extracted = extractProtectionMatrixFromSources([manifestJson, contentJson]);
    violations.push(
      ...evaluateVzMatrixViolations(extracted.matrix, { commEncrypted: extracted.commEncrypted })
    );

    const title =
      (typeof manifestJson?.title === 'string' && manifestJson.title.trim()) ||
      (typeof contentJson?.title === 'string' && contentJson.title.trim()) ||
      undefined;
    const ownerName =
      (typeof manifestJson?.ownerName === 'string' && manifestJson.ownerName.trim()) ||
      (typeof contentJson?.ownerName === 'string' && contentJson.ownerName.trim()) ||
      undefined;
    const sourceDocId =
      (typeof manifestJson?.sourceDocId === 'string' && manifestJson.sourceDocId.trim()) ||
      (typeof manifestJson?.docId === 'string' && manifestJson.docId.trim()) ||
      (typeof contentJson?.id === 'string' && contentJson.id.trim()) ||
      undefined;
    const sourceSubdomain =
      (typeof manifestJson?.subdomain === 'string' && manifestJson.subdomain.trim()) ||
      format?.subdomain;

    return {
      isVzFile: true,
      isWrappedZip: false,
      fileName: safeName,
      extension: extractVzExtension(safeName),
      format,
      kind: 'vz-package-v2',
      title,
      ownerName,
      sourceDocId,
      sourceSubdomain,
      visibility: extracted.visibility,
      checksumVerified,
      matrix: extracted.matrix,
      allowedToUpload: violations.length === 0,
      violations,
    };
  }

  // Case 3: JSON-based `.vzdesk` shortcut or legacy `.vzdoc.json` / `.vzcite.json`
  const text = new TextDecoder().decode(bytes.subarray(0, Math.min(bytes.byteLength, MAX_VZ_INSPECT_JSON_BYTES)));
  const parsedJson = safeJsonParse<Record<string, unknown>>(text.trim());

  if (parsedJson) {
    const isShortcut =
      lower.endsWith('.vzdesk') ||
      parsedJson.schema === VZ_SHORTCUT_SCHEMA ||
      parsedJson.kind === 'cloud_shortcut';

    const violations: VzGuardViolation[] = [];

    if (isShortcut) {
      const targetUrl = typeof parsedJson.url === 'string' ? parsedJson.url.trim() : '';
      if (targetUrl && !isTrustedVzShortcutUrl(targetUrl)) {
        violations.push({
          code: 'untrusted_shortcut_url',
          messageId: 'Pintasan .vzdesk ditolak: tautan sumber wajib menggunakan HTTPS pada domain *.vz.gay.',
          messageEn: 'Rejected .vzdesk shortcut: source URL must use HTTPS on a *.vz.gay domain.',
        });
      }
    }

    const extracted = extractProtectionMatrixFromSources([parsedJson]);
    violations.push(
      ...evaluateVzMatrixViolations(extracted.matrix, { commEncrypted: extracted.commEncrypted })
    );

    const nativeExt =
      typeof parsedJson.nativeExtension === 'string' && /^\.vz[a-z0-9]+$/i.test(parsedJson.nativeExtension)
        ? parsedJson.nativeExtension.toLowerCase()
        : undefined;
    const resolvedFormat = (nativeExt ? getVzFormatInfo(nativeExt) : null) || format;

    return {
      isVzFile: true,
      isWrappedZip: false,
      fileName: safeName,
      extension: extractVzExtension(safeName),
      format: resolvedFormat,
      kind: isShortcut ? 'vz-shortcut-v1' : 'vz-legacy-json',
      title: typeof parsedJson.title === 'string' ? parsedJson.title.trim() : undefined,
      ownerName: typeof parsedJson.ownerName === 'string' ? parsedJson.ownerName.trim() : undefined,
      sourceDocId:
        (typeof parsedJson.docId === 'string' && parsedJson.docId.trim()) ||
        (typeof parsedJson.sourceDocId === 'string' && parsedJson.sourceDocId.trim()) ||
        undefined,
      sourceSubdomain:
        (typeof parsedJson.subdomain === 'string' && parsedJson.subdomain.trim()) ||
        resolvedFormat?.subdomain,
      visibility: extracted.visibility,
      checksumVerified: null,
      matrix: extracted.matrix,
      allowedToUpload: violations.length === 0,
      violations,
    };
  }

  // Fallback: unrecognized non-ZIP/non-JSON `.vz*` text payload
  return {
    ...defaultPass,
    isVzFile: true,
    format,
    kind: 'vz-legacy-json',
  };
}

/**
 * Checks whether any currently selected mirror host restricts unfamiliar `.vz*` extensions,
 * and recommends automatically wrapping the file as `.vz*.zip`.
 */
export function analyzeVzMirrorExtensionCompatibility(
  hostIds: string[]
): VzMirrorExtensionCompatibility {
  const strictHosts: Array<{ id: string; name: string }> = [];
  const permissiveHosts: Array<{ id: string; name: string }> = [];

  for (const id of hostIds) {
    const host = HOST_MAP[id];
    const entry = { id, name: host?.name ?? id };
    if (
      STRICT_EXTENSION_HOST_IDS.has(id) ||
      host?.category === 'image' ||
      host?.category === 'video'
    ) {
      strictHosts.push(entry);
    } else {
      permissiveHosts.push(entry);
    }
  }

  return {
    recommendZipWrap: strictHosts.length > 0,
    strictHosts,
    permissiveHosts,
  };
}

/**
 * Wraps a `.vz*` file inside a standard `.zip` archive named `<original>.zip`
 * (e.g. `laporan.vzdoc` -> `laporan.vzdoc.zip`) so strict public mirrors accept it
 * while preserving the exact `.vz*` package payload byte-for-byte.
 */
export function wrapVzFileAsZip(
  bytes: Uint8Array,
  originalFileName: string
): { fileName: string; mimeType: string; bytes: Uint8Array } {
  const cleanName = String(originalFileName || 'berkas.vzdoc')
    .replace(/[\0/\\]/g, '_')
    .trim();

  if (cleanName.toLowerCase().endsWith('.zip')) {
    return {
      fileName: cleanName,
      mimeType: 'application/zip',
      bytes,
    };
  }

  // Already-ZIP `.vz*` v2 containers use level 0 (STORE) for instant zero-CPU wrapping;
  // text/JSON `.vzdesk` & `.vzdoc.json` files use DEFLATE level 6.
  const compressionLevel = isZipMagicBytes(bytes) ? 0 : 6;
  const wrappedBytes = zipSync({
    [cleanName]: [bytes, { level: compressionLevel }],
  });

  return {
    fileName: `${cleanName}.zip`,
    mimeType: 'application/zip',
    bytes: wrappedBytes,
  };
}

/**
 * Generates an authentic VZ Desk Open Package v2 `.vz*` archive with configurable
 * 6-matrix protection metadata and valid SHA-256 checksum (for tests & verification).
 */
export async function createVzPackageBytes(options: {
  fileName?: string;
  extension?: string;
  appType?: string;
  title?: string;
  ownerName?: string;
  sourceDocId?: string;
  visibility?: 'private' | 'restricted' | 'unlisted' | 'published';
  unlistedRole?: 'viewer' | 'commenter' | 'editor';
  unlistedCanEdit?: boolean;
  permissions?: {
    allowDownload?: boolean;
    allowCopy?: boolean;
    allowShortcut?: boolean;
  };
  commEncrypted?: boolean;
  contentText?: string;
}): Promise<{ fileName: string; bytes: Uint8Array; sha256: string }> {
  const extension = options.extension || '.vzdoc';
  const appType = options.appType || 'docs';
  const title = options.title || 'Dokumen VZ Desk';
  const ownerName = options.ownerName || 'Pengguna VZ Desk';
  const format = getVzFormatInfo(extension);
  const now = new Date().toISOString();

  const sharing = {
    visibility: options.visibility ?? 'unlisted',
    unlistedRole: options.unlistedRole ?? 'viewer',
    unlistedCanEdit: options.unlistedCanEdit ?? false,
    permissions: {
      allowDownload: options.permissions?.allowDownload ?? true,
      allowCopy: options.permissions?.allowCopy ?? true,
      allowShortcut: options.permissions?.allowShortcut ?? true,
    },
  };

  const contentObj = {
    schema: VZ_PACKAGE_SCHEMA,
    schemaVersion: '2.0.0',
    id: options.sourceDocId,
    type: appType,
    title,
    ownerName,
    sharing,
    commEncrypted: options.commEncrypted ?? false,
    payload: {
      docContent: options.contentText ?? 'Isi dokumen ekosistem VZ Desk.',
    },
  };

  const encoder = new TextEncoder();
  const contentBytes = encoder.encode(JSON.stringify(contentObj, null, 2));
  const sha256 = await computeSha256Hex(contentBytes);

  const manifestObj = {
    schema: VZ_PACKAGE_SCHEMA,
    schemaVersion: '2.0.0',
    appId: `desk-${appType}`,
    appType,
    extension,
    mimeType: format?.mimeType || 'application/vnd.vzdesk.doc+zip',
    subdomain: format?.subdomain || 'docs.vz.gay',
    sourceDocId: options.sourceDocId,
    ownerName,
    title,
    folder: 'VZ Desk',
    version: 1,
    contentSha256: sha256,
    sharing,
    createdAt: now,
    updatedAt: now,
    exportedAt: now,
    embeddedAssets: [],
  };

  const manifestBytes = encoder.encode(JSON.stringify(manifestObj, null, 2));
  const mimeBytes = encoder.encode(manifestObj.mimeType);

  const bytes = zipSync({
    mimetype: [mimeBytes, { level: 0 }],
    'manifest.json': [manifestBytes, { level: 6 }],
    'content.json': [contentBytes, { level: 6 }],
  });

  const fileName = options.fileName || `dokumen-vz${extension}`;
  return { fileName, bytes, sha256 };
}
