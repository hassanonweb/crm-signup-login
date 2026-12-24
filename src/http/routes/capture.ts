import { Router, type RequestHandler } from 'express';

import type { CaptureService } from '../../capture/capture-service.js';
import { setSessionCookie, type CookieSettings } from '../session-cookie.js';

/**
 * POST /api/capture: the one endpoint every website form posts to.
 * The browser never sees CRM credentials; they are only used server-side by the CRM client.
 *
 * A plain lead gets the same 202 whether the email was new or already known, so the form
 * cannot be used to check who is in the CRM.
 */
export function captureRoutes(deps: {
  capture: CaptureService;
  cookies: CookieSettings;
  cors: RequestHandler;
  limit: RequestHandler;
}): Router {
  const router = Router();

  router.options('/', deps.cors);
  router.post('/', deps.cors, deps.limit, async (req, res) => {
    const result = await deps.capture.capture(req.body);

    if (result.kind === 'member') {
      setSessionCookie(res, result.session, deps.cookies);
      res.status(201).json({ message: 'Welcome! Your membership is active.' });
      return;
    }
    res.status(202).json({ message: 'Thanks, we have your details.' });
  });

  return router;
}
