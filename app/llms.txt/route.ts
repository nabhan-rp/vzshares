import { NextResponse } from 'next/server';
import { generateLlmsConciseText } from '@/lib/ai-crawler-docs';

export function GET() {
  return new NextResponse(generateLlmsConciseText(), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
      'X-Robots-Tag': 'all',
    },
  });
}
