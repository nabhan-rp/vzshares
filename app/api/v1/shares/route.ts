import { createHash, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateBearerToken, getDecryptedHostKeysForUser } from '@/lib/account-vault';
import { HOST_MAP } from '@/lib/hosts-registry';
import { fanoutUploadToMirrors, probeBundleMirrors } from '@/lib/mirror-connectors';
import { validateSafePublicUrl, type MirrorEntry } from '@/lib/shares-core';
import { createBundleAsync, getCronSnapshotAsync, listBundlesAsync } from '@/lib/shares-store';
import {
  computeEffectiveUploadLimit,
  DIRECT_WORKER_MAX_BYTES,
} from '@/lib/upload-router';
import { getSessionFromRequest, isSameOriginMutation } from '@/lib/vz-accounts';
import {
  inspectVzUploadBuffer,
  wrapVzFileAsZip,
} from '@/lib/vz-package-guard';
import { verifyVzPackageWithServiceBinding } from '@/lib/vz-service-bridge';

export async function GET(req: NextRequest) {
  const mineOnly = req.nextUrl.searchParams.get('mine') === 'true';
  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  const user = getSessionFromRequest(req);
  const effectiveSub = bearer?.ownerSub ?? user?.sub ?? null;
  const [bundles, cron] = await Promise.all([
    listBundlesAsync(mineOnly && effectiveSub ? effectiveSub : null),
    getCronSnapshotAsync(),
  ]);

  return NextResponse.json({
    total: bundles.length,
    cron,
    bundles,
  });
}

export async function POST(req: NextRequest) {
  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  if (!bearer && !isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  const user = getSessionFromRequest(req);
  const ownerSub = bearer?.ownerSub ?? user?.sub ?? null;
  const ownerLabel = user?.name || (bearer ? `API (${bearer.label})` : 'Anonim');
  const contentType = (req.headers.get('content-type') || '').toLowerCase();

  // Mode 1: Direct Zero-Hop Multipart File Upload (<= 10 MiB, skips R2 completely)
  if (contentType.includes('multipart/form-data')) {
    try {
      const form = await req.formData();
      const file = form.get('file');
      if (!(file instanceof File) || file.size <= 0) {
        return NextResponse.json({ error: 'Pilih berkas yang valid untuk diunggah.' }, { status: 400 });
      }

      const title = String(form.get('title') || file.name).trim().slice(0, 120);
      const notes = String(form.get('notes') || '').trim().slice(0, 500);
      const password = String(form.get('password') || '').trim().slice(0, 80);
      const expiresRaw = Number(form.get('expiresInDays') || 0);
      const expiresInDays = Number.isFinite(expiresRaw) && expiresRaw > 0 ? Math.min(365, expiresRaw) : null;
      const hostsRaw = String(form.get('hosts') || 'vzfiles,catbox,litterbox,tmpfiles,uguu');
      const hostIds = hostsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      if (hostIds.length === 0) {
        return NextResponse.json({ error: 'Pilih minimal satu endpoint mirror tujuan.' }, { status: 400 });
      }

      // Server-side dynamic mirror limit check
      const dynamicLimit = computeEffectiveUploadLimit(hostIds);
      if (dynamicLimit.maxBytes !== null && file.size > dynamicLimit.maxBytes) {
        return NextResponse.json(
          {
            error: dynamicLimit.limitingHost
              ? `Ukuran berkas melebihi batas ${dynamicLimit.maxLabel} dari ${dynamicLimit.limitingHost.name}.`
              : `Ukuran berkas melebihi batas ${dynamicLimit.maxLabel} untuk pilihan mirror saat ini.`,
          },
          { status: 413 }
        );
      }

      if (file.size > DIRECT_WORKER_MAX_BYTES) {
        return NextResponse.json(
          { error: 'Berkas > 10 MB otomatis membutuhkan unggahan bertahap (/api/v1/uploads/transit).' },
          { status: 413 }
        );
      }

      const storedKeys = ownerSub ? await getDecryptedHostKeysForUser(ownerSub) : {};
      const userApiKeys: Record<string, string> = { ...storedKeys };
      const apiKeysRaw = form.get('apiKeys');
      if (typeof apiKeysRaw === 'string' && apiKeysRaw.trim()) {
        try {
          const parsed = JSON.parse(apiKeysRaw) as Record<string, unknown>;
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof v === 'string' && v.trim()) {
              userApiKeys[k] = v.trim();
            }
          }
        } catch {
          // Ignore malformed optional API keys map
        }
      }

      const wrapVzZipFlag = String(form.get('wrapVzZip') || '').toLowerCase() === 'true';
      let effectiveFileName = file.name;
      let effectiveMimeType = file.type || 'application/octet-stream';
      let fileBuffer = Buffer.from(await file.arrayBuffer());

      // Server-side VZ Desk `.vz*` 6-matrix protection guardrail (zero client bypass)
      const rawInspection = await inspectVzUploadBuffer(
        new Uint8Array(fileBuffer.buffer, fileBuffer.byteOffset, fileBuffer.byteLength),
        effectiveFileName
      );
      const vzInspection = rawInspection.isVzFile
        ? await verifyVzPackageWithServiceBinding(rawInspection)
        : rawInspection;

      if (vzInspection.isVzFile && !vzInspection.allowedToUpload) {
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

      // Optional automatic `.vz*.zip` wrapping for mirrors that reject custom extensions
      if (vzInspection.isVzFile && !vzInspection.isWrappedZip && wrapVzZipFlag) {
        const wrapped = wrapVzFileAsZip(
          new Uint8Array(fileBuffer.buffer, fileBuffer.byteOffset, fileBuffer.byteLength),
          effectiveFileName
        );
        fileBuffer = Buffer.from(wrapped.bytes);
        effectiveFileName = wrapped.fileName;
        effectiveMimeType = wrapped.mimeType;
      }

      const sha256 = createHash('sha256').update(fileBuffer).digest('hex');

      const outcomes = await fanoutUploadToMirrors({
        fileBuffer,
        fileName: effectiveFileName,
        mimeType: effectiveMimeType,
        hostIds,
        userApiKeys,
      });

      const successfulMirrors = outcomes
        .filter((o) => o.ok && o.mirror)
        .map((o) => o.mirror as MirrorEntry);

      if (successfulMirrors.length === 0) {
        return NextResponse.json(
          {
            error: 'Semua mirror publik menolak atau tidak dapat dijangkau saat ini. Coba pilih host lain atau gunakan mode Tautan Mirror.',
            outcomes: outcomes.map((o) => ({ hostId: o.hostId, hostName: o.hostName, ok: o.ok, error: o.error })),
          },
          { status: 502 }
        );
      }

      const bundle = await createBundleAsync({
        title,
        fileName: effectiveFileName,
        fileSizeBytes: fileBuffer.length,
        mimeType: effectiveMimeType,
        sha256,
        expiresInDays,
        ownerSub,
        ownerLabel,
        password: password || undefined,
        notes: notes || undefined,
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
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Kesalahan internal server saat mengunggah.';
      return NextResponse.json(
        { error: `Gagal memproses unggahan di server: ${detail}` },
        { status: 500 }
      );
    }
  }

  // Mode 2: JSON Multi-Mirror URL Bundle Creation
  let body: {
    title?: string;
    fileName?: string;
    fileSizeBytes?: number;
    mimeType?: string;
    password?: string;
    notes?: string;
    expiresInDays?: number | null;
    verifyNow?: boolean;
    mirrors?: Array<{ hostId?: string; hostName?: string; url: string }>;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  if (!Array.isArray(body.mirrors) || body.mirrors.length === 0) {
    return NextResponse.json({ error: 'Masukkan minimal satu URL mirror publik yang valid.' }, { status: 400 });
  }
  if (body.mirrors.length > 50) {
    return NextResponse.json({ error: 'Maksimal 50 mirror per bundel.' }, { status: 400 });
  }

  const mirrorEntries: MirrorEntry[] = [];
  for (const raw of body.mirrors) {
    const check = validateSafePublicUrl(raw.url);
    if (!check.valid || !check.normalizedUrl || !check.hostname) {
      return NextResponse.json(
        { error: `URL mirror tidak valid (${raw.url}): ${check.reason || 'ditolak'}` },
        { status: 400 }
      );
    }

    const matchedHost =
      (raw.hostId && HOST_MAP[raw.hostId]) ||
      Object.values(HOST_MAP).find((h) => check.hostname === h.domain || check.hostname?.endsWith(`.${h.domain}`));

    mirrorEntries.push({
      id: `m-${randomUUID().slice(0, 8)}`,
      hostId: matchedHost?.id || raw.hostId || 'custom',
      hostName: raw.hostName?.trim() || matchedHost?.name || check.hostname,
      domain: matchedHost?.domain || check.hostname,
      url: check.normalizedUrl,
      status: 'unchecked',
      httpStatus: null,
      latencyMs: null,
      lastCheckedAt: null,
      retention: matchedHost?.retention || 'Sesuai host',
    });
  }

  const checkedMirrors = body.verifyNow === false ? mirrorEntries : await probeBundleMirrors(mirrorEntries);

  const fileName = (body.fileName || '').trim() || 'berkas-mirror.bin';
  const title = (body.title || '').trim() || fileName;

  const bundle = await createBundleAsync({
    title: title.slice(0, 120),
    fileName: fileName.slice(0, 180),
    fileSizeBytes: Number(body.fileSizeBytes) || 0,
    mimeType: body.mimeType || 'application/octet-stream',
    expiresInDays: body.expiresInDays ?? null,
    ownerSub,
    ownerLabel,
    password: body.password,
    notes: body.notes,
    mirrors: checkedMirrors,
  });

  return NextResponse.json({ bundle }, { status: 201 });
}
