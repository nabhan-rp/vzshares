import { NextRequest, NextResponse } from 'next/server';
import { renderOgPngBuffer, resolveOgCardContent } from '@/lib/og-png';

export async function GET(req: NextRequest) {
  const content = resolveOgCardContent(req.nextUrl.searchParams);
  const pngBytes = renderOgPngBuffer(content);

  return new NextResponse(Buffer.from(pngBytes), {
    status: 200,
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400, s-maxage=604800',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
