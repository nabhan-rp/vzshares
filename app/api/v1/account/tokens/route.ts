import { NextRequest, NextResponse } from 'next/server';
import {
  createClientApiTokenForUser,
  listClientApiTokensForUser,
  revokeClientApiTokenForUser,
} from '@/lib/account-vault';
import { getSessionFromRequest, isSameOriginMutation } from '@/lib/vz-accounts';

export async function GET(req: NextRequest) {
  const user = getSessionFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Silakan masuk dengan Akun VZ terlebih dahulu.' }, { status: 401 });
  }
  const tokens = await listClientApiTokensForUser(user.sub);
  return NextResponse.json({ tokens });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Origin tidak valid.' }, { status: 403 });
  }
  const user = getSessionFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Silakan masuk dengan Akun VZ terlebih dahulu.' }, { status: 401 });
  }

  let label = 'API Token';
  try {
    const body = (await req.json()) as { label?: string };
    if (body.label && body.label.trim()) {
      label = body.label.trim().slice(0, 64);
    }
  } catch {
    // default label
  }

  const created = await createClientApiTokenForUser(user.sub, label);
  return NextResponse.json(
    {
      token: created.token,
      plaintextToken: created.plaintextToken,
    },
    { status: 201 }
  );
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Origin tidak valid.' }, { status: 403 });
  }
  const user = getSessionFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Silakan masuk dengan Akun VZ terlebih dahulu.' }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get('id') || '';
  if (!id) {
    return NextResponse.json({ error: 'ID token diperlukan.' }, { status: 400 });
  }

  const revoked = await revokeClientApiTokenForUser(user.sub, id);
  if (!revoked) {
    return NextResponse.json({ error: 'Token tidak ditemukan.' }, { status: 404 });
  }

  return NextResponse.json({ ok: true, id });
}
