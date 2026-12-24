import { Router, type RequestHandler } from 'express';
import { z } from 'zod';

import type { AuthService } from '../../auth/auth-service.js';
import { AuthenticationError } from '../../domain/errors.js';
import { emailSchema, parseWith, passwordSchema } from '../../domain/submission.js';
import type { Member } from '../../members/store.js';
import { requireSignedIn } from '../middleware/require-member.js';
import {
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
  type CookieSettings,
} from '../session-cookie.js';

const signInSchema = z.object({
  email: emailSchema,
  password: z.string({ error: 'Password is required.' }).min(1, 'Password is required.').max(200),
});

const resetRequestSchema = z.object({ email: emailSchema });

const resetConfirmSchema = z.object({
  token: z
    .string({ error: 'Reset token is required.' })
    .min(1, 'Reset token is required.')
    .max(200),
  password: passwordSchema,
});

function publicMember(member: Member) {
  return { email: member.email, membershipStatus: member.membershipStatus };
}

export function authRoutes(deps: {
  auth: AuthService;
  cookies: CookieSettings;
  limits: { signIn: RequestHandler; passwordReset: RequestHandler };
}): Router {
  const { auth, cookies } = deps;
  const router = Router();

  router.post('/sign-in', deps.limits.signIn, async (req, res) => {
    const { email, password } = parseWith(signInSchema, req.body);
    const { member, session } = await auth.signIn(email, password);
    setSessionCookie(res, session, cookies);
    res.json({ member: publicMember(member) });
  });

  router.post('/sign-out', async (req, res) => {
    await auth.signOut(readSessionToken(req, cookies));
    clearSessionCookie(res, cookies);
    res.status(204).end();
  });

  router.get('/me', requireSignedIn, (_req, res) => {
    const { member } = res.locals;
    if (!member) throw new AuthenticationError('Please sign in.');
    res.json({ member: publicMember(member) });
  });

  router.post('/password-reset', deps.limits.passwordReset, async (req, res) => {
    const { email } = parseWith(resetRequestSchema, req.body);
    await auth.requestPasswordReset(email);
    res.status(202).json({
      message: 'If an account exists for that email, we have sent a link to reset the password.',
    });
  });

  router.post('/password-reset/confirm', deps.limits.passwordReset, async (req, res) => {
    const { token, password } = parseWith(resetConfirmSchema, req.body);
    await auth.resetPassword(token, password);
    // Every session was revoked, including any on this browser.
    clearSessionCookie(res, cookies);
    res.json({ message: 'Your password has been changed. Please sign in.' });
  });

  return router;
}
