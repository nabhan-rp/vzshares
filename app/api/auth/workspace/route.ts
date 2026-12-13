import { NextRequest, NextResponse } from 'next/server';
import {
  getCookieAttributes,
  isPreviewWorkspaceAllowed,
  isSameOriginMutation,
  SESSION_COOKIE_NAME,
  signPayload,
  type VzSessionUser,
} from '@/lib/vz-accounts';

export async function POST(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Origin tidak valid.' }, { status: 403 });
  }
  if (!isPreviewWorkspaceAllowed(req)) {
    return NextResponse.json(
      { error: 'Silakan masuk melalui akun VZ Accounts resmi di accounts.vz.gay.' },
      { status: 403 }
    );
  }

  let displayName = 'Pengguna VZ';
  let email = 'member@vz.gay';
  try {
    const body = (await req.json()) as { name?: string; email?: string };
    if (body.name && body.name.trim()) displayName = body.name.trim().slice(0, 60);
    if (body.email && body.email.trim()) email = body.email.trim().slice(0, 100);
  } catch {
    // defaults apply
  }

  const user: VzSessionUser = {
    sub: 'vz-workspace-member',
    name: displayName,
    email,
    provider: 'workspace',
  };

  const token = signPayload({
    user,
    exp: Date.now() + 7 * 86_400_000,
  });

  const res = NextResponse.json({ authenticated: true, user });
  res.cookies.set(SESSION_COOKIE_NAME, token, getCookieAttributes(7 * 86_400));
  return res;
}
