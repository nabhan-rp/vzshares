import { NextRequest, NextResponse } from 'next/server';
import {
  deleteUserUploadProfile,
  listUserUploadProfiles,
  saveUserUploadProfile,
} from '@/lib/account-vault';
import { getSessionFromRequest, isSameOriginMutation } from '@/lib/vz-accounts';

export async function GET(req: NextRequest) {
  const user = getSessionFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Silakan masuk dengan Akun VZ terlebih dahulu.' }, { status: 401 });
  }
  const profiles = await listUserUploadProfiles(user.sub);
  return NextResponse.json({ profiles });
}

export async function POST(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Origin tidak valid.' }, { status: 403 });
  }
  const user = getSessionFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: 'Silakan masuk dengan Akun VZ terlebih dahulu.' }, { status: 401 });
  }

  let body: { name?: string; hostIds?: string[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Payload tidak valid.' }, { status: 400 });
  }

  if (!Array.isArray(body.hostIds) || body.hostIds.length === 0) {
    return NextResponse.json({ error: 'Pilih minimal satu mirror untuk disimpan ke profil.' }, { status: 400 });
  }

  const profile = await saveUserUploadProfile(user.sub, body.name || 'Profil Kustom', body.hostIds);
  return NextResponse.json({ profile }, { status: 201 });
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
    return NextResponse.json({ error: 'ID profil diperlukan.' }, { status: 400 });
  }

  const deleted = await deleteUserUploadProfile(user.sub, id);
  if (!deleted) {
    return NextResponse.json({ error: 'Profil tidak ditemukan.' }, { status: 404 });
  }
  return NextResponse.json({ ok: true, id });
}
