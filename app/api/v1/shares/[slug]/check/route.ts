import { NextRequest, NextResponse } from 'next/server';
import { probeBundleMirrors } from '@/lib/mirror-connectors';
import { getRawBundleAsync, updateBundleMirrorsAsync } from '@/lib/shares-store';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const raw = await getRawBundleAsync(slug);
  if (!raw) {
    return NextResponse.json({ error: 'Bundel tidak ditemukan.' }, { status: 404 });
  }

  const checked = await probeBundleMirrors(raw.mirrors);
  const updated = await updateBundleMirrorsAsync(slug, checked);

  if (!updated) {
    return NextResponse.json({ error: 'Gagal memperbarui status mirror.' }, { status: 500 });
  }

  // Redact URLs if bundle is password-protected
  const responseBundle = raw.hasPassword
    ? {
        ...updated,
        mirrors: updated.mirrors.map((m) => ({ ...m, url: '', directUrl: undefined })),
      }
    : updated;

  return NextResponse.json({
    ok: true,
    checkedAt: updated.lastCheckedAt,
    bundle: responseBundle,
  });
}
