import { NextRequest, NextResponse } from 'next/server';
import {
  getCookieAttributes,
  getSessionFromRequest,
  isPreviewWorkspaceAllowed,
  isRequestHttps,
  isSameOriginMutation,
  SESSION_COOKIE_NAME,
} from '@/lib/vz-accounts';

export async function GET(req: NextRequest) {
  const user = getSessionFromRequest(req);
  return NextResponse.json({
    authenticated: Boolean(user),
    user,
    previewWorkspaceAvailable: isPreviewWorkspaceAllowed(req),
  });
}

export async function DELETE(req: NextRequest) {
  if (!isSameOriginMutation(req)) {
    return NextResponse.json({ error: 'Origin tidak valid.' }, { status: 403 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, '', getCookieAttributes(0, isRequestHttps(req)));
  return res;
}
