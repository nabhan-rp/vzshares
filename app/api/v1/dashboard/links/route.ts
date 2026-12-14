import { NextRequest, NextResponse } from 'next/server';
import { authenticateBearerToken } from '@/lib/account-vault';
import {
  listOwnerBundlesAsync,
  listOwnerTombstonesAsync,
} from '@/lib/shares-store';
import { getSessionFromRequest } from '@/lib/vz-accounts';

export async function GET(req: NextRequest) {
  const bearer = await authenticateBearerToken(req.headers.get('authorization'));
  const user = getSessionFromRequest(req);
  const ownerSub = bearer?.ownerSub ?? user?.sub ?? null;

  if (!ownerSub) {
    return NextResponse.json(
      { error: 'Masuk dengan Akun VZ untuk mengakses Dashboard Kelola Tautan.' },
      { status: 401 }
    );
  }

  const [bundles, tombstones] = await Promise.all([
    listOwnerBundlesAsync(ownerSub),
    listOwnerTombstonesAsync(ownerSub),
  ]);

  const total = bundles.length;
  const active = bundles.filter((b) => b.isActive !== false && !b.isRevoked).length;
  const paused = bundles.filter((b) => b.isActive === false && !b.isRevoked).length;
  const publicCount = bundles.filter((b) => (b.visibility ?? 'public') === 'public').length;
  const stealthCount = bundles.filter((b) => b.visibility === 'stealth').length;
  const privateCount = bundles.filter((b) => b.visibility === 'private').length;
  const tombstonesCount = tombstones.filter((t) => !t.reclaimedAt).length;
  const totalDownloads = bundles.reduce((sum, b) => sum + (Number(b.downloads) || 0), 0);

  const summary = {
    total,
    active,
    paused,
    publicCount,
    stealthCount,
    privateCount,
    tombstonesCount,
    totalDownloads,
  };

  return NextResponse.json({
    ownerSub,
    bundles,
    tombstones,
    summary,
    stats: {
      totalBundles: total,
      activeCount: active,
      pausedCount: paused,
      publicCount,
      stealthCount,
      privateCount,
      tombstoneCount: tombstonesCount,
      totalDownloads,
    },
  });
}
