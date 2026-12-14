/**
 * Real-time per-host & aggregate upload transfer telemetry helpers for VZ Shares.
 *
 * Tracks bytes uploaded, remaining bytes, instantaneous/smoothed transfer speed (B/s, KB/s, MB/s),
 * estimated time remaining (ETA), active mirror host names, and multipart chunk progress
 * across all upload routes (Browser Direct, Direct Server Relay, and Chunked R2 Transit).
 */

import { formatBytes } from './shares-core';

export type HostTransferRoute = 'direct_browser' | 'direct_server' | 'r2_multipart_transit';

export type HostTransferStatus =
  | 'queued'
  | 'uploading'
  | 'distributing'
  | 'fallback_relay'
  | 'completed'
  | 'failed';

export interface HostUploadTelemetry {
  hostId: string;
  hostName: string;
  route: HostTransferRoute;
  status: HostTransferStatus;
  loadedBytes: number;
  totalBytes: number;
  remainingBytes: number;
  percent: number;
  bytesPerSecond: number | null;
  etaSeconds: number | null;
  partIndex?: number;
  totalParts?: number;
  startedAtMs?: number;
  lastSampleAtMs?: number;
  lastSampleBytes?: number;
  latencyMs?: number;
  url?: string;
  error?: string;
}

export interface UploadTransferSnapshot {
  totalBytes: number;
  loadedBytes: number;
  remainingBytes: number;
  percent: number;
  bytesPerSecond: number | null;
  etaSeconds: number | null;
  activeHostNames: string[];
  distributingHostNames: string[];
  completedCount: number;
  failedCount: number;
  totalHostCount: number;
  hosts: HostUploadTelemetry[];
}

export interface SpeedEtaComputation {
  loadedBytes: number;
  totalBytes: number;
  remainingBytes: number;
  percent: number;
  bytesPerSecond: number | null;
  etaSeconds: number | null;
}

/**
 * Computes smoothed transfer speed (EMA) and ETA from byte deltas and elapsed duration.
 */
export function computeSpeedAndEta(params: {
  loadedBytes: number;
  totalBytes: number;
  elapsedMs: number;
  deltaBytes?: number;
  deltaMs?: number;
  previousBps?: number | null;
}): SpeedEtaComputation {
  const safeTotal = Math.max(0, Math.round(params.totalBytes || 0));
  const safeLoaded = Math.max(0, Math.min(safeTotal > 0 ? safeTotal : Number.MAX_SAFE_INTEGER, Math.round(params.loadedBytes || 0)));
  const remainingBytes = Math.max(0, safeTotal - safeLoaded);
  const percent =
    safeTotal > 0 ? Math.max(0, Math.min(100, Math.round((safeLoaded / safeTotal) * 100))) : 0;

  let instantBps: number | null = null;
  if (
    typeof params.deltaBytes === 'number' &&
    typeof params.deltaMs === 'number' &&
    params.deltaBytes > 0 &&
    params.deltaMs >= 120
  ) {
    instantBps = (params.deltaBytes / params.deltaMs) * 1000;
  } else if (safeLoaded > 0 && params.elapsedMs >= 120) {
    instantBps = (safeLoaded / params.elapsedMs) * 1000;
  }

  let bytesPerSecond: number | null = null;
  if (instantBps !== null && Number.isFinite(instantBps) && instantBps > 0) {
    if (
      typeof params.previousBps === 'number' &&
      Number.isFinite(params.previousBps) &&
      params.previousBps > 0
    ) {
      // Smooth with 35% instant / 65% prior to prevent noisy spikes
      bytesPerSecond = Math.round(params.previousBps * 0.65 + instantBps * 0.35);
    } else {
      bytesPerSecond = Math.round(instantBps);
    }
  } else if (
    typeof params.previousBps === 'number' &&
    Number.isFinite(params.previousBps) &&
    params.previousBps > 0
  ) {
    bytesPerSecond = Math.round(params.previousBps);
  }

  let etaSeconds: number | null = null;
  if (remainingBytes === 0 && safeTotal > 0) {
    etaSeconds = 0;
  } else if (bytesPerSecond && bytesPerSecond > 0) {
    etaSeconds = Math.max(1, Math.ceil(remainingBytes / bytesPerSecond));
  }

  return {
    loadedBytes: safeLoaded,
    totalBytes: safeTotal,
    remainingBytes,
    percent,
    bytesPerSecond,
    etaSeconds,
  };
}

/**
 * Formats transfer throughput into clean human-readable speed units (`B/s`, `KB/s`, `MB/s`, `GB/s`).
 */
export function formatTransferSpeed(bytesPerSecond: number | null | undefined): string {
  if (!bytesPerSecond || !Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) {
    return '—';
  }
  const units = ['B/s', 'KB/s', 'MB/s', 'GB/s'];
  let val = bytesPerSecond;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  const decimals = idx === 0 ? 0 : val >= 100 ? 0 : val >= 10 ? 1 : 2;
  return `${val.toFixed(decimals)} ${units[idx]}`;
}

/**
 * Formats estimated remaining seconds into Indonesian or English compact duration labels.
 */
export function formatEtaDuration(
  etaSeconds: number | null | undefined,
  locale: 'id' | 'en' = 'id'
): string {
  if (etaSeconds === null || etaSeconds === undefined || !Number.isFinite(etaSeconds) || etaSeconds < 0) {
    return locale === 'id' ? 'Menghitung...' : 'Calculating...';
  }
  const rounded = Math.round(etaSeconds);
  if (rounded <= 0) {
    return locale === 'id' ? 'Selesai' : 'Done';
  }
  if (rounded < 60) {
    return locale === 'id' ? `~${rounded} dtk` : `~${rounded}s`;
  }
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins < 60) {
    if (secs === 0) return locale === 'id' ? `~${mins} mnt` : `~${mins}m`;
    return locale === 'id' ? `~${mins} mnt ${secs} dtk` : `~${mins}m ${secs}s`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (remMins === 0) return locale === 'id' ? `~${hours} jam` : `~${hours}h`;
  return locale === 'id' ? `~${hours} jam ${remMins} mnt` : `~${hours}h ${remMins}m`;
}

/**
 * Formats transferred / total and remaining byte progress labels.
 */
export function formatTransferByteSummary(
  loadedBytes: number,
  totalBytes: number,
  locale: 'id' | 'en' = 'id'
): {
  transferredLabel: string;
  remainingLabel: string;
  percentLabel: string;
} {
  const safeTotal = Math.max(0, Math.round(totalBytes || 0));
  const safeLoaded = Math.max(0, Math.min(safeTotal, Math.round(loadedBytes || 0)));
  const remaining = Math.max(0, safeTotal - safeLoaded);
  const pct = safeTotal > 0 ? Math.min(100, Math.round((safeLoaded / safeTotal) * 100)) : 0;

  return {
    transferredLabel: `${formatBytes(safeLoaded)} / ${formatBytes(safeTotal)}`,
    remainingLabel:
      remaining === 0 && safeTotal > 0
        ? locale === 'id'
          ? '0 B tersisa'
          : '0 B left'
        : locale === 'id'
          ? `Sisa ${formatBytes(remaining)}`
          : `${formatBytes(remaining)} left`,
    percentLabel: `${pct}%`,
  };
}

/**
 * Creates the initial telemetry entries for every selected target mirror host.
 */
export function createInitialHostTelemetryList(params: {
  selectedHostIds: string[];
  directBrowserHostIds: string[];
  defaultRelayRoute: 'direct_server' | 'r2_multipart_transit';
  hostNameResolver: (hostId: string) => string;
  fileSizeBytes: number;
}): HostUploadTelemetry[] {
  const directSet = new Set(params.directBrowserHostIds);
  const safeSize = Math.max(0, Math.round(params.fileSizeBytes || 0));
  return params.selectedHostIds.map((hostId) => ({
    hostId,
    hostName: params.hostNameResolver(hostId),
    route: directSet.has(hostId) ? 'direct_browser' : params.defaultRelayRoute,
    status: 'queued',
    loadedBytes: 0,
    totalBytes: safeSize,
    remainingBytes: safeSize,
    percent: 0,
    bytesPerSecond: null,
    etaSeconds: null,
  }));
}

/**
 * Computes an aggregate snapshot across all per-host telemetry entries.
 * Note: Shared server-relay/transit hosts count the single browser->server upload stream once
 * for aggregate bytes transferred so the total matches real user network bandwidth.
 */
export function buildAggregateTransferSnapshot(hosts: HostUploadTelemetry[]): UploadTransferSnapshot {
  if (hosts.length === 0) {
    return {
      totalBytes: 0,
      loadedBytes: 0,
      remainingBytes: 0,
      percent: 0,
      bytesPerSecond: null,
      etaSeconds: null,
      activeHostNames: [],
      distributingHostNames: [],
      completedCount: 0,
      failedCount: 0,
      totalHostCount: 0,
      hosts: [],
    };
  }

  let totalBytes = 0;
  let loadedBytes = 0;
  let combinedBps = 0;
  let hasActiveBps = false;

  const directHosts = hosts.filter((h) => h.route === 'direct_browser');
  const relayHosts = hosts.filter((h) => h.route !== 'direct_browser');

  // Direct browser uploads each send their own copy directly to their destination mirror
  for (const h of directHosts) {
    totalBytes += h.totalBytes;
    loadedBytes += h.status === 'completed' ? h.totalBytes : Math.min(h.totalBytes, h.loadedBytes);
    if (h.status === 'uploading' && h.bytesPerSecond && h.bytesPerSecond > 0) {
      combinedBps += h.bytesPerSecond;
      hasActiveBps = true;
    }
  }

  // Relay / R2 transit hosts share a single browser-to-server upload stream
  if (relayHosts.length > 0) {
    const primaryRelay =
      relayHosts.find((h) => h.status === 'uploading') ||
      relayHosts.find((h) => h.status === 'distributing') ||
      relayHosts.find((h) => h.status === 'completed') ||
      relayHosts[0];
    const allRelayFinished = relayHosts.every((h) => h.status === 'completed' || h.status === 'failed');
    totalBytes += primaryRelay.totalBytes;
    loadedBytes += allRelayFinished
      ? primaryRelay.totalBytes
      : Math.min(primaryRelay.totalBytes, primaryRelay.loadedBytes);
    if (primaryRelay.status === 'uploading' && primaryRelay.bytesPerSecond && primaryRelay.bytesPerSecond > 0) {
      combinedBps += primaryRelay.bytesPerSecond;
      hasActiveBps = true;
    }
  }

  const remainingBytes = Math.max(0, totalBytes - loadedBytes);
  const completedCount = hosts.filter((h) => h.status === 'completed').length;
  const failedCount = hosts.filter((h) => h.status === 'failed').length;
  const activeHostNames = hosts
    .filter((h) => h.status === 'uploading')
    .map((h) => h.hostName);
  const distributingHostNames = hosts
    .filter((h) => h.status === 'distributing')
    .map((h) => h.hostName);

  const percent =
    totalBytes > 0
      ? Math.max(0, Math.min(100, Math.round((loadedBytes / totalBytes) * 100)))
      : Math.round(((completedCount + failedCount) / Math.max(1, hosts.length)) * 100);

  const bytesPerSecond = hasActiveBps ? Math.round(combinedBps) : null;
  let etaSeconds: number | null = null;
  if (remainingBytes === 0 && totalBytes > 0 && distributingHostNames.length === 0) {
    etaSeconds = 0;
  } else if (bytesPerSecond && bytesPerSecond > 0 && remainingBytes > 0) {
    etaSeconds = Math.max(1, Math.ceil(remainingBytes / bytesPerSecond));
  }

  return {
    totalBytes,
    loadedBytes,
    remainingBytes,
    percent,
    bytesPerSecond,
    etaSeconds,
    activeHostNames,
    distributingHostNames,
    completedCount,
    failedCount,
    totalHostCount: hosts.length,
    hosts,
  };
}

/**
 * Browser XMLHttpRequest upload helper with real-time byte progress events
 * for FormData or Blob uploads to VZ Shares API endpoints (`/api/v1/shares`, `/api/v1/uploads/transit`).
 */
export function sendBrowserUploadXhr(params: {
  method: 'POST' | 'PUT';
  url: string;
  body: FormData | Blob;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  onProgress?: (loadedBytes: number, totalBytes: number) => void;
  onUploadComplete?: () => void;
}): Promise<{ ok: boolean; status: number; responseText: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(params.method, params.url, true);

    if (params.headers) {
      for (const [k, v] of Object.entries(params.headers)) {
        xhr.setRequestHeader(k, v);
      }
    }

    const onAbort = () => xhr.abort();
    if (params.signal) {
      if (params.signal.aborted) {
        reject(new DOMException('Unggahan dibatalkan.', 'AbortError'));
        return;
      }
      params.signal.addEventListener('abort', onAbort, { once: true });
    }

    xhr.upload.onprogress = (ev) => {
      if (params.onProgress && ev.lengthComputable) {
        params.onProgress(ev.loaded, ev.total);
      }
    };

    xhr.upload.onload = () => {
      if (params.onUploadComplete) params.onUploadComplete();
    };

    xhr.onload = () => {
      if (params.signal) params.signal.removeEventListener('abort', onAbort);
      resolve({
        ok: xhr.status >= 200 && xhr.status < 300,
        status: xhr.status,
        responseText: xhr.responseText,
      });
    };

    xhr.onerror = () => {
      if (params.signal) params.signal.removeEventListener('abort', onAbort);
      reject(new TypeError('NETWORK_UPLOAD_ERROR'));
    };

    xhr.onabort = () => {
      if (params.signal) params.signal.removeEventListener('abort', onAbort);
      reject(new DOMException('Unggahan dibatalkan.', 'AbortError'));
    };

    xhr.send(params.body);
  });
}
