import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { buildVzAccountsAuthorizeUrl } from './shares-core';

export interface VzSessionUser {
  sub: string;
  name: string;
  email: string;
  picture?: string;
  provider: 'vzaccounts' | 'workspace';
}

export const SESSION_COOKIE_NAME = 'vzshares_session';
export const OIDC_TX_COOKIE_NAME = 'vzshares_oidc_tx';

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET || process.env.VZACCOUNTS_CLIENT_SECRET;
  if (configured && configured.length >= 16) return configured;
  // Ephemeral fallback secret for local preview environments only
  const g = globalThis as unknown as { __vzSharesEphemeralSecret?: string };
  if (!g.__vzSharesEphemeralSecret) {
    g.__vzSharesEphemeralSecret = randomBytes(32).toString('hex');
  }
  return g.__vzSharesEphemeralSecret;
}

export function getVzAccountsConfig(requestOrigin: string) {
  const issuer = (process.env.VZACCOUNTS_ISSUER || 'https://accounts.vz.gay').replace(/\/+$/, '');
  const clientId = process.env.VZACCOUNTS_CLIENT_ID || 'vzshares';
  const clientSecret = process.env.VZACCOUNTS_CLIENT_SECRET || '';
  const appUrl = (process.env.APP_URL || requestOrigin || 'https://shares.vz.gay').replace(/\/+$/, '');
  const redirectUri = `${appUrl}/api/auth/callback`;
  return { issuer, clientId, clientSecret, appUrl, redirectUri };
}

export function isPreviewWorkspaceAllowed(req: NextRequest): boolean {
  const host = (req.headers.get('host') || '').toLowerCase();
  if (host.endsWith('.vz.gay') || host === 'vz.gay') return false;
  return process.env.NODE_ENV !== 'production' || !process.env.VZACCOUNTS_CLIENT_SECRET;
}

export function generatePkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export function generateRandomToken(bytes = 24): string {
  return randomBytes(bytes).toString('base64url');
}

export function signPayload<T extends object>(payload: T): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySignedPayload<T>(token: string | undefined): T | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function getSessionFromRequest(req: NextRequest): VzSessionUser | null {
  const raw = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const parsed = verifySignedPayload<{ user: VzSessionUser; exp: number }>(raw);
  if (!parsed || !parsed.user || typeof parsed.exp !== 'number') return null;
  if (Date.now() > parsed.exp) return null;
  return parsed.user;
}

export function getCookieAttributes(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
    maxAge: maxAgeSeconds,
    partitioned: true,
  };
}

export function isSameOriginMutation(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  if (!origin || !host) return true;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export { buildVzAccountsAuthorizeUrl };
