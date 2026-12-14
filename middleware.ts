import { NextRequest, NextResponse } from 'next/server';

export function middleware(request: NextRequest) {
  const host = (request.headers.get('host') || '').toLowerCase().split(':')[0];
  const { pathname } = request.nextUrl;

  // Permanent 301 redirect from alias share.vz.gay to canonical shares.vz.gay
  if (host === 'share.vz.gay') {
    const target = new URL(request.url);
    target.protocol = 'https:';
    target.host = 'shares.vz.gay';
    return NextResponse.redirect(target, 301);
  }

  const response = NextResponse.next();

  // Baseline security headers across all edge & app routes
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  const isDevOrPreview =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app') ||
    host.endsWith('.local');

  // Always prevent browser HTTP caching of the Service Worker script so updates apply immediately
  if (pathname === '/sw.js') {
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    if (isDevOrPreview) {
      response.headers.set('Clear-Site-Data', '"cache"');
    }
  } else if (isDevOrPreview && (request.headers.get('accept') || '').includes('text/html')) {
    // Prevent stale unhashed Next.js dev chunks from colliding with fresh SSR HTML in preview iframes
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    response.headers.set('Clear-Site-Data', '"cache"');
  }

  // Protect private share slugs, API routes, and offline shell from search engine indexing
  if (
    pathname.startsWith('/s/') ||
    pathname.startsWith('/api/') ||
    pathname === '/offline' ||
    pathname === '/share-target'
  ) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
