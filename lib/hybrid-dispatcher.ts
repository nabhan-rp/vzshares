import { getCloudflareBindings } from './cf-env';

export type HybridRoutingMode =
  | 'auto_rotate_hybrid'
  | 'cf_primary_azure_fallback'
  | 'azure_primary_cf_fallback'
  | 'cf_only'
  | 'azure_only';

export type ContainerPool = 'cloudflare' | 'azure';

export interface CircuitState {
  cfOpenUntil: number;
  azureOpenUntil: number;
  roundRobinCounter: number;
}

export interface HybridPlanInput {
  mode: HybridRoutingMode;
  cfAvailable: boolean;
  azureAvailable: boolean;
  nowMs?: number;
  circuit: CircuitState;
}

export interface HybridPlanResult {
  order: ContainerPool[];
  nextRoundRobinCounter: number;
}

/**
 * Pure deterministic hybrid container pool selector with circuit breaker.
 * Matches the 5-mode routing contract across Cloudflare Containers & Azure Container Apps.
 */
export function selectHybridContainerOrder(input: HybridPlanInput): HybridPlanResult {
  const now = input.nowMs ?? Date.now();
  const cfHealthy = input.cfAvailable && now >= input.circuit.cfOpenUntil;
  const azureHealthy = input.azureAvailable && now >= input.circuit.azureOpenUntil;
  let nextCounter = input.circuit.roundRobinCounter;

  const order: ContainerPool[] = [];

  if (input.mode === 'cf_only') {
    if (cfHealthy) order.push('cloudflare');
  } else if (input.mode === 'azure_only') {
    if (azureHealthy) order.push('azure');
  } else if (input.mode === 'cf_primary_azure_fallback') {
    if (cfHealthy) order.push('cloudflare');
    if (azureHealthy) order.push('azure');
  } else if (input.mode === 'azure_primary_cf_fallback') {
    if (azureHealthy) order.push('azure');
    if (cfHealthy) order.push('cloudflare');
  } else {
    // auto_rotate_hybrid: 50:50 round-robin with instant fallback to the peer pool
    const preferAzure = nextCounter % 2 === 1;
    nextCounter += 1;
    if (preferAzure) {
      if (azureHealthy) order.push('azure');
      if (cfHealthy) order.push('cloudflare');
    } else {
      if (cfHealthy) order.push('cloudflare');
      if (azureHealthy) order.push('azure');
    }
  }

  return { order, nextRoundRobinCounter: nextCounter };
}

export function getConfiguredRoutingMode(): HybridRoutingMode {
  const raw = (process.env.FANOUT_ROUTING_MODE || 'auto_rotate_hybrid').trim();
  const valid: HybridRoutingMode[] = [
    'auto_rotate_hybrid',
    'cf_primary_azure_fallback',
    'azure_primary_cf_fallback',
    'cf_only',
    'azure_only',
  ];
  return valid.includes(raw as HybridRoutingMode) ? (raw as HybridRoutingMode) : 'auto_rotate_hybrid';
}

export interface FanoutQueueMessage {
  type: 'fanout_upload';
  uploadId: string;
  bundleSlug?: string;
  targetHosts: string[];
  enqueuedAt: string;
}

export interface LinkCheckQueueMessage {
  type: 'check_bundle';
  slug: string;
  enqueuedAt: string;
}

/**
 * Enqueues an async multi-mirror fan-out job into Cloudflare Queues when bound.
 */
export async function enqueueFanoutJob(msg: Omit<FanoutQueueMessage, 'type' | 'enqueuedAt'>): Promise<boolean> {
  const { SHARES_FANOUT_QUEUE } = getCloudflareBindings();
  if (!SHARES_FANOUT_QUEUE) return false;
  await SHARES_FANOUT_QUEUE.send({
    type: 'fanout_upload',
    ...msg,
    enqueuedAt: new Date().toISOString(),
  });
  return true;
}

/**
 * Enqueues batched link-check jobs into Cloudflare Queues when bound.
 */
export async function enqueueLinkCheckBatch(slugs: string[]): Promise<boolean> {
  const { LINK_CHECK_QUEUE } = getCloudflareBindings();
  if (!LINK_CHECK_QUEUE || slugs.length === 0) return false;
  const nowIso = new Date().toISOString();

  if (LINK_CHECK_QUEUE.sendBatch) {
    await LINK_CHECK_QUEUE.sendBatch(
      slugs.map((slug) => ({
        body: { type: 'check_bundle', slug, enqueuedAt: nowIso },
      }))
    );
  } else {
    for (const slug of slugs) {
      await LINK_CHECK_QUEUE.send({ type: 'check_bundle', slug, enqueuedAt: nowIso });
    }
  }
  return true;
}
