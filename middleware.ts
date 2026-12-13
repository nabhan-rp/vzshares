import { NextRequest, NextResponse } from 'next/server';

export function middleware(request: NextRequest) {
  const host = (request.headers.get('host') || '').toLowerCase().split(':')[0];

  // Permanent 301 redirect from alias share.vz.gay to canonical shares.vz.gay
  if (host === 'share.vz.gay') {
    const target = new URL(request.url);
    target.protocol = 'https:';
    target.host = 'shares.vz.gay';
    return NextResponse.redirect(target, 301);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
