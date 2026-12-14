/**
 * Lightweight typed Cloudflare Workers runtime binding accessor.
 * Resolves D1 (DB), KV (SHARE_CACHE), R2 (TRANSIT_BUCKET), Queues
 * (SHARES_FANOUT_QUEUE, LINK_CHECK_QUEUE), Durable Objects
 * (FANOUT_COORDINATOR, FANOUT_CONTAINER), and cross-Worker Service Bindings (VZACCOUNTS, VZDESK_SERVICE, VZLIBRARY_SERVICE)
 * when running under @opennextjs/cloudflare, returning undefined fields in local Node dev.
 */

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean; meta?: Record<string, unknown> }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch<T = unknown>(statements: D1PreparedStatementLike[]): Promise<T[]>;
}

export interface KVNamespaceLike {
  get(key: string, type?: 'text' | 'json'): Promise<unknown>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface R2ObjectBodyLike {
  arrayBuffer(): Promise<ArrayBuffer>;
  body?: ReadableStream<Uint8Array> | null;
  size?: number;
}

export interface R2UploadedPartLike {
  partNumber: number;
  etag: string;
}

export interface R2MultipartUploadLike {
  uploadId: string;
  key: string;
  uploadPart(
    partNumber: number,
    value: ArrayBuffer | Uint8Array | ReadableStream<Uint8Array> | string
  ): Promise<R2UploadedPartLike>;
  complete(uploadedParts: R2UploadedPartLike[]): Promise<unknown>;
  abort(): Promise<void>;
}

export interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | Uint8Array | ReadableStream<Uint8Array> | string,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<unknown>;
  head?(key: string): Promise<{ size?: number } | null>;
  get(
    key: string,
    options?: { range?: { offset?: number; length?: number; suffix?: number } }
  ): Promise<R2ObjectBodyLike | null>;
  delete(keys: string | string[]): Promise<void>;
  createMultipartUpload?(
    key: string,
    options?: { httpMetadata?: { contentType?: string } }
  ): Promise<R2MultipartUploadLike>;
  resumeMultipartUpload?(key: string, uploadId: string): R2MultipartUploadLike;
}

export interface QueueLike<T = unknown> {
  send(message: T, options?: { delaySeconds?: number }): Promise<void>;
  sendBatch?(messages: Array<{ body: T; delaySeconds?: number }>): Promise<void>;
}

export interface DurableObjectStubLike {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface DurableObjectNamespaceLike {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStubLike;
}

export interface ServiceBindingLike {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

export interface CloudflareBindings {
  DB?: D1DatabaseLike;
  SHARE_CACHE?: KVNamespaceLike;
  TRANSIT_BUCKET?: R2BucketLike;
  SHARES_FANOUT_QUEUE?: QueueLike;
  LINK_CHECK_QUEUE?: QueueLike;
  FANOUT_COORDINATOR?: DurableObjectNamespaceLike;
  FANOUT_CONTAINER?: DurableObjectNamespaceLike;
  VZACCOUNTS?: ServiceBindingLike;
  VZDESK_SERVICE?: ServiceBindingLike;
  VZLIBRARY_SERVICE?: ServiceBindingLike;
  APP_URL?: string;
  AZURE_FANOUT_WORKER_URL?: string;
  AZURE_FANOUT_WORKER_SECRET?: string;
  INTERNAL_RPC_SECRET?: string;
  FANOUT_ROUTING_MODE?: string;
  FANOUT_REQUEST_TIMEOUT_MS?: string;
}

const CF_CONTEXT_SYMBOL = Symbol.for('__cloudflare-context__');

export function getCloudflareBindings(): CloudflareBindings {
  try {
    const g = globalThis as Record<string | symbol, unknown>;
    const ctx = g[CF_CONTEXT_SYMBOL] as { env?: CloudflareBindings } | undefined;
    if (ctx?.env) return ctx.env;
  } catch {
    // Fallback to empty bindings in local Node preview
  }
  return {};
}

export async function cacheGetJson<T>(key: string): Promise<T | null> {
  const { SHARE_CACHE } = getCloudflareBindings();
  if (!SHARE_CACHE) return null;
  try {
    const val = await SHARE_CACHE.get(key, 'json');
    return (val as T) ?? null;
  } catch {
    return null;
  }
}

export async function cachePutJson(key: string, value: unknown, ttlSeconds = 120): Promise<void> {
  const { SHARE_CACHE } = getCloudflareBindings();
  if (!SHARE_CACHE) return;
  try {
    await SHARE_CACHE.put(key, JSON.stringify(value), { expirationTtl: ttlSeconds });
  } catch {
    // non-fatal cache write
  }
}

export async function cacheDelete(key: string): Promise<void> {
  const { SHARE_CACHE } = getCloudflareBindings();
  if (!SHARE_CACHE) return;
  try {
    await SHARE_CACHE.delete(key);
  } catch {
    // non-fatal cache delete
  }
}
