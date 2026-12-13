/**
 * Custom Cloudflare Worker Entrypoint for VZ Shares (`shares.vz.gay` / `share.vz.gay`).
 *
 * Wraps the OpenNext Cloudflare bundle (`../.open-next/worker.js`) so a single
 * Worker cleanly handles:
 * - Full Next.js 15 App Router SSR, API routes, and Static Assets
 * - Scheduled Cron Triggers (15-minute schedule) for Link-Checker & 30m R2 Transit Purge
 * - Cloudflare Queues Consumers (`vz-shares-fanout` & `vz-shares-link-checks`)
 * - Durable Objects (`MirrorFanoutCoordinator` & `MirrorFanoutContainer`)
 */

import { DurableObject } from 'cloudflare:workers';
// @ts-expect-error Generated during `npm run cf:build`
import openNextWorker from '../.open-next/worker.js';
import {
  handleSharesQueueBatch,
  type FanoutJobState,
  type QueueBatchLike,
} from './workers/fanout-coordinator';

interface WorkerEnv {
  ASSETS?: { fetch(request: Request): Promise<Response> };
  WORKER_SELF_REFERENCE?: { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };
  APP_URL?: string;
  CRON_SECRET?: string;
  FANOUT_COORDINATOR?: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> };
  };
  [key: string]: unknown;
}

interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

const worker = {
  async fetch(request: Request, env: WorkerEnv, ctx: WorkerExecutionContext): Promise<Response> {
    return openNextWorker.fetch(request, env, ctx);
  },

  async scheduled(
    _controller: { scheduledTime: number; cron: string },
    env: WorkerEnv,
    ctx: WorkerExecutionContext
  ): Promise<void> {
    const appOrigin = (env.APP_URL || 'https://shares.vz.gay').replace(/\/+$/, '');
    const selfRef = env.WORKER_SELF_REFERENCE;

    const task = async () => {
      let lockAcquired = true;
      const coordinator = env.FANOUT_COORDINATOR;
      if (coordinator) {
        try {
          const stub = coordinator.get(coordinator.idFromName('global-cron'));
          const lockRes = await stub.fetch('https://do.internal/cron-lock', { method: 'POST' });
          lockAcquired = lockRes.ok;
        } catch {
          lockAcquired = true;
        }
      }

      if (!lockAcquired) return;

      try {
        const targetUrl = `${appOrigin}/api/cron/check-links`;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (env.CRON_SECRET) {
          headers.Authorization = `Bearer ${env.CRON_SECRET}`;
        }
        if (selfRef) {
          await selfRef.fetch(targetUrl, { method: 'POST', headers });
        } else {
          await fetch(targetUrl, { method: 'POST', headers });
        }
      } finally {
        if (coordinator) {
          try {
            const stub = coordinator.get(coordinator.idFromName('global-cron'));
            await stub.fetch('https://do.internal/cron-lock', { method: 'DELETE' });
          } catch {
            // Lock expires automatically after 5 minutes
          }
        }
      }
    };

    ctx.waitUntil(task());
  },

  async queue(
    batch: QueueBatchLike<{ type?: string; slug?: string; uploadId?: string }>,
    env: WorkerEnv,
    ctx: WorkerExecutionContext
  ): Promise<void> {
    const appOrigin = (env.APP_URL || 'https://shares.vz.gay').replace(/\/+$/, '');
    ctx.waitUntil(handleSharesQueueBatch(batch, appOrigin, env.CRON_SECRET));
  },
};

export class MirrorFanoutCoordinator extends DurableObject<WorkerEnv> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/cron-lock' && request.method === 'POST') {
      const now = Date.now();
      const existing = await this.ctx.storage.get<number>('cron_lock_until');
      if (existing && existing > now) {
        return Response.json({ acquired: false, retryAfterMs: existing - now }, { status: 409 });
      }
      await this.ctx.storage.put('cron_lock_until', now + 5 * 60_000);
      return Response.json({ acquired: true });
    }

    if (url.pathname === '/cron-lock' && request.method === 'DELETE') {
      await this.ctx.storage.delete('cron_lock_until');
      return Response.json({ released: true });
    }

    if (url.pathname === '/job' && request.method === 'GET') {
      const job = await this.ctx.storage.get<FanoutJobState>('job');
      if (!job) return Response.json({ error: 'Not found' }, { status: 404 });
      return Response.json({ job });
    }

    if (url.pathname === '/job' && request.method === 'PUT') {
      const payload = (await request.json()) as FanoutJobState;
      const updated: FanoutJobState = {
        ...payload,
        updatedAt: new Date().toISOString(),
      };
      await this.ctx.storage.put('job', updated);
      return Response.json({ ok: true, job: updated });
    }

    return Response.json({ error: 'Not found' }, { status: 404 });
  }
}

export class MirrorFanoutContainer extends DurableObject<WorkerEnv> {
  defaultPort = 8080;
  sleepAfter = '1m';

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return Response.json({ ok: true, role: 'mirror-fanout-container' });
    }
    return Response.json(
      { ok: true, message: 'Container fan-out worker ready for large R2 transit streams.' },
      { status: 200 }
    );
  }
}

export default worker;
