import { NextRequest, NextResponse } from 'next/server';
import { purgeExpiredTransitObjects } from '@/lib/account-vault';
import { probeBundleMirrors } from '@/lib/mirror-connectors';
import {
  getAllRawBundlesAsync,
  getCronSnapshotAsync,
  recordCronSnapshotAsync,
  updateBundleMirrorsAsync,
} from '@/lib/shares-store';
import { isSameOriginMutation } from '@/lib/vz-accounts';

function isAuthorizedCron(req: NextRequest): boolean {
  const configuredSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get('authorization');
  if (configuredSecret) {
    if (authHeader === `Bearer ${configuredSecret}`) return true;
    // Allow interactive same-origin manual check from the app UI
    if (isSameOriginMutation(req) && req.headers.get('x-vz-manual-check') === '1') {
      return true;
    }
    return false;
  }
  return isSameOriginMutation(req);
}

async function runBatchCheck() {
  const purgedTransitCount = await purgeExpiredTransitObjects();
  const allBundles = await getAllRawBundlesAsync();
  let checkedMirrors = 0;
  let aliveCount = 0;
  let deadCount = 0;

  for (const bundle of allBundles) {
    const updatedMirrors = await probeBundleMirrors(bundle.mirrors);
    await updateBundleMirrorsAsync(bundle.slug, updatedMirrors);
    checkedMirrors += updatedMirrors.length;
    for (const m of updatedMirrors) {
      if (m.status === 'alive') aliveCount += 1;
      else if (m.status === 'dead') deadCount += 1;
    }
  }

  const snapshot = await recordCronSnapshotAsync({
    lastRunAt: new Date().toISOString(),
    checkedBundles: allBundles.length,
    checkedMirrors,
    aliveCount,
    deadCount,
  });

  return { snapshot, purgedTransitCount };
}

export async function GET() {
  return NextResponse.json({ cron: await getCronSnapshotAsync() });
}

export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Tidak diizinkan.' }, { status: 401 });
  }
  const { snapshot, purgedTransitCount } = await runBatchCheck();
  return NextResponse.json({ ok: true, cron: snapshot, purgedTransitCount });
}
