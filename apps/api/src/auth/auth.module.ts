import {
  Inject,
  Module,
  RequestMethod,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';

import { limiter, type RateLimits } from '../common/rate-limit.js';
import { CONFIG, RATE_LIMIT_RULES } from '../common/tokens.js';
import type { Config } from '../config/env.js';
import { MailModule } from '../mail/mail.module.js';
import { MembersModule } from '../members/members.module.js';

import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { PasswordHasher } from './password-hasher.js';

@Module({
  imports: [MembersModule, MailModule],
  controllers: [AuthController],
  providers: [AuthService, { provide: PasswordHasher, useFactory: () => new PasswordHasher() }],
  exports: [AuthService, PasswordHasher],
})
export class AuthModule implements NestModule {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(RATE_LIMIT_RULES) private readonly rules: RateLimits,
  ) {}

  configure(consumer: MiddlewareConsumer): void {
    const { enabled } = this.config.rateLimit;
    consumer
      .apply(limiter(this.rules.signIn, enabled))
      .forRoutes({ path: 'api/auth/sign-in', method: RequestMethod.POST });
    // One limiter for both steps, so they share a single allowance.
    consumer
      .apply(limiter(this.rules.passwordReset, enabled))
      .forRoutes(
        { path: 'api/auth/password-reset', method: RequestMethod.POST },
        { path: 'api/auth/password-reset/confirm', method: RequestMethod.POST },
      );
  }
}
