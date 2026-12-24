import { Body, Controller, HttpStatus, Inject, Post, Res } from '@nestjs/common';
import type { Response } from 'express';

import { setSessionCookie } from '../auth/session-cookie.js';
import { CONFIG } from '../common/tokens.js';
import type { Config } from '../config/env.js';

import { CaptureService } from './capture.service.js';

/**
 * POST /api/capture: the one endpoint every website form posts to.
 * The browser never sees CRM credentials; they are only used server-side by the CRM client.
 *
 * A plain lead gets the same 202 whether the email was new or already known, so the form
 * cannot be used to check who is in the CRM.
 */
@Controller('api/capture')
export class CaptureController {
  constructor(
    @Inject(CaptureService) private readonly capture: CaptureService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** The body is validated by the service, so no caller can reach the CRM without it. */
  @Post()
  async submit(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const result = await this.capture.capture(body);

    if (result.kind === 'member') {
      setSessionCookie(res, result.session, { secure: this.config.auth.cookieSecure });
      res.status(HttpStatus.CREATED);
      return { message: 'Welcome! Your membership is active.' };
    }
    res.status(HttpStatus.ACCEPTED);
    return { message: 'Thanks, we have your details.' };
  }
}
