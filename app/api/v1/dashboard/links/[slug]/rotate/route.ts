// Owner slug rotation endpoint with tombstone anti-reuse
import { NextRequest, NextResponse } from 'next/server';
import { authenticateBearerToken } from '@/lib/account-vault';
import { rotateBundleSlugAsync } from '@/lib/shares-store';
import { getSessionFromRequest, isSameOriginMutation } from '@/lib/vz-accounts';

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
  let requestedNewSlug: string | undefined;
  try {
    const body = (await req.json().catch(() => ({}))) as { newSlug?: string };
    if (typeof body.newSlug === 'string' && body.newSlug.trim()) {
      requestedNewSlug = body.newSlug.trim();
    }
  } catch {
    // Optional JSON body
  }

  const result = await rotateBundleSlugAsync(slug, ownerSub, requestedNewSlug);
  if (result.error || !result.bundle) {
    return NextResponse.json(
      { error: result.error || 'Gagal merotasi slug.' },
      { status: result.statusCode || 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    oldSlug: result.oldSlug,
    newSlug: result.bundle.slug,
    bundle: result.bundle,
    tombstone: result.tombstone,
  });
}
