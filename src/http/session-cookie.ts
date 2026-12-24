import type { CookieOptions, Request, Response } from 'express';

import type { IssuedSession } from '../auth/auth-service.js';

export interface CookieSettings {
  secure: boolean;
}

/**
 * The "__Host-" prefix makes browsers refuse the cookie unless it is Secure, has Path=/ and
 * no Domain, which stops subdomains from planting or reading it. It needs HTTPS, so plain
 * HTTP in local development uses an unprefixed name.
 */
export function sessionCookieName(settings: CookieSettings): string {
  return settings.secure ? '__Host-session' : 'session';
}

function baseOptions(settings: CookieSettings): CookieOptions {
  return {
    httpOnly: true,
    secure: settings.secure,
    // Lax: sent on normal navigation to a gated URL, not on cross-site POSTs (CSRF).
    sameSite: 'lax',
    path: '/',
  };
}

export function setSessionCookie(
  res: Response,
  session: IssuedSession,
  settings: CookieSettings,
): void {
  res.cookie(sessionCookieName(settings), session.token, {
    ...baseOptions(settings),
    expires: session.expiresAt,
  });
}

export function clearSessionCookie(res: Response, settings: CookieSettings): void {
  res.clearCookie(sessionCookieName(settings), baseOptions(settings));
}

export function readSessionToken(req: Request, settings: CookieSettings): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[sessionCookieName(settings)];
  return typeof value === 'string' && value !== '' ? value : undefined;
}
