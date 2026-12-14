import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  abortTransitSession,
  authenticateBearerToken,
  getTransitSession,
  initTransitSession,
  readTransitChunkStream,
  readTransitSingleFileStream,
  storeTransitChunk,
} from '@/lib/account-vault';
import { getCloudflareBindings } from '@/lib/cf-env';
import {
  clampTransitChunkBytes,
  computeEffectiveUploadLimit,
  DESKTOP_CHUNK_BYTES,
  MAX_R2_UPLOAD_PARTS,
  R2_TRANSIT_MAX_BYTES,
} from '@/lib/upload-router';
import { getSessionFromRequest, isSameOriginMutation } from '@/lib/vz-accounts';

function constantTimeMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function isAuthorizedInternalContainer(req: NextRequest): boolean {
  const cfEnv = getCloudflareBindings();
  const fanoutSecret = (
    process.env.AZURE_FANOUT_WORKER_SECRET ||
    cfEnv.AZURE_FANOUT_WORKER_SECRET ||
    ''
  ).trim();
  const rpcSecret = (
    process.env.INTERNAL_RPC_SECRET ||
    cfEnv.INTERNAL_RPC_SECRET ||
    ''
  ).trim();

  const authHeader = (req.headers.get('authorization') || '').trim();
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  if (bearerMatch && fanoutSecret && constantTimeMatch(bearerMatch[1].trim(), fanoutSecret)) {
    return true;
  }

  const internalHeader = (
    req.headers.get('x-vz-internal-secret') ||
    req.headers.get('x-vz-service-secret') ||
    ''
  ).trim();
  if (internalHeader && rpcSecret && constantTimeMatch(internalHeader, rpcSecret)) {
    return true;
  }

  return false;
}

/**
 * Authenticated zero-buffer R2 stream for Hybrid Container fan-out workers
 * (Azure Container Apps & Cloudflare Containers), supporting both single-file deduplicated
 * objects (`singleFile=1`) and per-chunk fallback (`chunkIndex=...`).
 */
export async function GET(req: NextRequest) {
  if (!isAuthorizedInternalContainer(req)) {
    return NextResponse.json({ error: 'Tidak memiliki izin akses stream transit.' }, { status: 401 });
  }

  const uploadId = (req.nextUrl.searchParams.get('uploadId') || '').trim();
  if (!uploadId) {
    return NextResponse.json({ error: 'Parameter uploadId diperlukan.' }, { status: 400 });
  }

  if (req.nextUrl.searchParams.get('singleFile') === '1') {
    const single = await readTransitSingleFileStream(uploadId);
    if (!single) {
      return NextResponse.json({ error: 'Berkas transit tunggal tidak ditemukan.' }, { status: 404 });
    }
    const headers = new Headers({
      'Content-Type': 'application/octet-stream',
      'Cache-Control': 'private, no-store',
    });
    if (single.size > 0) {
      headers.set('Content-Length', String(single.size));
    }
    return new Response(single.body as BodyInit, {
      status: 200,
      headers,
    });
  }

  const chunkIndex = Number(req.nextUrl.searchParams.get('chunkIndex'));
  if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= MAX_R2_UPLOAD_PARTS) {
    return NextResponse.json({ error: 'Parameter uploadId atau chunkIndex tidak valid.' }, { status: 400 });
  }

  const chunk = await readTransitChunkStream(uploadId, chunkIndex);
  if (!chunk) {
    return NextResponse.json({ error: 'Potongan berkas tidak ditemukan.' }, { status: 404 });
  }

  const headers = new Headers({
    'Content-Type': 'application/octet-stream',
    'Cache-Control': 'private, no-store',
  });
  if (chunk.size > 0) {
    headers.set('Content-Length', String(chunk.size));
  }

  return new Response(chunk.body as BodyInit, {
    status: 200,
    headers,
  });
}

export async function POST(req: NextRequest) {
  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  if (!bearer && !isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Origin tidak valid.' }, { status: 403 });
  }
  const user = getSessionFromRequest(req);

  let body: {
    fileName?: string;
    mimeType?: string;
    totalSize?: number;
    chunkSize?: number;
    totalChunks?: number;
    targetHosts?: string[];
    contentSha256?: string;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Payload inisialisasi tidak valid.' }, { status: 400 });
  }

  const targetHosts =
    Array.isArray(body.targetHosts) && body.targetHosts.length > 0
      ? body.targetHosts.slice(0, 20)
      : ['vzfiles', 'catbox', 'litterbox'];

  const totalSize = Math.max(0, Number(body.totalSize) || 0);
  if (totalSize <= 0) {
    return NextResponse.json({ error: 'Ukuran berkas harus lebih dari 0 byte.' }, { status: 400 });
  }
  if (totalSize > R2_TRANSIT_MAX_BYTES) {
    return NextResponse.json(
      { error: 'Ukuran berkas melebihi batas unggahan bertahap (5 GB).' },
      { status: 413 }
    );
  }

  const dynamicLimit = computeEffectiveUploadLimit(targetHosts);
  if (dynamicLimit.maxBytes !== null && totalSize > dynamicLimit.maxBytes) {
    return NextResponse.json(
      {
        error: dynamicLimit.limitingHost
          ? `Ukuran berkas melebihi batas ${dynamicLimit.maxLabel} dari ${dynamicLimit.limitingHost.name}.`
          : `Ukuran berkas melebihi batas ${dynamicLimit.maxLabel} untuk pilihan mirror saat ini.`,
      },
      { status: 413 }
    );
  }

  // Clamp chunk size into timeout-safe [5 MiB, 10 MiB] range
  const chunkSize = clampTransitChunkBytes(body.chunkSize ?? DESKTOP_CHUNK_BYTES);
  const expectedChunks = Math.ceil(totalSize / chunkSize);
  if (expectedChunks > MAX_R2_UPLOAD_PARTS) {
    return NextResponse.json(
      { error: 'Jumlah potongan melebihi batas maksimum sesi unggah.' },
      { status: 400 }
    );
  }

  const totalChunks = Math.max(1, Math.min(MAX_R2_UPLOAD_PARTS, expectedChunks));

  const session = await initTransitSession({
    ownerSub: bearer?.ownerSub ?? user?.sub ?? null,
    fileName: (body.fileName || 'berkas.bin').slice(0, 180),
    mimeType: body.mimeType || 'application/octet-stream',
    totalSize,
    chunkSize,
    totalChunks,
    targetHosts,
    contentSha256: typeof body.contentSha256 === 'string' ? body.contentSha256 : null,
  });

  return NextResponse.json(
    {
      uploadId: session.uploadId,
      chunkSize: session.chunkSize,
      totalChunks: session.totalChunks,
      deduplicated: Boolean(session.deduplicated),
      r2ObjectKey: session.r2ObjectKey || undefined,
      expiresAt: session.expiresAt,
    },
    { status: 201 }
  );
}

export async function PUT(req: NextRequest) {
  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  if (!bearer && !isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Origin tidak valid.' }, { status: 403 });
  }
  const user = getSessionFromRequest(req);
  const callerSub = bearer?.ownerSub ?? user?.sub ?? null;

  const uploadId = req.nextUrl.searchParams.get('uploadId') || '';
  const chunkIndex = Number(req.nextUrl.searchParams.get('chunkIndex'));
  if (!uploadId || !Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= MAX_R2_UPLOAD_PARTS) {
    return NextResponse.json({ error: 'Parameter uploadId atau chunkIndex tidak valid.' }, { status: 400 });
  }

  const existingSession = await getTransitSession(uploadId);
  if (!existingSession || existingSession.status !== 'staging') {
    return NextResponse.json({ error: 'Sesi unggahan tidak ditemukan atau sudah selesai.' }, { status: 404 });
  }
  if (existingSession.ownerSub && existingSession.ownerSub !== callerSub) {
    return NextResponse.json({ error: 'Anda tidak memiliki izin mengakses sesi unggahan ini.' }, { status: 403 });
  }

  const rawBytes = new Uint8Array(await req.arrayBuffer());
  if (rawBytes.byteLength === 0 || rawBytes.byteLength > DESKTOP_CHUNK_BYTES) {
    return NextResponse.json({ error: 'Ukuran potongan berkas tidak valid.' }, { status: 413 });
  }

  const expectedChunkSha256 = (req.headers.get('x-chunk-sha256') || '').trim() || null;

  try {
    const updated = await storeTransitChunk(uploadId, chunkIndex, rawBytes, expectedChunkSha256);
    if (!updated) {
      return NextResponse.json({ error: 'Sesi unggahan tidak ditemukan atau sudah selesai.' }, { status: 404 });
    }

    return NextResponse.json({
      ok: true,
      uploadId: updated.uploadId,
      uploadedChunks: updated.uploadedChunks,
      totalChunks: updated.totalChunks,
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('CHUNK_SHA256_MISMATCH:')) {
      return NextResponse.json(
        { error: `Verifikasi SHA-256 potongan #${chunkIndex + 1} gagal (data rusak saat transfer).` },
        { status: 422 }
      );
    }
    throw err;
  }
}

export async function DELETE(req: NextRequest) {
  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  if (!bearer && !isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Origin tidak valid.' }, { status: 403 });
  }

  const user = getSessionFromRequest(req);
  const ownerSub = bearer?.ownerSub ?? user?.sub ?? null;
  const uploadId = (req.nextUrl.searchParams.get('uploadId') || '').trim();
  if (!uploadId) {
    return NextResponse.json({ error: 'uploadId diperlukan.' }, { status: 400 });
  }

  const aborted = await abortTransitSession(uploadId, ownerSub);
  return NextResponse.json({ ok: aborted, uploadId });
}
