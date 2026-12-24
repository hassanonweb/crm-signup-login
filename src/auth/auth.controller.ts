import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';

import { CONFIG } from '../common/tokens.js';
import { ZodValidationPipe } from '../common/zod-validation.pipe.js';
import type { Config } from '../config/env.js';
import { emailSchema, passwordSchema } from '../domain/submission.js';
import type { Member } from '../members/store.js';

import { AuthService } from './auth.service.js';
import { CurrentMember, SignedInGuard } from './member.guards.js';
import {
  clearSessionCookie,
  readSessionToken,
  setSessionCookie,
  type CookieSettings,
} from './session-cookie.js';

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

@Controller('api/auth')
export class AuthController {
  private readonly cookies: CookieSettings;

  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(CONFIG) config: Config,
  ) {
    this.cookies = { secure: config.auth.cookieSecure };
  }

  @Post('sign-in')
  @HttpCode(200)
  async signIn(
    @Body(new ZodValidationPipe(signInSchema)) body: z.output<typeof signInSchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { member, session } = await this.auth.signIn(body.email, body.password);
    setSessionCookie(res, session, this.cookies);
    return { member: publicMember(member) };
  }

  @Post('sign-out')
  @HttpCode(204)
  async signOut(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.signOut(readSessionToken(req, this.cookies));
    clearSessionCookie(res, this.cookies);
  }

  @Get('me')
  @UseGuards(SignedInGuard)
  me(@CurrentMember() member: Member) {
    return { member: publicMember(member) };
  }

  @Post('password-reset')
  @HttpCode(202)
  async requestReset(
    @Body(new ZodValidationPipe(resetRequestSchema)) body: z.output<typeof resetRequestSchema>,
  ) {
    await this.auth.requestPasswordReset(body.email);
    return {
      message: 'If an account exists for that email, we have sent a link to reset the password.',
    };
  }

  @Post('password-reset/confirm')
  @HttpCode(200)
  async confirmReset(
    @Body(new ZodValidationPipe(resetConfirmSchema)) body: z.output<typeof resetConfirmSchema>,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.resetPassword(body.token, body.password);
    // Every session was revoked, including any on this browser.
    clearSessionCookie(res, this.cookies);
    return { message: 'Your password has been changed. Please sign in.' };
  }
}
