import {
  createParamDecorator,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request, Response } from 'express';

import { CONFIG } from '../common/tokens.js';
import type { Config } from '../config/env.js';
import { AuthenticationError, MembershipRequiredError } from '../domain/errors.js';
import type { Member } from '../members/store.js';

import { AuthService } from './auth.service.js';
import { readSessionToken } from './session-cookie.js';

declare module 'express-serve-static-core' {
  interface Locals {
    member?: Member;
  }
}

/** Lets a signed-in member through, whatever their membership status. Signed out: 401. */
@Injectable()
export class SignedInGuard implements CanActivate {
  protected readonly signedOutMessage: string = 'Please sign in.';

  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const res = http.getResponse<Response>();
    // Set before any refusal, so no shared cache ever serves one visitor's answer to another.
    res.setHeader('Cache-Control', 'private, no-store');
    res.vary('Cookie');

    const token = readSessionToken(http.getRequest<Request>(), {
      secure: this.config.auth.cookieSecure,
    });
    const member = await this.auth.memberForSession(token);
    if (!member) throw new AuthenticationError(this.signedOutMessage);
    this.check(member);

    res.locals.member = member;
    return true;
  }

  protected check(_member: Member): void {
    // Being signed in is enough here.
  }
}

/** The gate for members' content. Signed out: 401. Without an active membership: 403. */
@Injectable()
export class ActiveMemberGuard extends SignedInGuard {
  protected override readonly signedOutMessage = 'Please sign in to view this content.';

  protected override check(member: Member): void {
    if (member.membershipStatus !== 'ACTIVE') throw new MembershipRequiredError();
  }
}

/** The member loaded by one of the guards above. */
export const CurrentMember = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const { member } = context.switchToHttp().getResponse<Response>().locals;
  if (!member) throw new AuthenticationError('Please sign in.');
  return member;
});
