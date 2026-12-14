import { NextRequest, NextResponse } from 'next/server';
import { authenticateBearerToken } from '@/lib/account-vault';
import {
  evaluateShareAccess,
  type ShareAccessPolicySubject,
} from '@/lib/access-policy';
import {
  selectPrimaryFailoverMirror,
  validateSafePublicUrl,
  type ShareBundle,
} from '@/lib/shares-core';
import {
  getRawBundleAsync,
  getSlugTombstoneAsync,
  incrementBundleDownloadsAsync,
  verifyAndConsumeShareAccessKeyAsync,
  verifyPassphrase,
} from '@/lib/shares-store';
import { getSessionFromRequest } from '@/lib/vz-accounts';

function toPolicySubject(raw: ShareBundle): ShareAccessPolicySubject {
  return {
    slug: raw.slug,
    ownerSub: raw.ownerSub,
    visibility: raw.visibility ?? 'public',
    privacyPreset:
      raw.privacyPreset ?? (raw.hasPassword ? 'public_locked' : 'public_unlocked'),
    accessMode: raw.accessMode ?? (raw.hasPassword ? 'pin' : 'open'),
    allowedEmails: raw.allowedEmails ?? [],
    requireKey: Boolean(raw.requireKey),
    hasPassword: raw.hasPassword,
    isActive: raw.isActive !== false,
    isRevoked: Boolean(raw.isRevoked),
    expiresAt: raw.expiresAt,
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const raw = await getRawBundleAsync(slug);
  if (!raw) {
    const tombstone = await getSlugTombstoneAsync(slug);
    if (tombstone && !tombstone.reclaimedAt) {
      return NextResponse.json(
        {
          error: 'Tautan ini telah dicabut permanen atau dirotasi ke slug baru (Tombstone 410).',
          tombstoned: true,
          replacedBySlug: tombstone.replacedBySlug,
        },
        { status: 410 }
      );
    }
    return NextResponse.json({ error: 'Bundel tidak ditemukan.' }, { status: 404 });
  }

  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  const user = getSessionFromRequest(req);
  const viewerSub = bearer?.ownerSub ?? user?.sub ?? null;
  const viewerEmail = user?.email ?? null;

  const password =
    req.nextUrl.searchParams.get('password') || req.headers.get('x-vz-bundle-password') || '';
  const providedKey =
    req.nextUrl.searchParams.get('key') || req.headers.get('x-vz-invite-key') || '';

  const keyCheck =
    raw.requireKey && providedKey.trim()
      ? await verifyAndConsumeShareAccessKeyAsync(raw.slug, providedKey, false)
      : { valid: false };
  const pinVerified =
    !raw.hasPassword ||
    (Boolean(password.trim()) && verifyPassphrase(password, raw.passwordSalt, raw.passwordHash));

  const decision = evaluateShareAccess({
    bundle: toPolicySubject(raw),
    viewerSub,
    viewerEmail,
    providedPin: password,
    pinVerified,
    providedKey,
    keyVerified: keyCheck.valid,
  });

  if (!decision.allowed) {
    return NextResponse.json(
      {
        error: decision.messageId,
        code: decision.code,
      },
      { status: decision.httpStatus }
    );
  }

  const primary = selectPrimaryFailoverMirror(raw.mirrors);
  if (!primary) {
    return NextResponse.json(
      { error: 'Semua mirror pada bundel ini terdeteksi mati (HTTP 404/410).' },
      { status: 503 }
    );
  }

  const safe = validateSafePublicUrl(primary.url);
  if (!safe.valid || !safe.normalizedUrl) {
    return NextResponse.json({ error: 'URL mirror tidak valid.' }, { status: 502 });
  }

  if (raw.requireKey && !decision.isOwner && providedKey.trim()) {
    const consumed = await verifyAndConsumeShareAccessKeyAsync(raw.slug, providedKey, true);
    if (!consumed.valid) {
      return NextResponse.json(
        { error: 'Kunci undangan sudah habis kuota pemakaiannya.', code: 'key_invalid' },
        { status: 403 }
      );
    }
  }

  const downloads = await incrementBundleDownloadsAsync(slug);
  const shouldRedirect = req.nextUrl.searchParams.get('redirect') === '1';

  if (shouldRedirect) {
    return NextResponse.redirect(safe.normalizedUrl, 302);
  }

  const fallbackCount = raw.mirrors.filter((m) => m.id !== primary.id && m.status !== 'dead').length;
  return NextResponse.json({
    slug,
    downloads,
    resolved: {
      id: primary.id,
      hostId: primary.hostId,
      hostName: primary.hostName,
      domain: primary.domain,
      url: safe.normalizedUrl,
      status: primary.status,
      httpStatus: primary.httpStatus,
      latencyMs: primary.latencyMs,
    },
    fallbackCount,
  });
}
