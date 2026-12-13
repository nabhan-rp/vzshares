import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

function getVaultMasterKey(): Buffer {
  const raw =
    process.env.VAULT_ENCRYPTION_KEY ||
    process.env.SESSION_SECRET ||
    process.env.VZACCOUNTS_CLIENT_SECRET;

  if (raw && raw.length >= 16) {
    return createHash('sha256').update(raw).digest();
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('VAULT_ENCRYPTION_KEY atau SESSION_SECRET wajib dikonfigurasi di produksi.');
  }

  const g = globalThis as unknown as { __vzSharesVaultKey?: Buffer };
  if (!g.__vzSharesVaultKey) {
    g.__vzSharesVaultKey = randomBytes(32);
  }
  return g.__vzSharesVaultKey;
}

/**
 * Generates a high-entropy Public REST API client token (`vzs_...`).
 * Only `tokenHash` (HMAC-SHA-256) and `tokenPrefix` are stored in D1;
 * `plaintext` is returned once at creation time.
 */
export function generateClientApiToken(): {
  plaintext: string;
  prefix: string;
  hash: string;
} {
  const secretPart = randomBytes(24).toString('base64url');
  const plaintext = `vzs_${secretPart}`;
  const prefix = plaintext.slice(0, 12);
  const hash = hashClientApiToken(plaintext);
  return { plaintext, prefix, hash };
}

export function hashClientApiToken(plaintext: string): string {
  const key = getVaultMasterKey();
  return createHmac('sha256', key).update(plaintext.trim()).digest('hex');
}

export function verifyClientApiTokenHash(plaintext: string, expectedHash: string): boolean {
  const actual = Buffer.from(hashClientApiToken(plaintext), 'hex');
  const expected = Buffer.from(expectedHash, 'hex');
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}

/**
 * Computes a short SHA-256 fingerprint and AES-256-GCM encrypted envelope
 * for per-host API credentials (e.g., VZ Files user hash, Catbox userhash).
 */
export function sealHostCredential(plaintext: string): {
  keyHash: string;
  encryptedSecret: string;
} {
  const clean = plaintext.trim();
  const keyHash = createHash('sha256').update(clean).digest('hex');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getVaultMasterKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const encryptedSecret = `${iv.toString('base64url')}.${authTag.toString('base64url')}.${ciphertext.toString('base64url')}`;
  return { keyHash, encryptedSecret };
}

export function unsealHostCredential(encryptedSecret: string): string | null {
  try {
    const parts = encryptedSecret.split('.');
    if (parts.length !== 3) return null;
    const iv = Buffer.from(parts[0], 'base64url');
    const authTag = Buffer.from(parts[1], 'base64url');
    const ciphertext = Buffer.from(parts[2], 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', getVaultMasterKey(), iv);
    decipher.setAuthTag(authTag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return plain.toString('utf8');
  } catch {
    return null;
  }
}
