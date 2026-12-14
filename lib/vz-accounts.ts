import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import type { NextRequest } from 'next/server';
import { cacheGetJson, cachePutJson, getCloudflareBindings } from './cf-env';
import { buildVzAccountsAuthorizeUrl } from './shares-core';

export type OidcJwk = JsonWebKey & {
  kid?: string;
  alg?: string;
  use?: string;
};

export interface VzSessionUser {
  sub: string;
  name: string;
  email: string;
  picture?: string;
  provider: 'vzaccounts' | 'workspace';
}

export const SESSION_COOKIE_NAME = 'vzshares_session';
export const OIDC_TX_COOKIE_NAME = 'vzshares_oidc_tx';

const gAuth = globalThis as unknown as {
  __vzSharesEphemeralSecret?: string;
  __vzUsedOidcStates?: Map<string, number>;
  __vzJwksCache?: Map<string, { keys: OidcJwk[]; expiresAt: number }>;
};

function getUsedStatesMap(): Map<string, number> {
  if (!gAuth.__vzUsedOidcStates) {
    gAuth.__vzUsedOidcStates = new Map();
  }
  return gAuth.__vzUsedOidcStates;
}

function getJwksMemoryCache() {
  if (!gAuth.__vzJwksCache) {
    gAuth.__vzJwksCache = new Map();
  }
  return gAuth.__vzJwksCache;
}

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET || process.env.VZACCOUNTS_CLIENT_SECRET;
  if (configured && configured.length >= 16) return configured;

  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET atau VZACCOUNTS_CLIENT_SECRET wajib dikonfigurasi di produksi.');
  }

  // Ephemeral fallback secret strictly for non-production local dev/preview
  if (!gAuth.__vzSharesEphemeralSecret) {
    gAuth.__vzSharesEphemeralSecret = randomBytes(32).toString('hex');
  }
  return gAuth.__vzSharesEphemeralSecret;
}

export function isRequestHttps(req: NextRequest): boolean {
  const xfProto = (req.headers.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  return (
    process.env.NODE_ENV === 'production' ||
    req.nextUrl.protocol === 'https:' ||
    xfProto === 'https'
  );
}

export function getVzAccountsConfig(requestOrigin: string) {
  const issuer = (process.env.VZACCOUNTS_ISSUER || 'https://accounts.vz.gay').replace(/\/+$/, '');
  const clientId = process.env.VZACCOUNTS_CLIENT_ID || 'vzshares';
  const clientSecret = process.env.VZACCOUNTS_CLIENT_SECRET || '';
  const configuredAppUrl = (process.env.APP_URL || '').replace(/\/+$/, '');
  const appUrl =
    process.env.NODE_ENV === 'production' && configuredAppUrl
      ? configuredAppUrl
      : (requestOrigin || configuredAppUrl || 'https://shares.vz.gay').replace(/\/+$/, '');
  const redirectUri = `${appUrl}/api/auth/callback`;
  return { issuer, clientId, clientSecret, appUrl, redirectUri };
}

export function sanitizeSafeReturnTo(raw: string | null | undefined): string {
  const val = (raw || '').trim();
  if (!val || val.length > 512) return '/';
  if (!val.startsWith('/')) return '/';
  if (val.startsWith('//') || val.startsWith('/\\')) return '/';
  if (val.includes('\\') || val.includes('\r') || val.includes('\n') || val.includes('@')) {
    return '/';
  }
  return val;
}

export function isPreviewWorkspaceAllowed(req: NextRequest): boolean {
  // Never permit sandbox workspace login in production builds or deployed VZ / Workers domains
  if (process.env.NODE_ENV === 'production') return false;
  if (process.env.DISABLE_PREVIEW_WORKSPACE_AUTH === 'true') return false;
  if (process.env.VZACCOUNTS_CLIENT_SECRET) return false;

  const rawHost =
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    req.nextUrl.host ||
    '';
  const hostname = rawHost.toLowerCase().split(',')[0].trim().replace(/:\d+$/, '');
  if (!hostname) return false;
  if (
    hostname === 'vz.gay' ||
    hostname.endsWith('.vz.gay') ||
    hostname.endsWith('.workers.dev') ||
    hostname.endsWith('.pages.dev')
  ) {
    return false;
  }

  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname === '::1' ||
    hostname.endsWith('.run.app')
  );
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
  let expected: string;
  try {
    expected = createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  } catch {
    return null;
  }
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

export function getCookieAttributes(maxAgeSeconds: number, secureContext = true) {
  if (!secureContext) {
    return {
      httpOnly: true,
      secure: false,
      sameSite: 'lax' as const,
      path: '/',
      maxAge: maxAgeSeconds,
    };
  }
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
    maxAge: maxAgeSeconds,
    partitioned: true,
  };
}

/**
 * Enforces strict same-origin / Fetch-Metadata CSRF check for cookie-authenticated mutations.
 * Rejects missing Origin+Referer+Sec-Fetch-Site combinations, cross-site requests, and mismatched hosts.
 */
export function isSameOriginMutation(req: NextRequest): boolean {
  const secFetchSite = (req.headers.get('sec-fetch-site') || '').toLowerCase();
  if (secFetchSite === 'cross-site' || secFetchSite === 'same-site') {
    return false;
  }

  const rawExpectedHost =
    req.headers.get('x-forwarded-host') ||
    req.headers.get('host') ||
    '';
  const expectedHost = rawExpectedHost.split(',')[0].trim().toLowerCase();
  if (!expectedHost) return false;

  const origin = req.headers.get('origin');
  if (origin) {
    try {
      const parsedOrigin = new URL(origin);
      return parsedOrigin.host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  const referer = req.headers.get('referer');
  if (referer) {
    try {
      const parsedReferer = new URL(referer);
      return parsedReferer.host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  return secFetchSite === 'same-origin';
}

/**
 * Ensures an OIDC authorization `state` token can only be consumed once (anti-replay),
 * backed by Cloudflare KV (`SHARE_CACHE`) with an in-memory fallback map.
 */
export async function consumeOidcStateOnce(state: string): Promise<boolean> {
  if (!state) return false;
  const stateHash = createHash('sha256').update(state).digest('hex');
  const kvKey = `oidc:state:${stateHash}`;
  const now = Date.now();

  const existingKv = await cacheGetJson<{ usedAt: number }>(kvKey);
  if (existingKv) return false;

  const mem = getUsedStatesMap();
  for (const [k, exp] of mem.entries()) {
    if (exp <= now) mem.delete(k);
  }
  if (mem.has(stateHash)) return false;

  mem.set(stateHash, now + 15 * 60_000);
  await cachePutJson(kvKey, { usedAt: now }, 900);
  return true;
}

export interface VerifiedIdTokenClaims {
  sub: string;
  iss: string;
  aud: string | string[];
  nonce?: string;
  exp: number;
  email?: string;
  name?: string;
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function fetchVzAccountsEndpoint(url: string, init?: RequestInit): Promise<Response> {
  const { VZACCOUNTS } = getCloudflareBindings();
  try {
    const parsed = new URL(url);
    if (VZACCOUNTS && parsed.hostname === 'accounts.vz.gay') {
      return await VZACCOUNTS.fetch(url, init);
    }
  } catch {
    // Fall through to standard fetch
  }
  return await fetch(url, init);
}

async function fetchIssuerJwks(issuer: string, forceRefresh = false): Promise<OidcJwk[]> {
  const now = Date.now();
  const kvKey = `oidc:jwks:${createHash('sha256').update(issuer).digest('hex')}`;

  if (!forceRefresh) {
    const mem = getJwksMemoryCache().get(issuer);
    if (mem && mem.expiresAt > now) {
      return mem.keys;
    }

    const cachedKv = await cacheGetJson<{ keys: OidcJwk[] }>(kvKey);
    if (cachedKv?.keys?.length) {
      getJwksMemoryCache().set(issuer, { keys: cachedKv.keys, expiresAt: now + 10 * 60_000 });
      return cachedKv.keys;
    }
  }

  const jwksUrl = `${issuer}/.well-known/jwks.json`;
  const res = await fetchVzAccountsEndpoint(jwksUrl, { signal: AbortSignal.timeout(8_000) });

  if (!res.ok) {
    throw new Error(`JWKS HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    keys?: OidcJwk[];
  };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  if (keys.length === 0) {
    throw new Error('JWKS kosong.');
  }

  getJwksMemoryCache().set(issuer, { keys, expiresAt: now + 10 * 60_000 });
  await cachePutJson(kvKey, { keys }, 600);
  return keys;
}

interface WebCryptoJwtSpec {
  kty: 'EC' | 'RSA';
  importAlg: EcKeyImportParams | RsaHashedImportParams;
  verifyAlg: EcdsaParams | AlgorithmIdentifier;
  expectedCurve?: 'P-256' | 'P-384';
}

const WEB_CRYPTO_JWT_ALGS: Record<string, WebCryptoJwtSpec> = {
  ES256: {
    kty: 'EC',
    expectedCurve: 'P-256',
    importAlg: { name: 'ECDSA', namedCurve: 'P-256' },
    verifyAlg: { name: 'ECDSA', hash: { name: 'SHA-256' } },
  },
  ES384: {
    kty: 'EC',
    expectedCurve: 'P-384',
    importAlg: { name: 'ECDSA', namedCurve: 'P-384' },
    verifyAlg: { name: 'ECDSA', hash: { name: 'SHA-384' } },
  },
  RS256: {
    kty: 'RSA',
    importAlg: { name: 'RSASSA-PKCS1-v1_5', hash: { name: 'SHA-256' } },
    verifyAlg: { name: 'RSASSA-PKCS1-v1_5' },
  },
  RS384: {
    kty: 'RSA',
    importAlg: { name: 'RSASSA-PKCS1-v1_5', hash: { name: 'SHA-384' } },
    verifyAlg: { name: 'RSASSA-PKCS1-v1_5' },
  },
  RS512: {
    kty: 'RSA',
    importAlg: { name: 'RSASSA-PKCS1-v1_5', hash: { name: 'SHA-512' } },
    verifyAlg: { name: 'RSASSA-PKCS1-v1_5' },
  },
};

function sanitizePublicJwkForWebCrypto(jwk: OidcJwk): JsonWebKey {
  const clean: JsonWebKey = {
    kty: jwk.kty,
  };
  if (jwk.crv) clean.crv = jwk.crv;
  if (jwk.x) clean.x = jwk.x;
  if (jwk.y) clean.y = jwk.y;
  if (jwk.n) clean.n = jwk.n;
  if (jwk.e) clean.e = jwk.e;
  if (jwk.use) clean.use = jwk.use;
  if (jwk.alg) clean.alg = jwk.alg;
  if (Array.isArray(jwk.key_ops)) clean.key_ops = jwk.key_ops;
  if (typeof jwk.ext === 'boolean') clean.ext = jwk.ext;
  return clean;
}

export async function verifyOidcJwtWithJwk(params: {
  idToken: string;
  keys: OidcJwk[];
  expectedIssuer: string;
  expectedClientId: string;
  expectedNonce: string;
  nowSeconds?: number;
}): Promise<{ ok: true; claims: VerifiedIdTokenClaims } | { ok: false; reason: string; keyMismatch?: boolean }> {
  const parts = params.idToken.split('.');
  if (parts.length !== 3) {
    return { ok: false, reason: 'Format JWT tidak valid.' };
  }

  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: string; kid?: string };
  let claims: VerifiedIdTokenClaims;
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'Payload JWT gagal didekode.' };
  }

  const spec = header.alg ? WEB_CRYPTO_JWT_ALGS[header.alg] : undefined;
  if (!spec) {
    return { ok: false, reason: 'Algoritma tanda tangan JWT tidak diizinkan.' };
  }

  const candidateKeys = params.keys.filter((k) => {
    if (k.use && k.use !== 'sig') return false;
    if (k.kty !== spec.kty) return false;
    if (spec.expectedCurve && k.crv && k.crv !== spec.expectedCurve) return false;
    if (header.kid && k.kid) return k.kid === header.kid;
    return true;
  });

  if (candidateKeys.length === 0) {
    return { ok: false, reason: 'Kunci JWKS yang cocok tidak ditemukan.', keyMismatch: true };
  }

  const signingBuf = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signatureBuf = Buffer.from(sigB64, 'base64url');
  const signingBytes = new Uint8Array(signingBuf.buffer, signingBuf.byteOffset, signingBuf.byteLength);
  const signatureBytes = new Uint8Array(signatureBuf.buffer, signatureBuf.byteOffset, signatureBuf.byteLength);

  // Use native Web Crypto API (crypto.subtle) which natively handles IEEE-P1363 ECDSA
  // and RSASSA-PKCS1-v1_5 identically in Cloudflare Workers (workerd) and Node.js.
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return { ok: false, reason: 'Web Crypto API tidak tersedia di runtime.' };
  }

  let sigValid = false;
  for (const jwk of candidateKeys) {
    try {
      const cryptoKey = await subtle.importKey(
        'jwk',
        sanitizePublicJwkForWebCrypto(jwk),
        spec.importAlg,
        false,
        ['verify']
      );
      const verified = await subtle.verify(spec.verifyAlg, cryptoKey, signatureBytes, signingBytes);
      if (verified) {
        sigValid = true;
        break;
      }
    } catch {
      // try next matching key
    }
  }

  if (!sigValid) {
    return { ok: false, reason: 'Tanda tangan ID token tidak valid.', keyMismatch: true };
  }

  const normIss = (claims.iss || '').replace(/\/+$/, '');
  const expectedIss = params.expectedIssuer.replace(/\/+$/, '');
  if (!normIss || !constantTimeEquals(normIss, expectedIss)) {
    return { ok: false, reason: 'Issuer ID token tidak cocok.' };
  }

  const audList = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audList.some((a) => typeof a === 'string' && constantTimeEquals(a, params.expectedClientId))) {
    return { ok: false, reason: 'Audience ID token tidak cocok.' };
  }

  const nowSec = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (typeof claims.exp !== 'number' || claims.exp < nowSec - 60) {
    return { ok: false, reason: 'ID token sudah kedaluwarsa.' };
  }

  if (!claims.nonce || !constantTimeEquals(claims.nonce, params.expectedNonce)) {
    return { ok: false, reason: 'Nonce OIDC tidak cocok.' };
  }

  if (!claims.sub) {
    return { ok: false, reason: 'Subject (sub) tidak ditemukan pada ID token.' };
  }

  return { ok: true, claims };
}

export async function verifyOidcIdTokenAndNonce(params: {
  idToken: string;
  issuer: string;
  clientId: string;
  expectedNonce: string;
}) {
  const keys = await fetchIssuerJwks(params.issuer, false);
  const firstAttempt = await verifyOidcJwtWithJwk({
    idToken: params.idToken,
    keys,
    expectedIssuer: params.issuer,
    expectedClientId: params.clientId,
    expectedNonce: params.expectedNonce,
  });

  if (firstAttempt.ok || !firstAttempt.keyMismatch) {
    return firstAttempt;
  }

  // Retry once against freshly fetched JWKS in case issuer rotated signing keys
  const freshKeys = await fetchIssuerJwks(params.issuer, true);
  return await verifyOidcJwtWithJwk({
    idToken: params.idToken,
    keys: freshKeys,
    expectedIssuer: params.issuer,
    expectedClientId: params.clientId,
    expectedNonce: params.expectedNonce,
  });
}

export { buildVzAccountsAuthorizeUrl };
