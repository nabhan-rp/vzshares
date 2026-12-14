import { NextRequest, NextResponse } from 'next/server';
import {
  consumeOidcStateOnce,
  fetchVzAccountsEndpoint,
  getCookieAttributes,
  getVzAccountsConfig,
  isRequestHttps,
  OIDC_TX_COOKIE_NAME,
  sanitizeSafeReturnTo,
  SESSION_COOKIE_NAME,
  signPayload,
  verifyOidcIdTokenAndNonce,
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
  const cfg = getVzAccountsConfig(req.nextUrl.origin);
  const secureCtx = isRequestHttps(req);

  const redirectAndClearTx = (targetPath: string) => {
    const res = NextResponse.redirect(new URL(targetPath, cfg.appUrl));
    res.cookies.set(OIDC_TX_COOKIE_NAME, '', getCookieAttributes(0, secureCtx));
    return res;
  };

  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const error = req.nextUrl.searchParams.get('error');

  if (error || !code || !state) {
    return redirectAndClearTx('/?auth=cancelled');
  }

  const txCookie = req.cookies.get(OIDC_TX_COOKIE_NAME)?.value;
  const tx = verifySignedPayload<OidcTx>(txCookie);
  if (!tx || Date.now() > tx.exp || tx.state !== state) {
    return redirectAndClearTx('/?auth=state_invalid');
  }

  const firstUse = await consumeOidcStateOnce(tx.state);
  if (!firstUse) {
    return redirectAndClearTx('/?auth=state_reused');
  }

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

    const tokenRes = await fetchVzAccountsEndpoint(`${cfg.issuer}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });

    if (!tokenRes.ok) {
      console.warn('[vzshares-auth] OIDC token exchange failed with HTTP', tokenRes.status);
      return redirectAndClearTx('/?auth=token_failed');
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      id_token?: string;
    };
    if (!tokenJson.access_token) {
      return redirectAndClearTx('/?auth=token_missing');
    }

    // Verify OIDC ID token signature (JWKS via Web Crypto) + iss + aud + exp + nonce whenever issued
    // and enforce id_token presence in production environments.
    let verifiedSub: string | undefined;
    if (tokenJson.id_token) {
      const verified = await verifyOidcIdTokenAndNonce({
        idToken: tokenJson.id_token,
        issuer: cfg.issuer,
        clientId: cfg.clientId,
        expectedNonce: tx.nonce,
      });
      if (!verified.ok) {
        console.warn('[vzshares-auth] OIDC ID token rejected:', verified.reason);
        return redirectAndClearTx('/?auth=id_token_invalid');
      }
      verifiedSub = verified.claims.sub;
    } else if (process.env.NODE_ENV === 'production') {
      return redirectAndClearTx('/?auth=id_token_missing');
    }

    const userInfoRes = await fetchVzAccountsEndpoint(`${cfg.issuer}/oauth/userinfo`, {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      signal: AbortSignal.timeout(10_000),
    });

    if (!userInfoRes.ok) {
      console.warn('[vzshares-auth] OIDC userinfo failed with HTTP', userInfoRes.status);
      return redirectAndClearTx('/?auth=userinfo_failed');
    }

    const profile = (await userInfoRes.json()) as {
      sub?: string;
      name?: string;
      preferred_username?: string;
      email?: string;
      picture?: string;
    };

    if (!profile.sub || (verifiedSub && profile.sub !== verifiedSub)) {
      return redirectAndClearTx('/?auth=sub_mismatch');
    }

    const user: VzSessionUser = {
      sub: verifiedSub || profile.sub,
      name: profile.name || profile.preferred_username || 'Pengguna VZ',
      email: profile.email || '',
      picture: profile.picture,
      provider: 'vzaccounts',
    };

    const sessionToken = signPayload({
      user,
      exp: Date.now() + 7 * 86_400_000,
    });

    const target = sanitizeSafeReturnTo(tx.returnTo);
    const res = NextResponse.redirect(new URL(target, cfg.appUrl));
    res.cookies.set(SESSION_COOKIE_NAME, sessionToken, getCookieAttributes(7 * 86_400, secureCtx));
    res.cookies.set(OIDC_TX_COOKIE_NAME, '', getCookieAttributes(0, secureCtx));
    return res;
  } catch {
    return redirectAndClearTx('/?auth=error');
  }
}
