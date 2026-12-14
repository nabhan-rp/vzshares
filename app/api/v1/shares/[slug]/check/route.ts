import { NextRequest, NextResponse } from 'next/server';
import { probeBundleMirrors } from '@/lib/mirror-connectors';
import {
  getRawBundleAsync,
  getSlugTombstoneAsync,
  updateBundleMirrorsAsync,
} from '@/lib/shares-store';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const raw = await getRawBundleAsync(slug);
  if (!raw) {
    const tombstone = await getSlugTombstoneAsync(slug);
    if (tombstone && !tombstone.reclaimedAt) {
      return NextResponse.json(
        { error: 'Tautan telah dicabut permanen (Tombstone 410).', tombstoned: true },
        { status: 410 }
      );
    }
    return NextResponse.json({ error: 'Bundel tidak ditemukan.' }, { status: 404 });
  }

  const checked = await probeBundleMirrors(raw.mirrors);
  const updated = await updateBundleMirrorsAsync(slug, checked);

  if (!updated) {
    return NextResponse.json({ error: 'Gagal memperbarui status mirror.' }, { status: 500 });
  }

  const isConcealed =
    raw.hasPassword ||
    (raw.visibility ?? 'public') !== 'public' ||
    Boolean(raw.requireKey) ||
    raw.isActive === false ||
    (raw.accessMode ?? 'open') !== 'open';

  const responseBundle = isConcealed
    ? {
        ...updated,
        allowedEmails: undefined,
        mirrors: updated.mirrors.map((m) => ({ ...m, url: '', directUrl: undefined })),
      }
    : {
        ...updated,
        allowedEmails: undefined,
      };

  return NextResponse.json({
    ok: true,
    checkedAt: updated.lastCheckedAt,
    bundle: responseBundle,
  });
}
