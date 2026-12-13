import { NextRequest, NextResponse } from 'next/server';
import {
  deleteHostCredentialForUser,
  listHostCredentialsForUser,
  saveHostCredentialForUser,
} from '@/lib/account-vault';
import { HOST_MAP } from '@/lib/hosts-registry';
import { getSessionFromRequest, isSameOriginMutation } from '@/lib/vz-accounts';

export async function GET(req: NextRequest) {
  const user = getSessionFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Silakan masuk dengan Akun VZ terlebih dahulu.' }, { status: 401 });
  }
  const credentials = await listHostCredentialsForUser(user.sub);
  return NextResponse.json({ credentials });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Origin tidak valid.' }, { status: 403 });
  }
  const user = getSessionFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Silakan masuk dengan Akun VZ terlebih dahulu.' }, { status: 401 });
  }

  let body: { hostId?: string; secret?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 });
  }

  const hostId = (body.hostId || '').trim();
  const secret = (body.secret || '').trim();
  if (!hostId || !HOST_MAP[hostId]) {
    return NextResponse.json({ error: 'Endpoint mirror tidak dikenali.' }, { status: 400 });
  }
  if (!secret) {
    await deleteHostCredentialForUser(user.sub, hostId);
    return NextResponse.json({ ok: true, deleted: true, hostId });
  }

  const saved = await saveHostCredentialForUser(user.sub, hostId, secret);
  return NextResponse.json({ ok: true, credential: saved }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Origin tidak valid.' }, { status: 403 });
  }
  const user = getSessionFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Silakan masuk dengan Akun VZ terlebih dahulu.' }, { status: 401 });
  }

  const hostId = req.nextUrl.searchParams.get('hostId') || '';
  if (!hostId) {
    return NextResponse.json({ error: 'Parameter hostId diperlukan.' }, { status: 400 });
  }

  await deleteHostCredentialForUser(user.sub, hostId);
  return NextResponse.json({ ok: true, hostId });
}
