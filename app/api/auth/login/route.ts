import { NextRequest, NextResponse } from 'next/server';
import {
  buildVzAccountsAuthorizeUrl,
  generatePkcePair,
  generateRandomToken,
  getCookieAttributes,
  getVzAccountsConfig,
  isRequestHttps,
  OIDC_TX_COOKIE_NAME,
  sanitizeSafeReturnTo,
  signPayload,
} from '@/lib/vz-accounts';

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const cfg = getVzAccountsConfig(origin);
  const { verifier, challenge } = generatePkcePair();
  const state = generateRandomToken(20);
  const nonce = generateRandomToken(20);
  const returnTo = sanitizeSafeReturnTo(req.nextUrl.searchParams.get('returnTo'));

  const authorizeUrl = buildVzAccountsAuthorizeUrl({
    issuer: cfg.issuer,
    clientId: cfg.clientId,
    redirectUri: cfg.redirectUri,
    state,
    nonce,
    codeChallenge: challenge,
  });

  try {
    const txToken = signPayload({
      state,
      nonce,
      verifier,
      returnTo,
      exp: Date.now() + 10 * 60_000,
    });

    const res = NextResponse.redirect(authorizeUrl);
    res.cookies.set(
      OIDC_TX_COOKIE_NAME,
      txToken,
      getCookieAttributes(600, isRequestHttps(req))
    );
    return res;
  } catch {
    return NextResponse.redirect(new URL('/?auth=config_error', cfg.appUrl));
  }
}
