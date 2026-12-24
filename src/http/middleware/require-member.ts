import type { RequestHandler } from 'express';

import type { AuthService } from '../../auth/auth-service.js';
import { AuthenticationError, MembershipRequiredError } from '../../domain/errors.js';
import type { Member } from '../../members/store.js';
import { readSessionToken, type CookieSettings } from '../session-cookie.js';

declare module 'express-serve-static-core' {
  interface Locals {
    member?: Member;
  }
}

/**
 * Loads the signed-in member, if any, into res.locals.member. Never rejects on its own.
 */
export function loadMember(auth: AuthService, cookies: CookieSettings): RequestHandler {
  return async (req, res, next) => {
    const member = await auth.memberForSession(readSessionToken(req, cookies));
    if (member) res.locals.member = member;
    next();
  };
}

/**
 * The gate. Signed out: 401. Signed in without an active membership: 403.
 * Responses are marked private so no shared cache ever serves gated content to someone else.
 */
export const requireMember: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.vary('Cookie');
  const member = res.locals.member;
  if (!member) {
    throw new AuthenticationError('Please sign in to view this content.');
  }
  if (member.membershipStatus !== 'ACTIVE') {
    throw new MembershipRequiredError();
  }
  next();
};

export const requireSignedIn: RequestHandler = (_req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!res.locals.member) throw new AuthenticationError('Please sign in.');
  next();
};
