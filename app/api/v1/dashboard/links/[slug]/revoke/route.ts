// Owner tombstone revoke & reclaim endpoint
import { NextRequest, NextResponse } from 'next/server';
import { authenticateBearerToken } from '@/lib/account-vault';
import {
  reclaimTombstoneSlugAsync,
  revokeBundleWithTombstoneAsync,
} from '@/lib/shares-store';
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
  let action: 'revoke' | 'reclaim' = 'revoke';
  let reason = 'revoked';

  try {
    const body = (await req.json().catch(() => ({}))) as {
      action?: string;
      reason?: string;
    };
    if (body.action === 'reclaim') action = 'reclaim';
    if (typeof body.reason === 'string' && body.reason.trim()) {
      reason = body.reason.trim().slice(0, 64);
    }
  } catch {
    // Optional body
  }

  if (action === 'reclaim') {
    const res = await reclaimTombstoneSlugAsync(slug, ownerSub);
    if (!res.ok) {
      return NextResponse.json(
        { error: res.error || 'Gagal memulihkan slug Tombstone.' },
        { status: res.statusCode || 400 }
      );
    }
    return NextResponse.json({ ok: true, action: 'reclaim', slug });
  }

  const res = await revokeBundleWithTombstoneAsync(slug, ownerSub, reason);
  if (!res.ok) {
    return NextResponse.json(
      { error: res.error || 'Gagal mencabut tautan.' },
      { status: res.statusCode || 400 }
    );
  }
  return NextResponse.json({ ok: true, action: 'revoke', slug, tombstone: res.tombstone });
}
