import {
  MERGED_HOST_TUPLES,
  type ApiKeyMode,
  type HostCategory,
  type HostSource,
} from './hosts-catalog-data';

export type { ApiKeyMode, HostCategory, HostSource };

export interface MirrorHost {
  id: string;
  name: string;
  domain: string;
  url: string;
  category: HostCategory;
  maxSizeMB: number;
  maxSizeLabel: string;
  retention: string;
  retentionDays: number | null; // null = permanent / inactivity-based
  apiMode: ApiKeyMode;
  liveConnector: boolean;
  /** True when the host supports direct browser-to-mirror CORS / presigned upload (0 transit hop, >5GB capable). */
  directBrowserCors: boolean;
  reliability: number; // 1-100 score used as tiebreaker in failover
  unstable?: boolean;
  sources: HostSource[];
  source: string;
  uptime12h?: number;
  uptime1h?: number;
}

export interface UploadProfilePreset {
  id: string;
  nameId: string;
  nameEn: string;
  descId: string;
  descEn: string;
  hostIds: string[];
}

export interface HostCatalogStats {
  total: number;
  liveConnectors: number;
  directBrowserHosts: number;
  vzEcosystem: number;
  polyUploader: number;
  zoomEu: number;
  mirroredTo: number;
  withUptimeStats: number;
  multiSourceOverlap: number;
}

/**
 * Additional verified anonymous / optional-API-key direct HTTP connectors
 * wired in mirror-connectors.ts (bringing total live direct connectors to 34).
 */
const EXTRA_LIVE_CONNECTOR_IDS = new Set<string>([
  'bashuploadcom',
  'kitc',
  'curlby',
  'tempfilesninja',
  'cvsh',
  'nopastenet',
  'ups3kai',
  'upm1rai',
  'imoutokawaiisu',
  'downloadgg',
  'up2share',
  '1fichiercom',
  'krakenfilescom',
  'tommoteam',
  'uploadlurkmorecom',
  'filetmpcom',
]);

/**
 * Mirrors supporting zero-hop browser-direct upload (presigned multipart or CORS direct),
 * bypassing server transit completely so > 5 GB / Unlimited uploads work directly.
 */
const DIRECT_BROWSER_CORS_IDS = new Set<string>([
  'vzfiles',
  'gofile',
  'pixeldrain',
  'vikingfile',
  'buzzheavier',
  'filebin',
]);

function formatMaxSize(mb: number): string {
  if (mb >= 1024 * 100) return 'Tanpa batas';
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
  }
  return `${mb} MB`;
}

export const MIRROR_HOSTS: MirrorHost[] = MERGED_HOST_TUPLES.map((tuple) => {
  const [
    id,
    name,
    domain,
    category,
    maxSizeMB,
    retention,
    retentionDays,
    apiMode,
    liveConnector,
    reliability,
    unstable,
    sources,
    uptime12h,
    uptime1h,
  ] = tuple;

  const sourceList = [...sources];
  return {
    id,
    name,
    domain,
    url: `https://${domain}`,
    category,
    maxSizeMB,
    maxSizeLabel: formatMaxSize(maxSizeMB),
    retention,
    retentionDays,
    apiMode,
    liveConnector: liveConnector === 1 || EXTRA_LIVE_CONNECTOR_IDS.has(id),
    directBrowserCors: DIRECT_BROWSER_CORS_IDS.has(id),
    reliability,
    unstable: unstable === 1 ? true : undefined,
    sources: sourceList,
    source: sourceList.join(' · '),
    uptime12h,
    uptime1h,
  };
});

export const HOST_MAP: Record<string, MirrorHost> = Object.fromEntries(
  MIRROR_HOSTS.map((h) => [h.id, h])
);

export const LIVE_CONNECTOR_HOSTS: MirrorHost[] = MIRROR_HOSTS.filter((h) => h.liveConnector);

export const HOST_CATALOG_STATS: HostCatalogStats = {
  total: MIRROR_HOSTS.length,
  liveConnectors: LIVE_CONNECTOR_HOSTS.length,
  directBrowserHosts: MIRROR_HOSTS.filter((h) => h.directBrowserCors).length,
  vzEcosystem: MIRROR_HOSTS.filter((h) => h.sources.includes('VZ Ecosystem')).length,
  polyUploader: MIRROR_HOSTS.filter((h) => h.sources.includes('PolyUploader')).length,
  zoomEu: MIRROR_HOSTS.filter((h) => h.sources.includes('z-o-o-m.eu')).length,
  mirroredTo: MIRROR_HOSTS.filter((h) => h.sources.includes('Mirrored.to')).length,
  withUptimeStats: MIRROR_HOSTS.filter((h) => typeof h.uptime12h === 'number').length,
  multiSourceOverlap: MIRROR_HOSTS.filter((h) => h.sources.length > 1).length,
};

export const UPLOAD_PROFILES: UploadProfilePreset[] = [
  {
    id: 'cepat-anonim',
    nameId: 'Cepat & Anonim (5 Mirror)',
    nameEn: 'Fast & Anonymous (5 Mirrors)',
    descId: 'Distribusi paralel ke VZ Files dan 4 endpoint publik tanpa perlu kunci API.',
    descEn: 'Parallel fan-out across VZ Files and 4 public endpoints with no API key required.',
    hostIds: ['vzfiles', 'catbox', 'litterbox', 'tmpfiles', 'uguu'],
  },
  {
    id: 'tahan-lama',
    nameId: 'Arsip Tahan Lama (6 Mirror)',
    nameEn: 'Long-Retention Archive (6 Mirrors)',
    descId: 'Prioritas VZ Files, FileDitch, Catbox, Gofile, Pixeldrain & Buzzheavier.',
    descEn: 'Prioritizes VZ Files, FileDitch, Catbox, Gofile, Pixeldrain & Buzzheavier.',
    hostIds: ['vzfiles', 'fileditch', 'catbox', 'gofile', 'pixeldrain', 'buzzheavier'],
  },
  {
    id: 'berkas-besar',
    nameId: 'Berkas Besar & Tanpa Batas (5 Mirror)',
    nameEn: 'Large & Unlimited Files (5 Mirrors)',
    descId: 'Mirror unggah langsung berkapasitas gigabita hingga tanpa batas (VZ Files, Gofile, VikingFile, Buzzheavier, Pixeldrain).',
    descEn: 'Direct-upload mirrors supporting multi-gigabyte to unlimited archives (VZ Files, Gofile, VikingFile, Buzzheavier, Pixeldrain).',
    hostIds: ['vzfiles', 'gofile', 'vikingfile', 'buzzheavier', 'pixeldrain'],
  },
  {
    id: 'maksimal-live',
    nameId: 'Fan-out Maksimal (12 Mirror)',
    nameEn: 'Maximum Fan-out (12 Mirrors)',
    descId: 'Sebarkan serentak ke VZ Files + 11 endpoint aktif untuk redundansi maksimal.',
    descEn: 'Spread across VZ Files + 11 active endpoints concurrently for maximum redundancy.',
    hostIds: ['vzfiles', 'fileditch', 'catbox', 'litterbox', 'gofile', 'pixeldrain', 'vikingfile', 'buzzheavier', 'tmpfiles', 'uguu', 'quax', 'bashuploadcom'],
  },
];

export type HostSortMode = 'default' | 'uptime' | 'size' | 'name';

export function filterMirrorHosts(
  hosts: MirrorHost[],
  params: {
    q?: string;
    category?: HostCategory | 'all';
    apiMode?: ApiKeyMode | 'all';
    source?: HostSource | 'all';
    liveOnly?: boolean;
    withUptimeOnly?: boolean;
    sortBy?: HostSortMode;
  }
): MirrorHost[] {
  const query = (params.q || '').trim().toLowerCase();
  const filtered = hosts.filter((host) => {
    if (params.liveOnly && !host.liveConnector) return false;
    if (params.withUptimeOnly && typeof host.uptime12h !== 'number') return false;
    if (params.category && params.category !== 'all' && host.category !== params.category) {
      return false;
    }
    if (params.apiMode && params.apiMode !== 'all' && host.apiMode !== params.apiMode) {
      return false;
    }
    if (params.source && params.source !== 'all' && !host.sources.includes(params.source)) {
      return false;
    }
    if (query) {
      const hay = `${host.name} ${host.domain} ${host.id} ${host.category} ${host.retention} ${host.source}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  if (params.sortBy === 'uptime') {
    return [...filtered].sort((a, b) => {
      const aRate = a.uptime12h ?? -1;
      const bRate = b.uptime12h ?? -1;
      if (bRate !== aRate) return bRate - aRate;
      return b.reliability - a.reliability;
    });
  }
  if (params.sortBy === 'size') {
    return [...filtered].sort((a, b) => b.maxSizeMB - a.maxSizeMB || b.reliability - a.reliability);
  }
  if (params.sortBy === 'name') {
    return [...filtered].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  }
  return filtered;
}
