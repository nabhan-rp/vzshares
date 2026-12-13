import { NextRequest, NextResponse } from 'next/server';
import {
  filterMirrorHosts,
  HOST_CATALOG_STATS,
  MIRROR_HOSTS,
  UPLOAD_PROFILES,
  type ApiKeyMode,
  type HostCategory,
  type HostSortMode,
  type HostSource,
} from '@/lib/hosts-registry';

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams.get('q') || '';
  const category = (req.nextUrl.searchParams.get('category') || 'all') as HostCategory | 'all';
  const apiMode = (req.nextUrl.searchParams.get('apiMode') || 'all') as ApiKeyMode | 'all';
  const source = (req.nextUrl.searchParams.get('source') || 'all') as HostSource | 'all';
  const liveOnly = req.nextUrl.searchParams.get('liveOnly') === 'true';
  const withUptimeOnly = req.nextUrl.searchParams.get('withUptimeOnly') === 'true';
  const sortBy = (req.nextUrl.searchParams.get('sort') || 'default') as HostSortMode;

  const hosts = filterMirrorHosts(MIRROR_HOSTS, {
    q,
    category,
    apiMode,
    source,
    liveOnly,
    withUptimeOnly,
    sortBy,
  });

  return NextResponse.json({
    total: hosts.length,
    catalogTotal: MIRROR_HOSTS.length,
    liveConnectorCount: HOST_CATALOG_STATS.liveConnectors,
    stats: HOST_CATALOG_STATS,
    profiles: UPLOAD_PROFILES,
    hosts,
  });
}
