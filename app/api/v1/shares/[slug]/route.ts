import { NextRequest, NextResponse } from 'next/server';
import { authenticateBearerToken } from '@/lib/account-vault';
import { toPublicBundle } from '@/lib/shares-core';
import { deleteBundleAsync, getRawBundleAsync, verifyPassphrase } from '@/lib/shares-store';
import { getSessionFromRequest, isSameOriginMutation } from '@/lib/vz-accounts';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const raw = await getRawBundleAsync(slug);
  if (!raw) {
    return NextResponse.json({ error: 'Bundel mirror tidak ditemukan.' }, { status: 404 });
  }

  const password = req.nextUrl.searchParams.get('password') || req.headers.get('x-vz-bundle-password') || '';
  const unlocked = !raw.hasPassword || verifyPassphrase(password, raw.passwordSalt, raw.passwordHash);
  const pub = toPublicBundle(raw);

  if (!unlocked) {
    return NextResponse.json({
      locked: true,
      bundle: {
        ...pub,
        mirrors: pub.mirrors.map((m) => ({
          ...m,
          url: '',
          directUrl: undefined,
        })),
      },
    });
  }

  return NextResponse.json({ locked: false, bundle: pub });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const raw = await getRawBundleAsync(slug);
  if (!raw) {
    return NextResponse.json({ error: 'Bundel mirror tidak ditemukan.' }, { status: 404 });
  }

  let password = '';
  try {
    const body = (await req.json()) as { password?: string };
    password = String(body.password || '');
  } catch {
    return NextResponse.json({ error: 'Masukkan kata sandi bundel.' }, { status: 400 });
  }

  if (raw.hasPassword && !verifyPassphrase(password, raw.passwordSalt, raw.passwordHash)) {
    return NextResponse.json({ error: 'Kata sandi salah. Silakan coba lagi.' }, { status: 401 });
  }

  return NextResponse.json({
    locked: false,
    bundle: toPublicBundle(raw),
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

  await deleteBundleAsync(slug);
  return NextResponse.json({ ok: true, slug });
}
