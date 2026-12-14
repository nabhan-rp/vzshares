import { NextRequest, NextResponse } from 'next/server';
import { authenticateBearerToken } from '@/lib/account-vault';
import {
  evaluateShareAccess,
  type ShareAccessPolicySubject,
} from '@/lib/access-policy';
import { toPublicBundle, type ShareBundle } from '@/lib/shares-core';
import {
  deleteBundleAsync,
  getRawBundleAsync,
  getSlugTombstoneAsync,
  revokeBundleWithTombstoneAsync,
  verifyAndConsumeShareAccessKeyAsync,
  verifyPassphrase,
} from '@/lib/shares-store';
import { getSessionFromRequest, isSameOriginMutation } from '@/lib/vz-accounts';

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
          error: 'Tautan ini telah dicabut permanen (Tombstone 410).',
          tombstoned: true,
          replacedBySlug: tombstone.replacedBySlug,
          reason: tombstone.reason,
          revokedAt: tombstone.revokedAt,
        },
        { status: 410 }
      );
    }
    return NextResponse.json({ error: 'Bundel mirror tidak ditemukan.' }, { status: 404 });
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

  if (decision.code === 'revoked_tombstone') {
    return NextResponse.json(
      {
        error: decision.messageId,
        tombstoned: true,
        access: decision,
      },
      { status: 410 }
    );
  }

  const pub = toPublicBundle(raw);
  const redactedPub = decision.isOwner
    ? pub
    : {
        ...pub,
        allowedEmails: undefined,
      };

  const safeBundle = decision.allowed
    ? redactedPub
    : {
        ...redactedPub,
        mirrors: redactedPub.mirrors.map((m) => ({
          ...m,
          url: '',
          directUrl: undefined,
        })),
      };

  return NextResponse.json({
    locked: !decision.allowed,
    access: decision,
    bundle: safeBundle,
  });
}

export async function POST(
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
          error: 'Tautan ini telah dicabut permanen (Tombstone 410).',
          tombstoned: true,
          replacedBySlug: tombstone.replacedBySlug,
        },
        { status: 410 }
      );
    }
    return NextResponse.json({ error: 'Bundel mirror tidak ditemukan.' }, { status: 404 });
  }

  let password = '';
  let providedKey = '';
  try {
    const body = (await req.json()) as { password?: string; key?: string };
    password = String(body.password || '');
    providedKey = String(body.key || req.nextUrl.searchParams.get('key') || '');
  } catch {
    return NextResponse.json({ error: 'Masukkan kredensial pembuka bundel.' }, { status: 400 });
  }

  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  const user = getSessionFromRequest(req);
  const viewerSub = bearer?.ownerSub ?? user?.sub ?? null;
  const viewerEmail = user?.email ?? null;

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
        locked: true,
        access: decision,
        error: decision.messageId,
      },
      { status: decision.httpStatus }
    );
  }

  const pub = toPublicBundle(raw);
  const safeBundle = decision.isOwner
    ? pub
    : {
        ...pub,
        allowedEmails: undefined,
      };

  return NextResponse.json({
    locked: false,
    access: decision,
    bundle: safeBundle,
  });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  if (!bearer && !isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }

  const { slug } = await context.params;
  const raw = await getRawBundleAsync(slug);
  if (!raw) {
    return NextResponse.json({ error: 'Bundel tidak ditemukan.' }, { status: 404 });
  }

  const user = getSessionFromRequest(req);
  const callerSub = bearer?.ownerSub ?? user?.sub ?? null;
  if (raw.ownerSub && raw.ownerSub !== 'vz-public' && raw.ownerSub !== callerSub) {
    return NextResponse.json({ error: 'Anda tidak memiliki izin menghapus bundel ini.' }, { status: 403 });
  }

  if (raw.ownerSub && raw.ownerSub !== 'vz-public' && callerSub) {
    await revokeBundleWithTombstoneAsync(slug, callerSub, 'revoked');
  } else {
    await deleteBundleAsync(slug);
  }
  return NextResponse.json({ ok: true, slug });
}
