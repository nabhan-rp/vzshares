// Owner link update & tombstone revocation endpoint
import { NextRequest, NextResponse } from 'next/server';
import { authenticateBearerToken } from '@/lib/account-vault';
import type {
  ShareAccessMode,
  SharePrivacyPreset,
  ShareVisibility,
} from '@/lib/access-policy';
import {
  revokeBundleWithTombstoneAsync,
  updateOwnerBundleAsync,
} from '@/lib/shares-store';
import { getSessionFromRequest, isSameOriginMutation } from '@/lib/vz-accounts';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  if (!bearer && !isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }
  const user = getSessionFromRequest(req);
  const ownerSub = bearer?.ownerSub ?? user?.sub ?? null;
  if (!ownerSub) {
    return NextResponse.json({ error: 'Masuk dengan Akun VZ terlebih dahulu.' }, { status: 401 });
  }

  const { slug } = await context.params;
  let body: {
    title?: string;
    notes?: string;
    newSlug?: string;
    privacyPreset?: SharePrivacyPreset;
    visibility?: ShareVisibility;
    accessMode?: ShareAccessMode;
    allowedEmails?: string[];
    requireKey?: boolean;
    isActive?: boolean;
    password?: string;
    clearPassword?: boolean;
    expiresInDays?: number | null;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Payload JSON tidak valid.' }, { status: 400 });
  }

  const result = await updateOwnerBundleAsync(slug, ownerSub, {
    title: typeof body.title === 'string' ? body.title.slice(0, 120) : undefined,
    notes: typeof body.notes === 'string' ? body.notes.slice(0, 500) : undefined,
    newSlug: typeof body.newSlug === 'string' ? body.newSlug : undefined,
    privacyPreset: body.privacyPreset,
    visibility: body.visibility,
    accessMode: body.accessMode,
    allowedEmails: Array.isArray(body.allowedEmails) ? body.allowedEmails : undefined,
    requireKey: typeof body.requireKey === 'boolean' ? body.requireKey : undefined,
    isActive: typeof body.isActive === 'boolean' ? body.isActive : undefined,
    password: typeof body.password === 'string' ? body.password.slice(0, 80) : undefined,
    clearPassword: Boolean(body.clearPassword),
    expiresInDays:
      body.expiresInDays === undefined
        ? undefined
        : body.expiresInDays === null
          ? null
          : Math.min(365, Math.max(0, Number(body.expiresInDays) || 0)),
  });

  if (result.error || !result.bundle) {
    return NextResponse.json(
      { error: result.error || 'Gagal memperbarui tautan.' },
      { status: result.statusCode || 400 }
    );
  }

  return NextResponse.json({ ok: true, bundle: result.bundle });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  if (!bearer && !isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Permintaan lintas origin ditolak.' }, { status: 403 });
  }
  const user = getSessionFromRequest(req);
  const ownerSub = bearer?.ownerSub ?? user?.sub ?? null;
  if (!ownerSub) {
    return NextResponse.json({ error: 'Masuk dengan Akun VZ terlebih dahulu.' }, { status: 401 });
  }

  const { slug } = await context.params;
  const result = await revokeBundleWithTombstoneAsync(slug, ownerSub, 'revoked');
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error || 'Gagal mencabut tautan.' },
      { status: result.statusCode || 400 }
    );
  }

  return NextResponse.json({ ok: true, slug, tombstone: result.tombstone });
}
