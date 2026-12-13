import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  getCookieAttributes,
  isPreviewWorkspaceAllowed,
  isRequestHttps,
  isSameOriginMutation,
  SESSION_COOKIE_NAME,
  signPayload,
  type VzSessionUser,
} from '@/lib/vz-accounts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
    if (body.name && body.name.trim()) {
      displayName = body.name.trim().slice(0, 60);
    }
    if (body.email && body.email.trim()) {
      const candidate = body.email.trim().toLowerCase().slice(0, 100);
      if (!EMAIL_RE.test(candidate)) {
        return NextResponse.json({ error: 'Format alamat email tidak valid.' }, { status: 400 });
      }
      email = candidate;
    }
  } catch {
    // defaults apply
  }

  // Per-email isolated subject ID prevents cross-account IDOR in local workspace mode
  const scopedSub = `ws-${createHash('sha256').update(email).digest('hex').slice(0, 16)}`;

  const user: VzSessionUser = {
    sub: scopedSub,
    name: displayName,
    email,
    provider: 'workspace',
  };

  const token = signPayload({
    user,
    exp: Date.now() + 7 * 86_400_000,
  });

  const res = NextResponse.json({ authenticated: true, user });
  res.cookies.set(SESSION_COOKIE_NAME, token, getCookieAttributes(7 * 86_400, isRequestHttps(req)));
  return res;
}
