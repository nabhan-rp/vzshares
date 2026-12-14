import { randomUUID } from 'node:crypto';
import { getCloudflareBindings } from './cf-env';
import {
  generateClientApiToken,
  hashClientApiToken,
  sealHostCredential,
  unsealHostCredential,
} from './crypto-vault';
import { HOST_MAP } from './hosts-registry';

export interface StoredClientToken {
  id: string;
  ownerSub: string;
  label: string;
  tokenPrefix: string;
  tokenHash: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface PublicClientToken {
  id: string;
  label: string;
  tokenPrefix: string;
  tokenHashPreview: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

export interface StoredHostCredential {
  ownerSub: string;
  hostId: string;
  hostName: string;
  keyHash: string;
  encryptedSecret: string;
  updatedAt: string;
}

export interface PublicHostCredential {
  hostId: string;
  hostName: string;
  keyHashPreview: string;
  updatedAt: string;
}

export interface SavedUploadProfile {
  id: string;
  ownerSub: string;
  name: string;
  hostIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface TransitUploadSession {
  uploadId: string;
  ownerSub: string | null;
  r2Prefix: string;
  fileName: string;
  mimeType: string;
  totalSize: number;
  chunkSize: number;
  totalChunks: number;
  uploadedChunks: number[];
  targetHosts: string[];
  status: 'staging' | 'completed' | 'aborted';
  createdAt: string;
  expiresAt: string;
}

interface LocalVaultMemory {
  tokens: Map<string, StoredClientToken>;
  hostCreds: Map<string, StoredHostCredential>; // key: `${sub}:${hostId}`
  profiles: Map<string, SavedUploadProfile>;
  transitSessions: Map<string, TransitUploadSession>;
  transitBuffers: Map<string, Map<number, Buffer>>; // uploadId -> chunkIndex -> Buffer
}

const gVault = globalThis as unknown as { __vzSharesAccountVault?: LocalVaultMemory };

function getMemoryVault(): LocalVaultMemory {
  if (!gVault.__vzSharesAccountVault) {
    gVault.__vzSharesAccountVault = {
      tokens: new Map(),
      hostCreds: new Map(),
      profiles: new Map(),
      transitSessions: new Map(),
      transitBuffers: new Map(),
    };
  }
  return gVault.__vzSharesAccountVault;
}

// =========================
// 1. Hashed Client API Tokens (D1 + Memory fallback)
// =========================

export async function createClientApiTokenForUser(
  ownerSub: string,
  label: string,
  scopes: string[] = ['shares:read', 'shares:write']
): Promise<{ token: PublicClientToken; plaintextToken: string }> {
  const { plaintext, prefix, hash } = generateClientApiToken();
  const id = `tok_${randomUUID().slice(0, 12)}`;
  const nowIso = new Date().toISOString();
  const cleanLabel = label.trim().slice(0, 64) || 'API Token';

  const record: StoredClientToken = {
    id,
    ownerSub,
    label: cleanLabel,
    tokenPrefix: prefix,
    tokenHash: hash,
    scopes,
    createdAt: nowIso,
    lastUsedAt: null,
    revokedAt: null,
  };

  const { DB } = getCloudflareBindings();
  if (DB) {
    await DB.prepare(
      `INSERT INTO user_api_tokens (id, owner_sub, label, token_prefix, token_hash, scopes_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(id, ownerSub, cleanLabel, prefix, hash, JSON.stringify(scopes), nowIso)
      .run();
  } else {
    getMemoryVault().tokens.set(id, record);
  }

  return {
    plaintextToken: plaintext,
    token: {
      id,
      label: cleanLabel,
      tokenPrefix: prefix,
      tokenHashPreview: `${hash.slice(0, 12)}...`,
      scopes,
      createdAt: nowIso,
      lastUsedAt: null,
    },
  };
}

export async function listClientApiTokensForUser(ownerSub: string): Promise<PublicClientToken[]> {
  const { DB } = getCloudflareBindings();
  if (DB) {
    const res = await DB.prepare(
      `SELECT id, label, token_prefix, token_hash, scopes_json, created_at, last_used_at
       FROM user_api_tokens
       WHERE owner_sub = ? AND revoked_at IS NULL
       ORDER BY created_at DESC`
    )
      .bind(ownerSub)
      .all<{
        id: string;
        label: string;
        token_prefix: string;
        token_hash: string;
        scopes_json: string;
        created_at: string;
        last_used_at: string | null;
      }>();

    return res.results.map((r) => ({
      id: r.id,
      label: r.label,
      tokenPrefix: r.token_prefix,
      tokenHashPreview: `${r.token_hash.slice(0, 12)}...`,
      scopes: safeJsonArray<string>(r.scopes_json),
      createdAt: r.created_at,
      lastUsedAt: r.last_used_at,
    }));
  }

  return Array.from(getMemoryVault().tokens.values())
    .filter((t) => t.ownerSub === ownerSub && !t.revokedAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((t) => ({
      id: t.id,
      label: t.label,
      tokenPrefix: t.tokenPrefix,
      tokenHashPreview: `${t.tokenHash.slice(0, 12)}...`,
      scopes: t.scopes,
      createdAt: t.createdAt,
      lastUsedAt: t.lastUsedAt,
    }));
}

export async function revokeClientApiTokenForUser(ownerSub: string, tokenId: string): Promise<boolean> {
  const nowIso = new Date().toISOString();
  const { DB } = getCloudflareBindings();
  if (DB) {
    const res = await DB.prepare(
      `UPDATE user_api_tokens SET revoked_at = ? WHERE id = ? AND owner_sub = ? AND revoked_at IS NULL`
    )
      .bind(nowIso, tokenId, ownerSub)
      .run();
    return Boolean(res.success);
  }

  const mem = getMemoryVault().tokens.get(tokenId);
  if (!mem || mem.ownerSub !== ownerSub || mem.revokedAt) return false;
  mem.revokedAt = nowIso;
  return true;
}

export async function authenticateBearerToken(
  authorizationHeader: string | null
): Promise<{ ownerSub: string; label: string; scopes: string[] } | null> {
  if (!authorizationHeader) return null;
  const match = authorizationHeader.match(/^Bearer\s+(vzs_[A-Za-z0-9_-]{16,})$/i);
  if (!match) return null;
  const rawToken = match[1];
  const candidateHash = hashClientApiToken(rawToken);
  const nowIso = new Date().toISOString();

  const { DB } = getCloudflareBindings();
  if (DB) {
    const row = await DB.prepare(
      `SELECT id, owner_sub, label, scopes_json
       FROM user_api_tokens
       WHERE token_hash = ? AND revoked_at IS NULL
       LIMIT 1`
    )
      .bind(candidateHash)
      .first<{ id: string; owner_sub: string; label: string; scopes_json: string }>();

    if (!row) return null;
    await DB.prepare(`UPDATE user_api_tokens SET last_used_at = ? WHERE id = ?`)
      .bind(nowIso, row.id)
      .run();

    return {
      ownerSub: row.owner_sub,
      label: row.label,
      scopes: safeJsonArray<string>(row.scopes_json),
    };
  }

  for (const tok of getMemoryVault().tokens.values()) {
    if (!tok.revokedAt && tok.tokenHash === candidateHash) {
      tok.lastUsedAt = nowIso;
      return { ownerSub: tok.ownerSub, label: tok.label, scopes: tok.scopes };
    }
  }
  return null;
}

// =========================
// 2. Encrypted + Hashed Host API Credentials (D1 + Memory fallback)
// =========================

export async function saveHostCredentialForUser(
  ownerSub: string,
  hostId: string,
  plaintextSecret: string
): Promise<PublicHostCredential> {
  const hostName = HOST_MAP[hostId]?.name ?? hostId;
  const { keyHash, encryptedSecret } = sealHostCredential(plaintextSecret);
  const nowIso = new Date().toISOString();

  const { DB } = getCloudflareBindings();
  if (DB) {
    await DB.prepare(
      `INSERT INTO user_host_credentials (owner_sub, host_id, host_name, key_hash, encrypted_secret, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(owner_sub, host_id) DO UPDATE SET
         host_name = excluded.host_name,
         key_hash = excluded.key_hash,
         encrypted_secret = excluded.encrypted_secret,
         updated_at = excluded.updated_at`
    )
      .bind(ownerSub, hostId, hostName, keyHash, encryptedSecret, nowIso)
      .run();
  } else {
    getMemoryVault().hostCreds.set(`${ownerSub}:${hostId}`, {
      ownerSub,
      hostId,
      hostName,
      keyHash,
      encryptedSecret,
      updatedAt: nowIso,
    });
  }

  return {
    hostId,
    hostName,
    keyHashPreview: `sha256:${keyHash.slice(0, 12)}`,
    updatedAt: nowIso,
  };
}

export async function listHostCredentialsForUser(ownerSub: string): Promise<PublicHostCredential[]> {
  const { DB } = getCloudflareBindings();
  if (DB) {
    const res = await DB.prepare(
      `SELECT host_id, host_name, key_hash, updated_at
       FROM user_host_credentials
       WHERE owner_sub = ?
       ORDER BY updated_at DESC`
    )
      .bind(ownerSub)
      .all<{ host_id: string; host_name: string; key_hash: string; updated_at: string }>();

    return res.results.map((r) => ({
      hostId: r.host_id,
      hostName: r.host_name,
      keyHashPreview: `sha256:${r.key_hash.slice(0, 12)}`,
      updatedAt: r.updated_at,
    }));
  }

  return Array.from(getMemoryVault().hostCreds.values())
    .filter((c) => c.ownerSub === ownerSub)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((c) => ({
      hostId: c.hostId,
      hostName: c.hostName,
      keyHashPreview: `sha256:${c.keyHash.slice(0, 12)}`,
      updatedAt: c.updatedAt,
    }));
}

export async function deleteHostCredentialForUser(ownerSub: string, hostId: string): Promise<boolean> {
  const { DB } = getCloudflareBindings();
  if (DB) {
    const res = await DB.prepare(
      `DELETE FROM user_host_credentials WHERE owner_sub = ? AND host_id = ?`
    )
      .bind(ownerSub, hostId)
      .run();
    return Boolean(res.success);
  }
  return getMemoryVault().hostCreds.delete(`${ownerSub}:${hostId}`);
}

export async function getDecryptedHostKeysForUser(ownerSub: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const { DB } = getCloudflareBindings();
  if (DB) {
    const res = await DB.prepare(
      `SELECT host_id, encrypted_secret FROM user_host_credentials WHERE owner_sub = ?`
    )
      .bind(ownerSub)
      .all<{ host_id: string; encrypted_secret: string }>();

    for (const r of res.results) {
      const plain = unsealHostCredential(r.encrypted_secret);
      if (plain) out[r.host_id] = plain;
    }
    return out;
  }

  for (const cred of getMemoryVault().hostCreds.values()) {
    if (cred.ownerSub === ownerSub) {
      const plain = unsealHostCredential(cred.encryptedSecret);
      if (plain) out[cred.hostId] = plain;
    }
  }
  return out;
}

// =========================
// 3. Saved Custom Upload Profiles (D1 + Memory fallback)
// =========================

export async function listUserUploadProfiles(ownerSub: string): Promise<SavedUploadProfile[]> {
  const { DB } = getCloudflareBindings();
  if (DB) {
    const res = await DB.prepare(
      `SELECT id, owner_sub, name, host_ids_json, created_at, updated_at
       FROM user_upload_profiles
       WHERE owner_sub = ?
       ORDER BY updated_at DESC`
    )
      .bind(ownerSub)
      .all<{
        id: string;
        owner_sub: string;
        name: string;
        host_ids_json: string;
        created_at: string;
        updated_at: string;
      }>();

    return res.results.map((r) => ({
      id: r.id,
      ownerSub: r.owner_sub,
      name: r.name,
      hostIds: safeJsonArray<string>(r.host_ids_json),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  return Array.from(getMemoryVault().profiles.values())
    .filter((p) => p.ownerSub === ownerSub)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveUserUploadProfile(
  ownerSub: string,
  name: string,
  hostIds: string[]
): Promise<SavedUploadProfile> {
  const id = `prof_${randomUUID().slice(0, 10)}`;
  const nowIso = new Date().toISOString();
  const cleanName = name.trim().slice(0, 60) || 'Profil Kustom';
  const validHosts = Array.from(new Set(hostIds.filter((h) => Boolean(HOST_MAP[h])))).slice(0, 12);

  const profile: SavedUploadProfile = {
    id,
    ownerSub,
    name: cleanName,
    hostIds: validHosts,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const { DB } = getCloudflareBindings();
  if (DB) {
    await DB.prepare(
      `INSERT INTO user_upload_profiles (id, owner_sub, name, host_ids_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
      .bind(id, ownerSub, cleanName, JSON.stringify(validHosts), nowIso, nowIso)
      .run();
  } else {
    getMemoryVault().profiles.set(id, profile);
  }
  return profile;
}

export async function deleteUserUploadProfile(ownerSub: string, profileId: string): Promise<boolean> {
  const { DB } = getCloudflareBindings();
  if (DB) {
    const res = await DB.prepare(
      `DELETE FROM user_upload_profiles WHERE id = ? AND owner_sub = ?`
    )
      .bind(profileId, ownerSub)
      .run();
    return Boolean(res.success);
  }
  const existing = getMemoryVault().profiles.get(profileId);
  if (!existing || existing.ownerSub !== ownerSub) return false;
  return getMemoryVault().profiles.delete(profileId);
}

// =========================
// 4. Temporary Chunked Upload Transit (R2 TRANSIT_BUCKET + D1 + Local fallback)
//    Strict 30-minute (1800s) TTL after upload confirmation or abandonment.
// =========================

export function getTransitRetentionSeconds(): number {
  const configured = Number(process.env.TRANSIT_RETENTION_SECONDS || 1800);
  if (!Number.isFinite(configured) || configured < 60) return 1800;
  return Math.min(3600, Math.floor(configured));
}

export async function initTransitSession(input: {
  ownerSub: string | null;
  fileName: string;
  mimeType: string;
  totalSize: number;
  chunkSize: number;
  totalChunks: number;
  targetHosts: string[];
}): Promise<TransitUploadSession> {
  const uploadId = `tr_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const r2Prefix = `transit/${uploadId}`;
  const now = new Date();
  const ttlMs = getTransitRetentionSeconds() * 1000;
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();

  const session: TransitUploadSession = {
    uploadId,
    ownerSub: input.ownerSub,
    r2Prefix,
    fileName: input.fileName,
    mimeType: input.mimeType || 'application/octet-stream',
    totalSize: input.totalSize,
    chunkSize: input.chunkSize,
    totalChunks: input.totalChunks,
    uploadedChunks: [],
    targetHosts: input.targetHosts,
    status: 'staging',
    createdAt: now.toISOString(),
    expiresAt,
  };

  const { DB } = getCloudflareBindings();
  if (DB) {
    await DB.prepare(
      `INSERT INTO upload_transit_sessions
       (upload_id, owner_sub, r2_prefix, file_name, mime_type, total_size, chunk_size, total_chunks, uploaded_chunks_json, target_hosts_json, status, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, 'staging', ?, ?)`
    )
      .bind(
        uploadId,
        input.ownerSub,
        r2Prefix,
        session.fileName,
        session.mimeType,
        session.totalSize,
        session.chunkSize,
        session.totalChunks,
        JSON.stringify(session.targetHosts),
        session.createdAt,
        session.expiresAt
      )
      .run();
  } else {
    getMemoryVault().transitSessions.set(uploadId, session);
    getMemoryVault().transitBuffers.set(uploadId, new Map());
  }

  return session;
}

export async function getTransitSession(uploadId: string): Promise<TransitUploadSession | null> {
  const { DB } = getCloudflareBindings();
  if (DB) {
    const row = await DB.prepare(
      `SELECT * FROM upload_transit_sessions WHERE upload_id = ? LIMIT 1`
    )
      .bind(uploadId)
      .first<Record<string, unknown>>();
    if (!row) return null;
    return {
      uploadId: String(row.upload_id),
      ownerSub: row.owner_sub ? String(row.owner_sub) : null,
      r2Prefix: String(row.r2_prefix),
      fileName: String(row.file_name),
      mimeType: String(row.mime_type),
      totalSize: Number(row.total_size),
      chunkSize: Number(row.chunk_size),
      totalChunks: Number(row.total_chunks),
      uploadedChunks: safeJsonArray<number>(String(row.uploaded_chunks_json || '[]')),
      targetHosts: safeJsonArray<string>(String(row.target_hosts_json || '[]')),
      status: String(row.status) as TransitUploadSession['status'],
      createdAt: String(row.created_at),
      expiresAt: String(row.expires_at),
    };
  }
  return getMemoryVault().transitSessions.get(uploadId) ?? null;
}

export async function storeTransitChunk(
  uploadId: string,
  chunkIndex: number,
  chunkData: Uint8Array | Buffer
): Promise<TransitUploadSession | null> {
  const session = await getTransitSession(uploadId);
  if (!session || session.status !== 'staging') return null;

  const { DB, TRANSIT_BUCKET } = getCloudflareBindings();
  const objectKey = `${session.r2Prefix}/part-${String(chunkIndex).padStart(5, '0')}`;

  if (TRANSIT_BUCKET) {
    const view =
      chunkData instanceof Uint8Array
        ? new Uint8Array(chunkData.buffer as ArrayBuffer, chunkData.byteOffset, chunkData.byteLength)
        : new Uint8Array(chunkData);
    await TRANSIT_BUCKET.put(objectKey, view, {
      httpMetadata: { contentType: 'application/octet-stream' },
    });
  } else {
    const map = getMemoryVault().transitBuffers.get(uploadId) ?? new Map<number, Buffer>();
    map.set(chunkIndex, Buffer.isBuffer(chunkData) ? chunkData : Buffer.from(chunkData));
    getMemoryVault().transitBuffers.set(uploadId, map);
  }

  const nextUploaded = Array.from(new Set([...session.uploadedChunks, chunkIndex])).sort(
    (a, b) => a - b
  );
  session.uploadedChunks = nextUploaded;

  if (DB) {
    await DB.prepare(
      `UPDATE upload_transit_sessions SET uploaded_chunks_json = ? WHERE upload_id = ?`
    )
      .bind(JSON.stringify(nextUploaded), uploadId)
      .run();
  } else {
    getMemoryVault().transitSessions.set(uploadId, session);
  }

  return session;
}

/**
 * Streams a single staged transit chunk directly from R2 (`obj.body`) to a Hybrid Container
 * without buffering the file in Cloudflare Worker RAM (VZ Convert zero-buffer pattern).
 */
export async function readTransitChunkStream(
  uploadId: string,
  chunkIndex: number
): Promise<{ body: ReadableStream<Uint8Array> | Uint8Array; size: number } | null> {
  const session = await getTransitSession(uploadId);
  if (!session || (session.status !== 'staging' && session.status !== 'completed')) return null;
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= session.totalChunks) {
    return null;
  }

  const { TRANSIT_BUCKET } = getCloudflareBindings();
  const key = `${session.r2Prefix}/part-${String(chunkIndex).padStart(5, '0')}`;

  if (TRANSIT_BUCKET) {
    const obj = await TRANSIT_BUCKET.get(key);
    if (!obj) return null;
    if (obj.body) {
      return { body: obj.body, size: typeof obj.size === 'number' ? obj.size : 0 };
    }
    const ab = await obj.arrayBuffer();
    return { body: new Uint8Array(ab), size: ab.byteLength };
  }

  const buf = getMemoryVault().transitBuffers.get(uploadId)?.get(chunkIndex);
  if (!buf) return null;
  return {
    body: new Uint8Array(buf.buffer as ArrayBuffer, buf.byteOffset, buf.byteLength),
    size: buf.byteLength,
  };
}

/**
 * Reassembles staged chunks and marks the session completed with a strict 30-minute
 * purge deadline (`expires_at = now + 1800s`) as a failsafe. Call `purgeTransitSessionNow`
 * right after parallel mirror fan-out finishes so R2 storage does not accumulate GB-days.
 */
export async function assembleAndPurgeTransitSession(
  uploadId: string
): Promise<{ session: TransitUploadSession; fileBuffer: Buffer } | null> {
  const session = await getTransitSession(uploadId);
  if (!session || session.status !== 'staging') return null;

  const { DB, TRANSIT_BUCKET } = getCloudflareBindings();
  const parts: Buffer[] = [];

  for (let i = 0; i < session.totalChunks; i += 1) {
    const key = `${session.r2Prefix}/part-${String(i).padStart(5, '0')}`;
    if (TRANSIT_BUCKET) {
      const obj = await TRANSIT_BUCKET.get(key);
      if (!obj) return null;
      parts.push(Buffer.from(await obj.arrayBuffer()));
    } else {
      const buf = getMemoryVault().transitBuffers.get(uploadId)?.get(i);
      if (!buf) return null;
      parts.push(buf);
    }
  }

  const fileBuffer = parts.length === 1 ? parts[0] : Buffer.concat(parts);
  parts.length = 0;

  const purgeAt = new Date(Date.now() + getTransitRetentionSeconds() * 1000).toISOString();

  session.status = 'completed';
  session.expiresAt = purgeAt;

  if (DB) {
    await DB.prepare(
      `UPDATE upload_transit_sessions SET status = 'completed', expires_at = ? WHERE upload_id = ?`
    )
      .bind(purgeAt, uploadId)
      .run();
  } else {
    getMemoryVault().transitSessions.set(uploadId, session);
  }

  return { session, fileBuffer };
}

/**
 * Immediately deletes staged transit chunks from R2 (or memory) once parallel fan-out
 * finishes or when the user cancels an upload, eliminating unnecessary R2 GB-day cost.
 */
export async function purgeTransitSessionNow(uploadId: string): Promise<boolean> {
  const session = await getTransitSession(uploadId);
  if (!session) return false;

  const { DB, TRANSIT_BUCKET } = getCloudflareBindings();
  const keys: string[] = [];
  const count = Math.max(session.totalChunks, session.uploadedChunks.length);
  for (let i = 0; i < count; i += 1) {
    keys.push(`${session.r2Prefix}/part-${String(i).padStart(5, '0')}`);
  }

  if (TRANSIT_BUCKET && keys.length > 0) {
    // Delete in batches of 500 to stay well within R2 delete batch limits
    for (let offset = 0; offset < keys.length; offset += 500) {
      await TRANSIT_BUCKET.delete(keys.slice(offset, offset + 500)).catch(() => {});
    }
  }

  const vault = getMemoryVault();
  vault.transitBuffers.delete(uploadId);
  session.status = 'aborted';

  if (DB) {
    await DB.prepare(
      `UPDATE upload_transit_sessions SET status = 'aborted' WHERE upload_id = ?`
    )
      .bind(uploadId)
      .run();
  } else {
    vault.transitSessions.set(uploadId, session);
  }

  return true;
}

export async function abortTransitSession(uploadId: string, ownerSub: string | null): Promise<boolean> {
  const session = await getTransitSession(uploadId);
  if (!session) return false;
  if (session.ownerSub && session.ownerSub !== ownerSub) {
    return false;
  }
  return purgeTransitSessionNow(uploadId);
}

/**
 * Sweeps and deletes all transit R2 chunks whose 30-minute post-upload or
 * abandonment TTL has elapsed. Called on every scheduled cron tick.
 */
export async function purgeExpiredTransitObjects(nowIso = new Date().toISOString()): Promise<number> {
  const { DB, TRANSIT_BUCKET } = getCloudflareBindings();
  let purgedCount = 0;

  if (DB) {
    const rows = await DB.prepare(
      `SELECT upload_id, r2_prefix, total_chunks
       FROM upload_transit_sessions
       WHERE status IN ('staging', 'completed') AND expires_at <= ?
       LIMIT 100`
    )
      .bind(nowIso)
      .all<{ upload_id: string; r2_prefix: string; total_chunks: number }>();

    for (const row of rows.results) {
      const keys: string[] = [];
      for (let i = 0; i < row.total_chunks; i += 1) {
        keys.push(`${row.r2_prefix}/part-${String(i).padStart(5, '0')}`);
      }
      if (TRANSIT_BUCKET && keys.length > 0) {
        await TRANSIT_BUCKET.delete(keys).catch(() => {});
      }
      await DB.prepare(
        `UPDATE upload_transit_sessions SET status = 'aborted' WHERE upload_id = ?`
      )
        .bind(row.upload_id)
        .run();
      purgedCount += 1;
    }
    return purgedCount;
  }

  const vault = getMemoryVault();
  for (const [uploadId, session] of vault.transitSessions.entries()) {
    if ((session.status === 'staging' || session.status === 'completed') && session.expiresAt <= nowIso) {
      vault.transitBuffers.delete(uploadId);
      session.status = 'aborted';
      purgedCount += 1;
    }
  }
  return purgedCount;
}

function safeJsonArray<T>(raw: string): T[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}
