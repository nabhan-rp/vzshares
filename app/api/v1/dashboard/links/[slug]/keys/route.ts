// Personal invite keys (?key=pk_...) CRUD endpoint
import { NextRequest, NextResponse } from 'next/server';
import { authenticateBearerToken } from '@/lib/account-vault';
import {
  createShareAccessKeyAsync,
  getRawBundleAsync,
  listShareAccessKeysAsync,
  revokeShareAccessKeyAsync,
} from '@/lib/shares-store';
import { getSessionFromRequest, isSameOriginMutation } from '@/lib/vz-accounts';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  const user = getSessionFromRequest(req);
  const ownerSub = bearer?.ownerSub ?? user?.sub ?? null;
  if (!ownerSub) {
    return NextResponse.json({ error: 'Masuk dengan Akun VZ terlebih dahulu.' }, { status: 401 });
  }

  const { slug } = await context.params;
  const raw = await getRawBundleAsync(slug);
  if (!raw || raw.isRevoked) {
    return NextResponse.json({ error: 'Bundel tidak ditemukan.' }, { status: 404 });
  }
  if (!raw.ownerSub || raw.ownerSub !== ownerSub) {
    return NextResponse.json({ error: 'Anda tidak memiliki izin melihat kunci bundel ini.' }, { status: 403 });
  }

  const keys = await listShareAccessKeysAsync(slug, ownerSub);
  return NextResponse.json({ slug, requireKey: Boolean(raw.requireKey), keys });
}

export async function POST(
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
    label?: string;
    maxUses?: number | null;
    expiresInDays?: number | null;
  } = {};
  try {
    body = await req.json();
  } catch {
    // defaults ok
  }

  const created = await createShareAccessKeyAsync({
    bundleSlug: slug,
    ownerSub,
    label: body.label,
    maxUses: body.maxUses ?? null,
    expiresInDays: body.expiresInDays ?? null,
  });

  if (created.error || !created.key || !created.plaintextKey) {
    return NextResponse.json(
      { error: created.error || 'Gagal membuat kunci akses pribadi.' },
      { status: created.statusCode || 400 }
    );
  }

  const origin = req.nextUrl.origin || 'https://shares.vz.gay';
  return NextResponse.json(
    {
      ok: true,
      key: created.key,
      plaintextKey: created.plaintextKey,
      inviteUrl: `${origin}/s/${slug}?key=${encodeURIComponent(created.plaintextKey)}`,
    },
    { status: 201 }
  );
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
  const keyId = (req.nextUrl.searchParams.get('id') || '').trim();
  if (!keyId) {
    return NextResponse.json({ error: 'Parameter id kunci diperlukan.' }, { status: 400 });
  }

  const ok = await revokeShareAccessKeyAsync(slug, ownerSub, keyId);
  if (!ok) {
    return NextResponse.json({ error: 'Kunci tidak ditemukan atau sudah dicabut.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id: keyId });
}
