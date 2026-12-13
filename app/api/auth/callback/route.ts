import { NextRequest, NextResponse } from 'next/server';
import {
  getCookieAttributes,
  getVzAccountsConfig,
  OIDC_TX_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  signPayload,
  verifySignedPayload,
  type VzSessionUser,
} from '@/lib/vz-accounts';

interface OidcTx {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
  exp: number;
}

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const error = req.nextUrl.searchParams.get('error');

  if (error || !code || !state) {
    return NextResponse.redirect(new URL('/?auth=cancelled', req.nextUrl.origin));
  }

  const txCookie = req.cookies.get(OIDC_TX_COOKIE_NAME)?.value;
  const tx = verifySignedPayload<OidcTx>(txCookie);
  if (!tx || Date.now() > tx.exp || tx.state !== state) {
    return NextResponse.redirect(new URL('/?auth=state_invalid', req.nextUrl.origin));
  }

  const cfg = getVzAccountsConfig(req.nextUrl.origin);

  try {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: cfg.redirectUri,
      client_id: cfg.clientId,
      code_verifier: tx.verifier,
    });
    if (cfg.clientSecret) {
      body.set('client_secret', cfg.clientSecret);
    }

    const tokenRes = await fetch(`${cfg.issuer}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(new URL('/?auth=token_failed', req.nextUrl.origin));
    }

    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) {
      return NextResponse.redirect(new URL('/?auth=token_missing', req.nextUrl.origin));
    }

    const userInfoRes = await fetch(`${cfg.issuer}/oauth/userinfo`, {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      signal: AbortSignal.timeout(10_000),
    });

    if (!userInfoRes.ok) {
      return NextResponse.redirect(new URL('/?auth=userinfo_failed', req.nextUrl.origin));
    }

    const profile = (await userInfoRes.json()) as {
      sub?: string;
      name?: string;
      preferred_username?: string;
      email?: string;
      picture?: string;
    };

    const user: VzSessionUser = {
      sub: profile.sub || `vz-${Date.now()}`,
      name: profile.name || profile.preferred_username || 'Pengguna VZ',
      email: profile.email || '',
      picture: profile.picture,
      provider: 'vzaccounts',
    };

    const sessionToken = signPayload({
      user,
      exp: Date.now() + 7 * 86_400_000,
    });

    const target = tx.returnTo.startsWith('/') ? tx.returnTo : '/';
    const res = NextResponse.redirect(new URL(target, req.nextUrl.origin));
    res.cookies.set(SESSION_COOKIE_NAME, sessionToken, getCookieAttributes(7 * 86_400));
    res.cookies.delete(OIDC_TX_COOKIE_NAME);
    return res;
  } catch {
    return NextResponse.redirect(new URL('/?auth=error', req.nextUrl.origin));
  }
}
