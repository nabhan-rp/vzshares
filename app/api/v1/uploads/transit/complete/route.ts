import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  assembleAndPurgeTransitSession,
  authenticateBearerToken,
  getDecryptedHostKeysForUser,
  getTransitSession,
  purgeTransitSessionNow,
} from '@/lib/account-vault';
import { fanoutUploadToMirrors } from '@/lib/mirror-connectors';
import type { MirrorEntry } from '@/lib/shares-core';
import { createBundleAsync } from '@/lib/shares-store';
import { getSessionFromRequest, isSameOriginMutation } from '@/lib/vz-accounts';
import { inspectVzUploadBuffer, wrapVzFileAsZip } from '@/lib/vz-package-guard';
import { verifyVzPackageWithServiceBinding } from '@/lib/vz-service-bridge';

export async function POST(req: NextRequest) {
  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  if (!bearer && !isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Origin tidak valid.' }, { status: 403 });
  }
  const user = getSessionFromRequest(req);
  const ownerSub = bearer?.ownerSub ?? user?.sub ?? null;

  let body: {
    uploadId?: string;
    title?: string;
    password?: string;
    expiresInDays?: number | null;
    notes?: string;
    apiKeys?: Record<string, string>;
    wrapVzZip?: boolean;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 });
  }

  const uploadId = (body.uploadId || '').trim();
  if (!uploadId) {
    return NextResponse.json({ error: 'uploadId diperlukan.' }, { status: 400 });
  }

  const existingSession = await getTransitSession(uploadId);
  if (!existingSession || existingSession.status !== 'staging') {
    return NextResponse.json(
      { error: 'Potongan berkas belum lengkap atau sesi transit kedaluwarsa.' },
      { status: 400 }
    );
  }
  if (existingSession.ownerSub && existingSession.ownerSub !== ownerSub) {
    return NextResponse.json(
      { error: 'Anda tidak memiliki izin menyelesaikan sesi unggahan ini.' },
      { status: 403 }
    );
  }

  const assembled = await assembleAndPurgeTransitSession(uploadId);
  if (!assembled) {
    return NextResponse.json(
      { error: 'Potongan berkas belum lengkap atau sesi transit kedaluwarsa.' },
      { status: 400 }
    );
  }

  const { session } = assembled;
  let fileBuffer = assembled.fileBuffer;
  let effectiveFileName = session.fileName;
  let effectiveMimeType = session.mimeType;

  // Server-side VZ Desk `.vz*` 6-matrix protection enforcement on assembled chunked uploads
  const rawInspection = await inspectVzUploadBuffer(new Uint8Array(fileBuffer), effectiveFileName);
  const vzInspection = rawInspection.isVzFile
    ? await verifyVzPackageWithServiceBinding(rawInspection)
    : rawInspection;

  if (vzInspection.isVzFile && !vzInspection.allowedToUpload) {
    await purgeTransitSessionNow(uploadId).catch(() => {});
    const firstViolation = vzInspection.violations[0];
    return NextResponse.json(
      {
        error:
          firstViolation?.messageId ||
          'Unggahan berkas VZ Desk (.vz*) diblokir oleh matriks perlindungan 6-izin.',
        vzGuard: {
          extension: vzInspection.extension,
          matrix: vzInspection.matrix,
          violations: vzInspection.violations,
        },
      },
      { status: 403 }
    );
  }

  if (vzInspection.isVzFile && !vzInspection.isWrappedZip && body.wrapVzZip === true) {
    const wrapped = wrapVzFileAsZip(new Uint8Array(fileBuffer), effectiveFileName);
    fileBuffer = Buffer.from(wrapped.bytes);
    effectiveFileName = wrapped.fileName;
    effectiveMimeType = wrapped.mimeType;
  }

  const sha256 = createHash('sha256').update(fileBuffer).digest('hex');

  const storedHostKeys = ownerSub ? await getDecryptedHostKeysForUser(ownerSub) : {};
  const mergedKeys: Record<string, string> = {
    ...storedHostKeys,
    ...(body.apiKeys || {}),
  };

  let outcomes;
  try {
    outcomes = await fanoutUploadToMirrors({
      fileBuffer,
      fileName: effectiveFileName,
      mimeType: effectiveMimeType,
      hostIds: session.targetHosts,
      userApiKeys: mergedKeys,
    });
  } finally {
    // Immediate cleanup right after fan-out finishes so staged bytes don't accumulate daily storage cost
    await purgeTransitSessionNow(uploadId).catch(() => {});
  }

  const successfulMirrors = outcomes
    .filter((o) => o.ok && o.mirror)
    .map((o) => o.mirror as MirrorEntry);

  if (successfulMirrors.length === 0) {
    return NextResponse.json(
      {
        error: 'Semua mirror tujuan tidak dapat dihubungi saat ini.',
        outcomes: outcomes.map((o) => ({ hostId: o.hostId, hostName: o.hostName, ok: o.ok, error: o.error })),
      },
      { status: 502 }
    );
  }

  const bundle = await createBundleAsync({
    title: (body.title || effectiveFileName).trim().slice(0, 120),
    fileName: effectiveFileName,
    fileSizeBytes: fileBuffer.length,
    mimeType: effectiveMimeType,
    sha256,
    expiresInDays: body.expiresInDays ?? null,
    ownerSub,
    ownerLabel: user?.name || (bearer ? `API (${bearer.label})` : 'Anonim'),
    password: body.password,
    notes: body.notes,
    mirrors: successfulMirrors,
  });

  return NextResponse.json(
    {
      bundle,
      outcomes: outcomes.map((o) => ({
        hostId: o.hostId,
        hostName: o.hostName,
        ok: o.ok,
        url: o.mirror?.url,
        latencyMs: o.mirror?.latencyMs,
        error: o.error,
      })),
    },
    { status: 201 }
  );
}
