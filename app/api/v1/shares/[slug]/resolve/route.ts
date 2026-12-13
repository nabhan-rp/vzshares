import { NextRequest, NextResponse } from 'next/server';
import { selectPrimaryFailoverMirror, validateSafePublicUrl } from '@/lib/shares-core';
import {
  getRawBundleAsync,
  incrementBundleDownloadsAsync,
  verifyPassphrase,
} from '@/lib/shares-store';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const raw = await getRawBundleAsync(slug);
  if (!raw) {
    return NextResponse.json({ error: 'Bundel tidak ditemukan.' }, { status: 404 });
  }

  const password = req.nextUrl.searchParams.get('password') || '';
  if (raw.hasPassword && !verifyPassphrase(password, raw.passwordSalt, raw.passwordHash)) {
    return NextResponse.json({ error: 'Bundel ini memerlukan kata sandi.' }, { status: 401 });
  }

  const primary = selectPrimaryFailoverMirror(raw.mirrors);
  if (!primary) {
    return NextResponse.json(
      { error: 'Semua mirror pada bundel ini terdeteksi mati (HTTP 404/410).' },
      { status: 503 }
    );
  }

  const safe = validateSafePublicUrl(primary.url);
  if (!safe.valid || !safe.normalizedUrl) {
    return NextResponse.json({ error: 'URL mirror tidak valid.' }, { status: 502 });
  }

  const downloads = await incrementBundleDownloadsAsync(slug);
  const shouldRedirect = req.nextUrl.searchParams.get('redirect') === '1';

  if (shouldRedirect) {
    return NextResponse.redirect(safe.normalizedUrl, 302);
  }

  const fallbackCount = raw.mirrors.filter((m) => m.id !== primary.id && m.status !== 'dead').length;
  return NextResponse.json({
    slug,
    downloads,
    resolved: {
      id: primary.id,
      hostId: primary.hostId,
      hostName: primary.hostName,
      domain: primary.domain,
      url: safe.normalizedUrl,
      status: primary.status,
      httpStatus: primary.httpStatus,
      latencyMs: primary.latencyMs,
    },
    fallbackCount,
  });
}
