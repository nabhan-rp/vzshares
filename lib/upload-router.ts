import { HOST_MAP, type MirrorHost } from './hosts-registry';

/**
 * Pure Upload Routing, Dynamic Mirror Size Limit & Adaptive Device Chunking Engine.
 *
 * Design constraints calibrated to Cloudflare Workers / R2 / Containers & VZ Convert lessons:
 * - Cloudflare Worker safe single-request body & 128 MB isolate RAM ceiling: 10 MiB
 *   (Next.js + OpenNext runtime uses ~45–55 MB; keeping direct passthrough <= 10 MiB prevents
 *   Error 1102 OOM kills on 25+ MB multi-mirror uploads and routes larger files through
 *   direct-browser CORS + chunked R2 transit -> Hybrid Container fan-out, matching VZ Convert).
 * - Cloudflare R2 multipart part size:
 *   - R2 minimum part size (except last part): 5 MiB (5,242,880 bytes)
 *   - Desktop default chunk size: 10 MiB (tuned per VZ Convert production timeout feedback,
 *     avoiding 20–25 MiB chunk timeouts on slower networks while staying well under R2's 10,000 parts cap:
 *     5 GiB / 10 MiB = 512 parts; 5 GiB / 5 MiB = 1,024 parts).
 *   - Low-end / mobile / tight-storage chunk size: 5 MiB zero-copy Blob.slice().
 * - R2 transit single-file cap: 5 GiB (5,120 MB) for server-relayed/R2-staged files.
 * - Browser-direct CORS hosts (e.g. VZ Files / VikingFile presigned multipart, Gofile,
 *   Pixeldrain, Buzzheavier, Filebin) bypass Cloudflare Worker & R2 completely -> 0 extra hops,
 *   0 R2 storage cost, and unlock > 5 GB / Unlimited transfers when all selected mirrors support it!
 */

export const DIRECT_WORKER_MAX_BYTES = 10 * 1024 * 1024; // 10 MiB (128 MB Worker RAM safe ceiling)
export const R2_TRANSIT_MAX_MB = 5 * 1024; // 5 GiB = 5,120 MB
export const R2_TRANSIT_MAX_BYTES = R2_TRANSIT_MAX_MB * 1024 * 1024;
export const UNLIMITED_THRESHOLD_MB = 1024 * 100; // >= 100 GB treated as Unlimited in catalog

export const MIN_R2_PART_BYTES = 5 * 1024 * 1024; // 5 MiB R2 strict minimum part size
export const DESKTOP_CHUNK_BYTES = 10 * 1024 * 1024; // 10 MiB timeout-safe default (per VZ Convert tuning)
export const LOW_END_CHUNK_BYTES = 5 * 1024 * 1024; // 5 MiB for RAM <= 4 GB, mobile, or tight storage
export const MAX_R2_UPLOAD_PARTS = 10_000; // Cloudflare R2 published part limit

export interface AdaptiveDeviceHints {
  deviceMemoryGb?: number | null;
  hardwareConcurrency?: number | null;
  viewportWidth?: number | null;
  userAgent?: string | null;
  storageAvailableBytes?: number | null;
}

export interface AdaptiveUploadProfile {
  tier: 'low_end_mobile' | 'standard_desktop';
  reason: 'low_memory' | 'mobile_viewport' | 'mobile_low_cpu' | 'low_storage' | 'desktop_standard';
  chunkSizeBytes: number;
  maxConcurrentParts: number;
  lowStorageHeadroom: boolean;
}

export interface EffectiveUploadLimit {
  selectedCount: number;
  liveSelectedCount: number;
  /** Effective max size in MB (`null` means truly Unlimited via direct-browser mirrors). */
  maxMB: number | null;
  /** Effective max size in bytes (`null` means Unlimited). */
  maxBytes: number | null;
  maxLabel: string;
  isUnlimited: boolean;
  /** True when all selected mirrors support direct-browser CORS and bypass the 5 GB transit cap. */
  allDirectBrowser: boolean;
  /** The host imposing the smallest limit (or null if capped by platform transit ceiling / unlimited). */
  limitingHost: { id: string; name: string; maxSizeMB: number; maxSizeLabel: string } | null;
  /** True if capped specifically at 5 GB because at least one selected host needs transit staging. */
  cappedByTransitCeiling: boolean;
}

export type UploadRouteStrategy =
  | 'direct_browser' // All selected mirrors uploaded directly from browser (0 Worker/R2 hop, >5GB ok)
  | 'direct_server' // <= 10 MiB -> direct Worker/server fan-out, ZERO R2 transit
  | 'r2_multipart_transit' // > 10 MiB -> adaptive chunked R2 transit -> Hybrid Container fan-out -> immediate purge
  | 'hybrid_split'; // > 10 MiB -> CORS-capable mirrors go browser-direct while remaining mirrors use R2 transit

export interface UploadExecutionPlan {
  allowed: boolean;
  exceedsLimit: boolean;
  limit: EffectiveUploadLimit;
  strategy: UploadRouteStrategy;
  usesR2Transit: boolean;
  directBrowserHostIds: string[];
  serverRelayHostIds: string[];
  incompatibleHosts: Array<{ id: string; name: string; maxSizeMB: number; maxSizeLabel: string }>;
  compatibleHostIds: string[];
  deviceProfile: AdaptiveUploadProfile;
  chunkSizeBytes: number;
  estimatedParts: number;
  errorMessage?: string;
}

export function formatCapacityMB(mb: number | null): string {
  if (mb === null || mb >= UNLIMITED_THRESHOLD_MB) return 'Tanpa batas';
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
  }
  return `${Math.round(mb)} MB`;
}

/**
 * Clamps any client-requested multipart chunk size into the safe [5 MiB, 10 MiB] range
 * to satisfy Cloudflare R2's 5 MiB minimum part size while preventing Worker/Container timeouts.
 */
export function clampTransitChunkBytes(rawBytes: unknown): number {
  const n = typeof rawBytes === 'number' ? rawBytes : Number(rawBytes);
  if (!Number.isFinite(n) || n <= 0) return DESKTOP_CHUNK_BYTES;
  return Math.max(MIN_R2_PART_BYTES, Math.min(DESKTOP_CHUNK_BYTES, Math.floor(n)));
}

/**
 * Resolves memory-, CPU-, viewport-, and storage-safe chunk sizing for browser uploads.
 */
export function resolveAdaptiveUploadProfile(
  hints?: AdaptiveDeviceHints,
  fileSizeBytes = 0
): AdaptiveUploadProfile {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { deviceMemory?: number })
      : undefined;
  const win = typeof window !== 'undefined' ? window : undefined;

  const deviceMemoryGb =
    hints && 'deviceMemoryGb' in hints
      ? hints.deviceMemoryGb
      : typeof nav?.deviceMemory === 'number'
        ? nav.deviceMemory
        : null;

  const hardwareConcurrency =
    hints && 'hardwareConcurrency' in hints
      ? hints.hardwareConcurrency
      : typeof nav?.hardwareConcurrency === 'number'
        ? nav.hardwareConcurrency
        : null;

  const viewportWidth =
    hints && 'viewportWidth' in hints
      ? hints.viewportWidth
      : typeof win?.innerWidth === 'number'
        ? win.innerWidth
        : null;

  const userAgent =
    hints && 'userAgent' in hints
      ? hints.userAgent || ''
      : typeof nav?.userAgent === 'string'
        ? nav.userAgent
        : '';

  const storageAvailableBytes =
    hints && 'storageAvailableBytes' in hints ? hints.storageAvailableBytes : null;

  const isMobileUa = /Android|iPhone|iPad|iPod|Mobile|webOS/i.test(userAgent);
  const lowStorageHeadroom =
    typeof storageAvailableBytes === 'number' &&
    Number.isFinite(storageAvailableBytes) &&
    storageAvailableBytes > 0 &&
    (storageAvailableBytes < 256 * 1024 * 1024 ||
      (fileSizeBytes > 0 && storageAvailableBytes < fileSizeBytes * 0.5));

  if (typeof deviceMemoryGb === 'number' && Number.isFinite(deviceMemoryGb) && deviceMemoryGb <= 4) {
    return {
      tier: 'low_end_mobile',
      reason: 'low_memory',
      chunkSizeBytes: LOW_END_CHUNK_BYTES,
      maxConcurrentParts: 1,
      lowStorageHeadroom,
    };
  }

  if (typeof viewportWidth === 'number' && Number.isFinite(viewportWidth) && viewportWidth > 0 && viewportWidth < 768) {
    return {
      tier: 'low_end_mobile',
      reason: 'mobile_viewport',
      chunkSizeBytes: LOW_END_CHUNK_BYTES,
      maxConcurrentParts: 1,
      lowStorageHeadroom,
    };
  }

  if (
    isMobileUa &&
    (hardwareConcurrency == null || (Number.isFinite(hardwareConcurrency) && hardwareConcurrency <= 4))
  ) {
    return {
      tier: 'low_end_mobile',
      reason: 'mobile_low_cpu',
      chunkSizeBytes: LOW_END_CHUNK_BYTES,
      maxConcurrentParts: 1,
      lowStorageHeadroom,
    };
  }

  if (lowStorageHeadroom) {
    return {
      tier: 'low_end_mobile',
      reason: 'low_storage',
      chunkSizeBytes: LOW_END_CHUNK_BYTES,
      maxConcurrentParts: 1,
      lowStorageHeadroom: true,
    };
  }

  return {
    tier: 'standard_desktop',
    reason: 'desktop_standard',
    chunkSizeBytes: DESKTOP_CHUNK_BYTES,
    maxConcurrentParts: 2,
    lowStorageHeadroom: false,
  };
}

/**
 * Computes the dynamic per-file upload size limit from the currently checked mirrors.
 *
 * Rules (confirmed by user):
 * 1. Effective limit ALWAYS matches the smallest checked mirror's capacity.
 * 2. If ALL selected mirrors support direct browser-to-mirror upload (0 Worker / 0 R2 hop),
 *    there is NO 5 GB transit cap: > 5 GB (e.g. 10 GB, 20 GB) or Unlimited is allowed directly!
 * 3. If at least one selected mirror requires server/R2 transit for large files, the effective
 *    limit is capped at 5 GB (5,120 MB) unless a selected mirror has an even smaller limit.
 */
export function computeEffectiveUploadLimit(
  selectedHostIds: string[],
  hostLookup: Record<string, MirrorHost> = HOST_MAP
): EffectiveUploadLimit {
  const uniqueHosts = Array.from(new Set(selectedHostIds))
    .map((id) => hostLookup[id])
    .filter((h): h is MirrorHost => Boolean(h));

  if (uniqueHosts.length === 0) {
    return {
      selectedCount: 0,
      liveSelectedCount: 0,
      maxMB: R2_TRANSIT_MAX_MB,
      maxBytes: R2_TRANSIT_MAX_BYTES,
      maxLabel: formatCapacityMB(R2_TRANSIT_MAX_MB),
      isUnlimited: false,
      allDirectBrowser: false,
      limitingHost: null,
      cappedByTransitCeiling: false,
    };
  }

  const liveSelectedCount = uniqueHosts.filter((h) => h.liveConnector).length;
  const allDirectBrowser = uniqueHosts.every((h) => h.directBrowserCors);

  let smallestHost = uniqueHosts[0];
  for (const h of uniqueHosts) {
    if (h.maxSizeMB < smallestHost.maxSizeMB) {
      smallestHost = h;
    }
  }

  const smallestIsUnlimited = smallestHost.maxSizeMB >= UNLIMITED_THRESHOLD_MB;

  if (allDirectBrowser) {
    if (smallestIsUnlimited) {
      return {
        selectedCount: uniqueHosts.length,
        liveSelectedCount,
        maxMB: null,
        maxBytes: null,
        maxLabel: 'Tanpa batas',
        isUnlimited: true,
        allDirectBrowser: true,
        limitingHost: null,
        cappedByTransitCeiling: false,
      };
    }

    return {
      selectedCount: uniqueHosts.length,
      liveSelectedCount,
      maxMB: smallestHost.maxSizeMB,
      maxBytes: smallestHost.maxSizeMB * 1024 * 1024,
      maxLabel: formatCapacityMB(smallestHost.maxSizeMB),
      isUnlimited: false,
      allDirectBrowser: true,
      limitingHost: {
        id: smallestHost.id,
        name: smallestHost.name,
        maxSizeMB: smallestHost.maxSizeMB,
        maxSizeLabel: smallestHost.maxSizeLabel,
      },
      cappedByTransitCeiling: false,
    };
  }

  // At least one selected host needs server relay / transit staging for large files
  if (smallestHost.maxSizeMB > R2_TRANSIT_MAX_MB) {
    return {
      selectedCount: uniqueHosts.length,
      liveSelectedCount,
      maxMB: R2_TRANSIT_MAX_MB,
      maxBytes: R2_TRANSIT_MAX_BYTES,
      maxLabel: formatCapacityMB(R2_TRANSIT_MAX_MB),
      isUnlimited: false,
      allDirectBrowser: false,
      limitingHost: null,
      cappedByTransitCeiling: true,
    };
  }

  return {
    selectedCount: uniqueHosts.length,
    liveSelectedCount,
    maxMB: smallestHost.maxSizeMB,
    maxBytes: smallestHost.maxSizeMB * 1024 * 1024,
    maxLabel: formatCapacityMB(smallestHost.maxSizeMB),
    isUnlimited: false,
    allDirectBrowser: false,
    limitingHost: {
      id: smallestHost.id,
      name: smallestHost.name,
      maxSizeMB: smallestHost.maxSizeMB,
      maxSizeLabel: smallestHost.maxSizeLabel,
    },
    cappedByTransitCeiling: false,
  };
}

/**
 * Decides the optimal zero-hop direct vs adaptive chunked transit execution plan.
 */
export function planUploadExecution(params: {
  fileSizeBytes: number;
  selectedHostIds: string[];
  deviceHints?: AdaptiveDeviceHints;
  hostLookup?: Record<string, MirrorHost>;
}): UploadExecutionPlan {
  const lookup = params.hostLookup ?? HOST_MAP;
  const uniqueIds = Array.from(new Set(params.selectedHostIds)).filter((id) => Boolean(lookup[id]));
  const hosts = uniqueIds.map((id) => lookup[id]);
  const limit = computeEffectiveUploadLimit(uniqueIds, lookup);
  const deviceProfile = resolveAdaptiveUploadProfile(params.deviceHints, params.fileSizeBytes);

  const fileSizeMB = params.fileSizeBytes / (1024 * 1024);

  const incompatibleHosts = hosts
    .filter((h) => {
      const hostMaxMB = h.directBrowserCors
        ? h.maxSizeMB
        : Math.min(h.maxSizeMB, R2_TRANSIT_MAX_MB);
      return hostMaxMB < UNLIMITED_THRESHOLD_MB && fileSizeMB > hostMaxMB;
    })
    .map((h) => ({
      id: h.id,
      name: h.name,
      maxSizeMB: h.directBrowserCors ? h.maxSizeMB : Math.min(h.maxSizeMB, R2_TRANSIT_MAX_MB),
      maxSizeLabel: h.directBrowserCors
        ? h.maxSizeLabel
        : formatCapacityMB(Math.min(h.maxSizeMB, R2_TRANSIT_MAX_MB)),
    }));

  const incompatibleSet = new Set(incompatibleHosts.map((h) => h.id));
  const compatibleHostIds = uniqueIds.filter((id) => !incompatibleSet.has(id));

  const exceedsLimit =
    params.fileSizeBytes > 0 &&
    limit.maxBytes !== null &&
    params.fileSizeBytes > limit.maxBytes;

  const directBrowserHostIds = hosts.filter((h) => h.directBrowserCors).map((h) => h.id);
  const serverRelayHostIds = hosts.filter((h) => !h.directBrowserCors).map((h) => h.id);

  let strategy: UploadRouteStrategy;
  let usesR2Transit = false;

  if (params.fileSizeBytes <= DIRECT_WORKER_MAX_BYTES) {
    // Small/medium files (<= 40 MiB): NEVER touch R2!
    // If all mirrors are direct-browser and only 1 mirror selected, browser can shoot directly;
    // otherwise direct Worker/server parallel fan-out finishes in 1 single hop with 0 R2 cost.
    if (hosts.length === 1 && directBrowserHostIds.length === 1) {
      strategy = 'direct_browser';
    } else {
      strategy = 'direct_server';
    }
    usesR2Transit = false;
  } else {
    // Large files (> 40 MiB):
    // 1. If ALL selected mirrors support browser-direct CORS -> direct_browser (0 R2, >5GB ok!)
    // 2. If SOME support browser-direct and SOME need server relay -> hybrid_split (skip R2 for CORS hosts!)
    // 3. If NONE support browser-direct -> r2_multipart_transit (adaptive 5/10 MiB chunks -> R2 -> fan-out -> purge)
    if (serverRelayHostIds.length === 0 && directBrowserHostIds.length > 0) {
      strategy = 'direct_browser';
      usesR2Transit = false;
    } else if (directBrowserHostIds.length > 0 && serverRelayHostIds.length > 0) {
      strategy = 'hybrid_split';
      usesR2Transit = true;
    } else {
      strategy = 'r2_multipart_transit';
      usesR2Transit = true;
    }
  }

  const chunkSizeBytes = clampTransitChunkBytes(deviceProfile.chunkSizeBytes);
  const estimatedParts =
    usesR2Transit && params.fileSizeBytes > 0
      ? Math.min(MAX_R2_UPLOAD_PARTS, Math.max(1, Math.ceil(params.fileSizeBytes / chunkSizeBytes)))
      : 1;

  const allowed = uniqueIds.length > 0 && !exceedsLimit;
  const errorMessage = exceedsLimit
    ? limit.limitingHost
      ? `Ukuran berkas melebihi batas ${limit.maxLabel} dari ${limit.limitingHost.name}. Lepas centang mirror berkapasitas kecil untuk melanjutkan.`
      : `Ukuran berkas melebihi batas unggahan ${limit.maxLabel} untuk pilihan mirror saat ini.`
    : undefined;

  return {
    allowed,
    exceedsLimit,
    limit,
    strategy,
    usesR2Transit,
    directBrowserHostIds,
    serverRelayHostIds,
    incompatibleHosts,
    compatibleHostIds,
    deviceProfile,
    chunkSizeBytes,
    estimatedParts,
    errorMessage,
  };
}
