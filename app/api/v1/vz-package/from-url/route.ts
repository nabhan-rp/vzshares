import { createHash, randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateBearerToken, getDecryptedHostKeysForUser } from '@/lib/account-vault';
import { fanoutUploadToMirrors } from '@/lib/mirror-connectors';
import type { MirrorEntry } from '@/lib/shares-core';
import { createBundleAsync } from '@/lib/shares-store';
import { computeEffectiveUploadLimit } from '@/lib/upload-router';
import { getSessionFromRequest, isSameOriginMutation } from '@/lib/vz-accounts';
import {
  normalizeAllowedEmails,
  type ShareAccessMode,
  type SharePrivacyPreset,
  type ShareVisibility,
} from '@/lib/access-policy';
import { ingestVzDeskLinkToPackage } from '@/lib/vz-desk-url-ingest';
import { wrapVzFileAsZip } from '@/lib/vz-package-guard';

interface FromUrlRequestBody {
  url?: string;
  action?: 'inspect' | 'download' | 'publish';
  wrapVzZip?: boolean;
  includeSourceUrl?: boolean;
  hostIds?: string[];
  hosts?: string | string[];
  slug?: string;
  title?: string;
  password?: string;
  privacyPreset?: SharePrivacyPreset;
  visibility?: ShareVisibility;
  accessMode?: ShareAccessMode;
  allowedEmails?: string[] | string;
  requireKey?: boolean;
  expiresInDays?: number | null;
  notes?: string;
  apiKeys?: Record<string, string>;
}

function normalizeHostIds(body: FromUrlRequestBody): string[] {
  if (Array.isArray(body.hostIds)) {
    return Array.from(new Set(body.hostIds.map((s) => String(s).trim()).filter(Boolean))).slice(0, 20);
  }
  if (Array.isArray(body.hosts)) {
    return Array.from(new Set(body.hosts.map((s) => String(s).trim()).filter(Boolean))).slice(0, 20);
  }
  if (typeof body.hosts === 'string' && body.hosts.trim()) {
    return Array.from(
      new Set(
        body.hosts
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      )
    ).slice(0, 20);
  }
  return ['vzfiles', 'catbox', 'litterbox', 'tmpfiles', 'uguu'];
}

function sanitizeDownloadFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'dokumen-vz.vzdoc';
}

export async function POST(req: NextRequest) {
  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  if (!bearer && !isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  let body: FromUrlRequestBody;
  try {
    body = (await req.json()) as FromUrlRequestBody;
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  if (!rawUrl) {
    return NextResponse.json(
      { error: 'Masukkan tautan berbagi VZ Desk atau VZ Library yang valid.' },
      { status: 400 }
    );
  }

  const action = body.action === 'download' || body.action === 'publish' ? body.action : 'inspect';
  const wrapVzZip = Boolean(body.wrapVzZip);

  const ingest = await ingestVzDeskLinkToPackage({ rawUrl });

  if (!ingest.ok || !ingest.packageBytes || !ingest.inspection) {
    return NextResponse.json(
      {
        error: ingest.error || 'Tautan VZ Desk tidak dapat diproses.',
        inspection: ingest.inspection,
        sourceLabel: ingest.sourceLabel,
        canonicalSourceUrl: ingest.canonicalSourceUrl,
      },
      { status: ingest.statusCode || 403 }
    );
  }

  const wrappedPreview =
    !ingest.inspection.isWrappedZip
      ? wrapVzFileAsZip(ingest.packageBytes, ingest.fileName)
      : {
          fileName: ingest.fileName,
          mimeType: ingest.mimeType,
          bytes: ingest.packageBytes,
        };

  if (action === 'inspect') {
    return NextResponse.json({
      inspection: ingest.inspection,
      canonicalSourceUrl: ingest.canonicalSourceUrl,
      sourceLabel: ingest.sourceLabel,
      fileName: ingest.fileName,
      mimeType: ingest.mimeType,
      fileSizeBytes: ingest.fileSizeBytes,
      wrappedFileName: wrappedPreview.fileName,
      wrappedMimeType: wrappedPreview.mimeType,
      wrappedSizeBytes: wrappedPreview.bytes.byteLength,
    });
  }

  const effectiveBytes =
    wrapVzZip && !ingest.inspection.isWrappedZip ? wrappedPreview.bytes : ingest.packageBytes;
  const effectiveFileName =
    wrapVzZip && !ingest.inspection.isWrappedZip ? wrappedPreview.fileName : ingest.fileName;
  const effectiveMimeType =
    wrapVzZip && !ingest.inspection.isWrappedZip ? wrappedPreview.mimeType : ingest.mimeType;

  if (action === 'download') {
    const safeName = sanitizeDownloadFilename(effectiveFileName);
    const arrayBuffer = new ArrayBuffer(effectiveBytes.byteLength);
    new Uint8Array(arrayBuffer).set(effectiveBytes);

    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': effectiveMimeType || 'application/octet-stream',
        'Content-Disposition': `attachment; filename="${safeName}"`,
        'Content-Length': String(effectiveBytes.byteLength),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    });
  }

  // Action === 'publish': fan out packaged `.vz*` or `.vz*.zip` to selected mirrors & create share bundle
  const hostIds = normalizeHostIds(body);
  if (hostIds.length === 0) {
    return NextResponse.json(
      { error: 'Pilih minimal satu endpoint mirror tujuan.' },
      { status: 400 }
    );
  }

  const dynamicLimit = computeEffectiveUploadLimit(hostIds);
  if (dynamicLimit.maxBytes !== null && effectiveBytes.byteLength > dynamicLimit.maxBytes) {
    return NextResponse.json(
      {
        error: dynamicLimit.limitingHost
          ? `Ukuran paket (${effectiveBytes.byteLength} B) melebihi batas ${dynamicLimit.maxLabel} dari ${dynamicLimit.limitingHost.name}.`
          : `Ukuran paket melebihi batas ${dynamicLimit.maxLabel} untuk mirror terpilih.`,
      },
      { status: 413 }
    );
  }

  const user = getSessionFromRequest(req);
  const ownerSub = bearer?.ownerSub ?? user?.sub ?? null;
  const ownerLabel = user?.name || (bearer ? `API (${bearer.label})` : 'Anonim');

  const storedKeys = ownerSub ? await getDecryptedHostKeysForUser(ownerSub) : {};
  const userApiKeys: Record<string, string> = { ...storedKeys };
  if (body.apiKeys && typeof body.apiKeys === 'object') {
    for (const [k, v] of Object.entries(body.apiKeys)) {
      if (typeof v === 'string' && v.trim()) {
        userApiKeys[k] = v.trim();
      }
    }
  }

  const fileBuffer = Buffer.from(effectiveBytes);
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
        error:
          'Semua mirror tujuan menolak atau tidak dapat dijangkau saat ini. Coba pilih endpoint lain.',
        outcomes: outcomes.map((o) => ({
          hostId: o.hostId,
          hostName: o.hostName,
          ok: o.ok,
          error: o.error,
        })),
      },
      { status: 502 }
    );
  }

  const includeSourceUrl = body.includeSourceUrl !== false;
  const combinedMirrors: MirrorEntry[] = [...successfulMirrors];
  if (includeSourceUrl) {
    const sourceHost = new URL(ingest.canonicalSourceUrl).hostname;
    combinedMirrors.push({
      id: `m-${randomUUID().slice(0, 8)}`,
      hostId: 'vzdesk',
      hostName: `${ingest.sourceLabel} (Asli)`,
      domain: sourceHost,
      url: ingest.canonicalSourceUrl,
      status: 'alive',
      httpStatus: 200,
      latencyMs: 0,
      lastCheckedAt: new Date().toISOString(),
      retention: 'Sesuai VZ Desk',
    });
  }

  const expiresRaw = Number(body.expiresInDays ?? 0);
  const expiresInDays = Number.isFinite(expiresRaw) && expiresRaw > 0 ? Math.min(365, expiresRaw) : null;
  const resolvedTitle =
    (typeof body.title === 'string' && body.title.trim()) ||
    ingest.inspection.title ||
    effectiveFileName;

  const trimmedPassword =
    typeof body.password === 'string' && body.password.trim() ? body.password.trim().slice(0, 80) : undefined;
  if (
    (body.privacyPreset === 'public_locked' || body.privacyPreset === 'stealth_locked') &&
    !trimmedPassword
  ) {
    return NextResponse.json(
      { error: 'Mode privasi terkunci (PIN) mewajibkan kata sandi/PIN.' },
      { status: 400 }
    );
  }

  let bundle;
  try {
    bundle = await createBundleAsync({
      slug: typeof body.slug === 'string' && body.slug.trim() ? body.slug.trim().slice(0, 64) : undefined,
      title: resolvedTitle.slice(0, 120),
      fileName: effectiveFileName,
      fileSizeBytes: fileBuffer.length,
      mimeType: effectiveMimeType,
      sha256,
      expiresInDays,
      ownerSub,
      ownerLabel,
      password: trimmedPassword,
      privacyPreset: body.privacyPreset,
      visibility: body.visibility,
      accessMode: body.accessMode,
      allowedEmails: normalizeAllowedEmails(body.allowedEmails),
      requireKey: Boolean(body.requireKey),
      notes: typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim().slice(0, 500) : undefined,
      mirrors: combinedMirrors,
    });
  } catch (slugErr) {
    return NextResponse.json(
      { error: slugErr instanceof Error ? slugErr.message : 'Slug kustom tidak tersedia.' },
      { status: 409 }
    );
  }

  return NextResponse.json(
    {
      bundle,
      sourceIncluded: includeSourceUrl,
      canonicalSourceUrl: ingest.canonicalSourceUrl,
      inspection: ingest.inspection,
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
