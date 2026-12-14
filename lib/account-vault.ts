import { createHash, randomUUID } from 'node:crypto';
import { buildR2SingleFileKey, normalizeSha256Hex, verifySha256Diff } from './access-policy';
import { getCloudflareBindings, type R2UploadedPartLike } from './cf-env';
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
  contentSha256?: string | null;
  r2ObjectKey?: string | null;
  r2MultipartId?: string | null;
  uploadedParts?: R2UploadedPartLike[];
  deduplicated?: boolean;
}

interface R2BlobRefEntry {
  sha256: string;
  r2Key: string;
  totalSize: number;
  refCount: number;
  createdAt: string;
  expiresAt: string;
}

interface LocalVaultMemory {
  tokens: Map<string, StoredClientToken>;
  hostCreds: Map<string, StoredHostCredential>; // key: `${sub}:${hostId}`
  profiles: Map<string, SavedUploadProfile>;
  transitSessions: Map<string, TransitUploadSession>;
  transitBuffers: Map<string, Map<number, Buffer>>; // uploadId -> chunkIndex -> Buffer
  singleFileBuffers: Map<string, Buffer>; // r2ObjectKey -> single merged Buffer
  r2BlobRefs: Map<string, R2BlobRefEntry>; // sha256 -> ref-counted blob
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
      singleFileBuffers: new Map(),
      r2BlobRefs: new Map(),
    };
  }
  return gVault.__vzSharesAccountVault;
}

let d1TransitSchemaReady = false;

async function ensureTransitD1Schema(): Promise<void> {
  if (d1TransitSchemaReady) return;
  const { DB } = getCloudflareBindings();
  if (!DB) return;
  try {
    await DB.prepare(
      `CREATE TABLE IF NOT EXISTS r2_transit_blobs (
        sha256 TEXT PRIMARY KEY,
        r2_key TEXT NOT NULL,
        total_size INTEGER NOT NULL DEFAULT 0,
        ref_count INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )`
    ).run();

    const alterCols = [
      `ALTER TABLE upload_transit_sessions ADD COLUMN content_sha256 TEXT DEFAULT NULL`,
      `ALTER TABLE upload_transit_sessions ADD COLUMN r2_object_key TEXT DEFAULT NULL`,
      `ALTER TABLE upload_transit_sessions ADD COLUMN r2_multipart_id TEXT DEFAULT NULL`,
      `ALTER TABLE upload_transit_sessions ADD COLUMN uploaded_parts_json TEXT NOT NULL DEFAULT '[]'`,
      `ALTER TABLE upload_transit_sessions ADD COLUMN deduplicated INTEGER NOT NULL DEFAULT 0`,
    ];
    for (const sql of alterCols) {
      await DB.prepare(sql).run().catch(() => {});
    }
    d1TransitSchemaReady = true;
  } catch {
    // Allow retry
  }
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
// 4. Temporary Single-File R2 Transit with SHA-256 Deduplication & Ref-Counted Cleanup
//    Strict 30-minute (1800s) TTL after upload confirmation or abandonment.
// =========================

export function getTransitRetentionSeconds(): number {
  const configured = Number(process.env.TRANSIT_RETENTION_SECONDS || 1800);
  if (!Number.isFinite(configured) || configured < 60) return 1800;
  return Math.min(3600, Math.floor(configured));
}

async function checkExistingDeduplicatedBlob(
  contentSha256: string,
  expectedSize: number,
  expiresAt: string
): Promise<{ hit: boolean; r2Key: string }> {
  const r2Key = buildR2SingleFileKey(contentSha256);
  const nowIso = new Date().toISOString();
  const { DB, TRANSIT_BUCKET } = getCloudflareBindings();
  const vault = getMemoryVault();

  if (DB && TRANSIT_BUCKET) {
    try {
      await ensureTransitD1Schema();
      const row = await DB.prepare(
        `SELECT sha256, r2_key, total_size, ref_count, expires_at FROM r2_transit_blobs WHERE sha256 = ? LIMIT 1`
      )
        .bind(contentSha256)
        .first<{
          sha256: string;
          r2_key: string;
          total_size: number;
          ref_count: number;
          expires_at: string;
        }>();

      if (row && Number(row.total_size) === expectedSize && row.expires_at > nowIso) {
        const existsInR2 = TRANSIT_BUCKET.head
          ? await TRANSIT_BUCKET.head(row.r2_key).catch(() => null)
          : await TRANSIT_BUCKET.get(row.r2_key, { range: { offset: 0, length: 1 } }).catch(() => null);
        if (existsInR2) {
          await DB.prepare(
            `UPDATE r2_transit_blobs SET ref_count = ref_count + 1, expires_at = ? WHERE sha256 = ?`
          )
            .bind(expiresAt, contentSha256)
            .run()
            .catch(() => {});
          return { hit: true, r2Key: row.r2_key };
        }
      }
    } catch {
      // ignore & upload cleanly
    }
  } else if (!DB) {
    const ref = vault.r2BlobRefs.get(contentSha256);
    const buf = vault.singleFileBuffers.get(r2Key);
    if (ref && buf && buf.byteLength === expectedSize && ref.expiresAt > nowIso) {
      ref.refCount += 1;
      ref.expiresAt = expiresAt;
      return { hit: true, r2Key };
    }
  }

  return { hit: false, r2Key };
}

export async function initTransitSession(input: {
  ownerSub: string | null;
  fileName: string;
  mimeType: string;
  totalSize: number;
  chunkSize: number;
  totalChunks: number;
  targetHosts: string[];
  contentSha256?: string | null;
}): Promise<TransitUploadSession> {
  const uploadId = `tr_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const r2Prefix = `transit/${uploadId}`;
  const now = new Date();
  const ttlMs = getTransitRetentionSeconds() * 1000;
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();
  const normalizedSha = normalizeSha256Hex(input.contentSha256);

  let r2ObjectKey = normalizedSha ? buildR2SingleFileKey(normalizedSha) : `${r2Prefix}/single.bin`;
  let deduplicated = false;
  let uploadedChunks: number[] = [];
  let r2MultipartId: string | null = null;

  if (normalizedSha) {
    const dedup = await checkExistingDeduplicatedBlob(normalizedSha, input.totalSize, expiresAt);
    if (dedup.hit) {
      deduplicated = true;
      r2ObjectKey = dedup.r2Key;
      uploadedChunks = Array.from({ length: input.totalChunks }, (_, idx) => idx);
    }
  }

  const { DB, TRANSIT_BUCKET } = getCloudflareBindings();
  if (!deduplicated && TRANSIT_BUCKET?.createMultipartUpload && input.totalChunks > 1) {
    try {
      const mp = await TRANSIT_BUCKET.createMultipartUpload(r2ObjectKey, {
        httpMetadata: { contentType: input.mimeType || 'application/octet-stream' },
      });
      r2MultipartId = mp.uploadId;
    } catch {
      r2MultipartId = null;
    }
  }

  const session: TransitUploadSession = {
    uploadId,
    ownerSub: input.ownerSub,
    r2Prefix,
    fileName: input.fileName,
    mimeType: input.mimeType || 'application/octet-stream',
    totalSize: input.totalSize,
    chunkSize: input.chunkSize,
    totalChunks: input.totalChunks,
    uploadedChunks,
    targetHosts: input.targetHosts,
    status: 'staging',
    createdAt: now.toISOString(),
    expiresAt,
    contentSha256: normalizedSha,
    r2ObjectKey,
    r2MultipartId,
    uploadedParts: [],
    deduplicated,
  };

  if (DB) {
    await ensureTransitD1Schema();
    await DB.prepare(
      `INSERT INTO upload_transit_sessions
       (upload_id, owner_sub, r2_prefix, file_name, mime_type, total_size, chunk_size, total_chunks, uploaded_chunks_json, target_hosts_json, status, created_at, expires_at, content_sha256, r2_object_key, r2_multipart_id, uploaded_parts_json, deduplicated)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'staging', ?, ?, ?, ?, ?, '[]', ?)`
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
        JSON.stringify(uploadedChunks),
        JSON.stringify(session.targetHosts),
        session.createdAt,
        session.expiresAt,
        session.contentSha256 ?? null,
        session.r2ObjectKey ?? null,
        session.r2MultipartId ?? null,
        deduplicated ? 1 : 0
      )
      .run();
  } else {
    const vault = getMemoryVault();
    vault.transitSessions.set(uploadId, session);
    if (!deduplicated) {
      vault.transitBuffers.set(uploadId, new Map());
    }
  }

  return session;
}

export async function getTransitSession(uploadId: string): Promise<TransitUploadSession | null> {
  const { DB } = getCloudflareBindings();
  if (DB) {
    await ensureTransitD1Schema();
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
      contentSha256: row.content_sha256 ? String(row.content_sha256) : null,
      r2ObjectKey: row.r2_object_key ? String(row.r2_object_key) : null,
      r2MultipartId: row.r2_multipart_id ? String(row.r2_multipart_id) : null,
      uploadedParts: safeJsonArray<R2UploadedPartLike>(String(row.uploaded_parts_json || '[]')),
      deduplicated: Boolean(row.deduplicated),
    };
  }
  return getMemoryVault().transitSessions.get(uploadId) ?? null;
}

export async function storeTransitChunk(
  uploadId: string,
  chunkIndex: number,
  chunkData: Uint8Array | Buffer,
  expectedChunkSha256?: string | null
): Promise<TransitUploadSession | null> {
  const session = await getTransitSession(uploadId);
  if (!session || session.status !== 'staging') return null;

  if (expectedChunkSha256) {
    const actualChunkHash = createHash('sha256').update(chunkData).digest('hex');
    const diff = verifySha256Diff(expectedChunkSha256, actualChunkHash);
    if (!diff.matched) {
      throw new Error(`CHUNK_SHA256_MISMATCH:${chunkIndex}`);
    }
  }

  const { DB, TRANSIT_BUCKET } = getCloudflareBindings();
  const singleKey = session.r2ObjectKey || `${session.r2Prefix}/single.bin`;

  if (TRANSIT_BUCKET) {
    const view =
      chunkData instanceof Uint8Array
        ? new Uint8Array(chunkData.buffer as ArrayBuffer, chunkData.byteOffset, chunkData.byteLength)
        : new Uint8Array(chunkData);

    if (session.totalChunks === 1) {
      await TRANSIT_BUCKET.put(singleKey, view, {
        httpMetadata: { contentType: session.mimeType || 'application/octet-stream' },
      });
    } else if (session.r2MultipartId && TRANSIT_BUCKET.resumeMultipartUpload) {
      const mp = TRANSIT_BUCKET.resumeMultipartUpload(singleKey, session.r2MultipartId);
      const part = await mp.uploadPart(chunkIndex + 1, view);
      const nextParts = [
        ...(session.uploadedParts || []).filter((p) => p.partNumber !== part.partNumber),
        part,
      ].sort((a, b) => a.partNumber - b.partNumber);
      session.uploadedParts = nextParts;
    } else {
      const objectKey = `${session.r2Prefix}/part-${String(chunkIndex).padStart(5, '0')}`;
      await TRANSIT_BUCKET.put(objectKey, view, {
        httpMetadata: { contentType: 'application/octet-stream' },
      });
    }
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
      `UPDATE upload_transit_sessions SET uploaded_chunks_json = ?, uploaded_parts_json = ? WHERE upload_id = ?`
    )
      .bind(JSON.stringify(nextUploaded), JSON.stringify(session.uploadedParts || []), uploadId)
      .run();
  } else {
    getMemoryVault().transitSessions.set(uploadId, session);
  }

  return session;
}

/**
 * Completes R2 native multipart into strictly ONE deduplicated file in R2
 * (or merges memory buffers into a single object and drops staged chunk entries).
 */
export async function finalizeTransitSingleFile(
  uploadId: string
): Promise<{ session: TransitUploadSession | null; singleFileReady: boolean; r2ObjectKey: string | null }> {
  const session = await getTransitSession(uploadId);
  if (!session) return { session: null, singleFileReady: false, r2ObjectKey: null };

  const singleKey = session.r2ObjectKey || `${session.r2Prefix}/single.bin`;
  session.r2ObjectKey = singleKey;
  const { DB, TRANSIT_BUCKET } = getCloudflareBindings();
  const vault = getMemoryVault();

  if (session.deduplicated) {
    return { session, singleFileReady: true, r2ObjectKey: singleKey };
  }

  let singleFileReady = false;

  if (TRANSIT_BUCKET) {
    if (session.totalChunks === 1) {
      singleFileReady = true;
    } else if (
      session.r2MultipartId &&
      TRANSIT_BUCKET.resumeMultipartUpload &&
      (session.uploadedParts?.length || 0) === session.totalChunks
    ) {
      try {
        const mp = TRANSIT_BUCKET.resumeMultipartUpload(singleKey, session.r2MultipartId);
        await mp.complete(session.uploadedParts!);
        session.r2MultipartId = null;
        singleFileReady = true;
      } catch {
        singleFileReady = false;
      }
    }
  } else {
    const map = vault.transitBuffers.get(uploadId);
    if (map && map.size >= session.totalChunks) {
      const parts: Buffer[] = [];
      for (let i = 0; i < session.totalChunks; i += 1) {
        const buf = map.get(i);
        if (buf) parts.push(buf);
      }
      if (parts.length === session.totalChunks) {
        const merged = parts.length === 1 ? parts[0] : Buffer.concat(parts);
        vault.singleFileBuffers.set(singleKey, merged);
        vault.transitBuffers.delete(uploadId);
        singleFileReady = true;
      }
    }
  }

  if (singleFileReady && session.contentSha256) {
    const nowIso = new Date().toISOString();
    const ttlIso = new Date(Date.now() + getTransitRetentionSeconds() * 1000).toISOString();
    if (DB) {
      await ensureTransitD1Schema();
      await DB.prepare(
        `INSERT INTO r2_transit_blobs (sha256, r2_key, total_size, ref_count, created_at, expires_at)
         VALUES (?, ?, ?, 1, ?, ?)
         ON CONFLICT(sha256) DO UPDATE SET ref_count = ref_count + 1, expires_at = excluded.expires_at`
      )
        .bind(session.contentSha256, singleKey, session.totalSize, nowIso, ttlIso)
        .run()
        .catch(() => {});
    } else {
      const existingRef = vault.r2BlobRefs.get(session.contentSha256);
      vault.r2BlobRefs.set(session.contentSha256, {
        sha256: session.contentSha256,
        r2Key: singleKey,
        totalSize: session.totalSize,
        refCount: existingRef ? existingRef.refCount + 1 : 1,
        createdAt: existingRef?.createdAt || nowIso,
        expiresAt: ttlIso,
      });
    }
  }

  return { session, singleFileReady, r2ObjectKey: singleKey };
}

/**
 * Reads only the leading `maxBytes` (default 2 MiB) from the single R2 object or first chunk
 * so `.vz*` 6-matrix verification never buffers 95MB+ files inside Cloudflare Worker RAM.
 */
export async function readTransitHeaderBytes(
  uploadId: string,
  maxBytes = 2 * 1024 * 1024
): Promise<Uint8Array | null> {
  const session = await getTransitSession(uploadId);
  if (!session) return null;

  const { TRANSIT_BUCKET } = getCloudflareBindings();
  const singleKey = session.r2ObjectKey || `${session.r2Prefix}/single.bin`;

  if (TRANSIT_BUCKET) {
    const ranged = await TRANSIT_BUCKET.get(singleKey, {
      range: { offset: 0, length: maxBytes },
    }).catch(() => null);
    if (ranged) {
      const ab = await ranged.arrayBuffer();
      return new Uint8Array(ab).subarray(0, maxBytes);
    }
    const firstChunk = await TRANSIT_BUCKET.get(`${session.r2Prefix}/part-00000`, {
      range: { offset: 0, length: maxBytes },
    }).catch(() => null);
    if (firstChunk) {
      const ab = await firstChunk.arrayBuffer();
      return new Uint8Array(ab).subarray(0, maxBytes);
    }
    return null;
  }

  const vault = getMemoryVault();
  const singleBuf = vault.singleFileBuffers.get(singleKey);
  if (singleBuf) {
    return new Uint8Array(
      singleBuf.buffer as ArrayBuffer,
      singleBuf.byteOffset,
      Math.min(singleBuf.byteLength, maxBytes)
    );
  }
  const chunk0 = vault.transitBuffers.get(uploadId)?.get(0);
  if (!chunk0) return null;
  return new Uint8Array(
    chunk0.buffer as ArrayBuffer,
    chunk0.byteOffset,
    Math.min(chunk0.byteLength, maxBytes)
  );
}

/**
 * Streams the single deduplicated R2 file (for Hybrid Container `singleFileMode`).
 */
export async function readTransitSingleFileStream(
  uploadId: string
): Promise<{ body: ReadableStream<Uint8Array> | Uint8Array; size: number } | null> {
  const session = await getTransitSession(uploadId);
  if (!session || (session.status !== 'staging' && session.status !== 'completed')) return null;

  const { TRANSIT_BUCKET } = getCloudflareBindings();
  const singleKey = session.r2ObjectKey || `${session.r2Prefix}/single.bin`;

  if (TRANSIT_BUCKET) {
    const obj = await TRANSIT_BUCKET.get(singleKey).catch(() => null);
    if (!obj) return null;
    if (obj.body) {
      return { body: obj.body, size: typeof obj.size === 'number' ? obj.size : session.totalSize };
    }
    const ab = await obj.arrayBuffer();
    return { body: new Uint8Array(ab), size: ab.byteLength };
  }

  const buf = getMemoryVault().singleFileBuffers.get(singleKey);
  if (!buf) return null;
  return {
    body: new Uint8Array(buf.buffer as ArrayBuffer, buf.byteOffset, buf.byteLength),
    size: buf.byteLength,
  };
}

/**
 * Streams a single staged transit chunk directly from R2 (`obj.body`) or slices from the single R2 object
 * to a Hybrid Container without buffering the file in Cloudflare Worker RAM.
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
  const singleKey = session.r2ObjectKey || `${session.r2Prefix}/single.bin`;
  const partKey = `${session.r2Prefix}/part-${String(chunkIndex).padStart(5, '0')}`;
  const offset = chunkIndex * session.chunkSize;
  const expectedLength = Math.max(0, Math.min(session.chunkSize, session.totalSize - offset));

  if (TRANSIT_BUCKET) {
    const partObj = await TRANSIT_BUCKET.get(partKey).catch(() => null);
    if (partObj) {
      if (partObj.body) {
        return { body: partObj.body, size: typeof partObj.size === 'number' ? partObj.size : expectedLength };
      }
      const ab = await partObj.arrayBuffer();
      return { body: new Uint8Array(ab), size: ab.byteLength };
    }

    if (expectedLength > 0) {
      const rangeObj = await TRANSIT_BUCKET.get(singleKey, {
        range: { offset, length: expectedLength },
      }).catch(() => null);
      if (rangeObj) {
        if (rangeObj.body) {
          return {
            body: rangeObj.body,
            size: typeof rangeObj.size === 'number' ? rangeObj.size : expectedLength,
          };
        }
        const ab = await rangeObj.arrayBuffer();
        return { body: new Uint8Array(ab), size: ab.byteLength };
      }
    }
    return null;
  }

  const vault = getMemoryVault();
  const singleBuf = vault.singleFileBuffers.get(singleKey);
  if (singleBuf) {
    const slice = singleBuf.subarray(offset, Math.min(singleBuf.byteLength, offset + session.chunkSize));
    return {
      body: new Uint8Array(slice.buffer as ArrayBuffer, slice.byteOffset, slice.byteLength),
      size: slice.byteLength,
    };
  }

  const buf = vault.transitBuffers.get(uploadId)?.get(chunkIndex);
  if (!buf) return null;
  return {
    body: new Uint8Array(buf.buffer as ArrayBuffer, buf.byteOffset, buf.byteLength),
    size: buf.byteLength,
  };
}

/**
 * Reassembles staged chunks and marks the session completed with a strict 30-minute
 * purge deadline (`expires_at = now + 1800s`) as a failsafe.
 */
export async function assembleAndPurgeTransitSession(
  uploadId: string
): Promise<{ session: TransitUploadSession; fileBuffer: Buffer } | null> {
  const session = await getTransitSession(uploadId);
  if (!session || session.status !== 'staging') return null;

  const { DB, TRANSIT_BUCKET } = getCloudflareBindings();
  const singleKey = session.r2ObjectKey || `${session.r2Prefix}/single.bin`;
  const vault = getMemoryVault();
  let fileBuffer: Buffer | null = null;

  if (TRANSIT_BUCKET) {
    const singleObj = await TRANSIT_BUCKET.get(singleKey).catch(() => null);
    if (singleObj) {
      fileBuffer = Buffer.from(await singleObj.arrayBuffer());
    } else {
      const parts: Buffer[] = [];
      for (let i = 0; i < session.totalChunks; i += 1) {
        const key = `${session.r2Prefix}/part-${String(i).padStart(5, '0')}`;
        const obj = await TRANSIT_BUCKET.get(key);
        if (!obj) return null;
        parts.push(Buffer.from(await obj.arrayBuffer()));
      }
      fileBuffer = parts.length === 1 ? parts[0] : Buffer.concat(parts);
    }
  } else {
    const singleBuf = vault.singleFileBuffers.get(singleKey);
    if (singleBuf) {
      fileBuffer = singleBuf;
    } else {
      const parts: Buffer[] = [];
      for (let i = 0; i < session.totalChunks; i += 1) {
        const buf = vault.transitBuffers.get(uploadId)?.get(i);
        if (!buf) return null;
        parts.push(buf);
      }
      fileBuffer = parts.length === 1 ? parts[0] : Buffer.concat(parts);
    }
  }

  if (!fileBuffer) return null;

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
    vault.transitSessions.set(uploadId, session);
  }

  return { session, fileBuffer };
}

/**
 * Ref-counted cleanup of staged single-file / chunked transit objects from R2 (or memory).
 * Only deletes `r2ObjectKey` when no other active upload session still references the SHA-256 blob.
 */
export async function purgeTransitSessionNow(uploadId: string): Promise<boolean> {
  const session = await getTransitSession(uploadId);
  if (!session) return false;

  const { DB, TRANSIT_BUCKET } = getCloudflareBindings();
  const vault = getMemoryVault();
  const singleKey = session.r2ObjectKey || `${session.r2Prefix}/single.bin`;

  if (session.r2MultipartId && TRANSIT_BUCKET?.resumeMultipartUpload) {
    try {
      const mp = TRANSIT_BUCKET.resumeMultipartUpload(singleKey, session.r2MultipartId);
      await mp.abort();
    } catch {
      // Ignore abort errors on completed/expired multipart
    }
  }

  let shouldDeleteSingleObject = true;
  if (session.contentSha256) {
    if (DB) {
      try {
        await ensureTransitD1Schema();
        await DB.prepare(
          `UPDATE r2_transit_blobs SET ref_count = MAX(0, ref_count - 1) WHERE sha256 = ?`
        )
          .bind(session.contentSha256)
          .run();
        const refRow = await DB.prepare(
          `SELECT ref_count FROM r2_transit_blobs WHERE sha256 = ? LIMIT 1`
        )
          .bind(session.contentSha256)
          .first<{ ref_count: number }>();
        if (refRow && Number(refRow.ref_count) > 0) {
          shouldDeleteSingleObject = false;
        } else if (refRow) {
          await DB.prepare(`DELETE FROM r2_transit_blobs WHERE sha256 = ?`)
            .bind(session.contentSha256)
            .run()
            .catch(() => {});
        }
      } catch {
        // Fallback delete
      }
    } else {
      const ref = vault.r2BlobRefs.get(session.contentSha256);
      if (ref) {
        ref.refCount = Math.max(0, ref.refCount - 1);
        if (ref.refCount > 0) {
          shouldDeleteSingleObject = false;
        } else {
          vault.r2BlobRefs.delete(session.contentSha256);
        }
      }
    }
  }

  const keys: string[] = [];
  const count = Math.max(session.totalChunks, session.uploadedChunks.length);
  for (let i = 0; i < count; i += 1) {
    keys.push(`${session.r2Prefix}/part-${String(i).padStart(5, '0')}`);
  }
  if (shouldDeleteSingleObject && singleKey) {
    keys.push(singleKey);
  }

  if (TRANSIT_BUCKET && keys.length > 0) {
    for (let offset = 0; offset < keys.length; offset += 500) {
      await TRANSIT_BUCKET.delete(keys.slice(offset, offset + 500)).catch(() => {});
    }
  }

  vault.transitBuffers.delete(uploadId);
  if (shouldDeleteSingleObject && singleKey) {
    vault.singleFileBuffers.delete(singleKey);
  }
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
 * Sweeps and deletes all transit R2 chunks & expired deduplicated blobs whose 30-minute TTL has elapsed.
 */
export async function purgeExpiredTransitObjects(nowIso = new Date().toISOString()): Promise<number> {
  const { DB, TRANSIT_BUCKET } = getCloudflareBindings();
  let purgedCount = 0;

  if (DB) {
    await ensureTransitD1Schema();
    const rows = await DB.prepare(
      `SELECT upload_id, r2_prefix, r2_object_key, total_chunks
       FROM upload_transit_sessions
       WHERE status IN ('staging', 'completed') AND expires_at <= ?
       LIMIT 100`
    )
      .bind(nowIso)
      .all<{
        upload_id: string;
        r2_prefix: string;
        r2_object_key?: string | null;
        total_chunks: number;
      }>();

    for (const row of rows.results) {
      await purgeTransitSessionNow(row.upload_id);
      purgedCount += 1;
    }

    const expiredBlobs = await DB.prepare(
      `SELECT sha256, r2_key FROM r2_transit_blobs WHERE expires_at <= ? LIMIT 100`
    )
      .bind(nowIso)
      .all<{ sha256: string; r2_key: string }>();

    for (const blob of expiredBlobs.results) {
      if (TRANSIT_BUCKET) {
        await TRANSIT_BUCKET.delete(blob.r2_key).catch(() => {});
      }
      await DB.prepare(`DELETE FROM r2_transit_blobs WHERE sha256 = ?`)
        .bind(blob.sha256)
        .run()
        .catch(() => {});
    }

    return purgedCount;
  }

  const vault = getMemoryVault();
  for (const [uploadId, session] of vault.transitSessions.entries()) {
    if ((session.status === 'staging' || session.status === 'completed') && session.expiresAt <= nowIso) {
      await purgeTransitSessionNow(uploadId);
      purgedCount += 1;
    }
  }
  for (const [sha, ref] of vault.r2BlobRefs.entries()) {
    if (ref.expiresAt <= nowIso) {
      vault.singleFileBuffers.delete(ref.r2Key);
      vault.r2BlobRefs.delete(sha);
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
