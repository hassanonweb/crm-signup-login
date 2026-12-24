import {
  Inject,
  Module,
  RequestMethod,
  type MiddlewareConsumer,
  type NestModule,
} from '@nestjs/common';
import cors from 'cors';

import { AuthModule } from '../auth/auth.module.js';
import { limiter, type RateLimits } from '../common/rate-limit.js';
import { CONFIG, RATE_LIMIT_RULES } from '../common/tokens.js';
import type { Config } from '../config/env.js';
import { CrmModule } from '../crm/crm.module.js';
import { MembersModule } from '../members/members.module.js';

import { CaptureController } from './capture.controller.js';
import { CaptureService } from './capture.service.js';

@Module({
  imports: [AuthModule, CrmModule, MembersModule],
  controllers: [CaptureController],
  providers: [CaptureService],
})
export class CaptureModule implements NestModule {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(RATE_LIMIT_RULES) private readonly rules: RateLimits,
  ) {}

  configure(consumer: MiddlewareConsumer): void {
    // Only the capture endpoint is called from other origins (the marketing site's forms).
    consumer
      .apply(cors({ origin: this.config.corsOrigins, credentials: true, methods: ['POST'] }))
      .forRoutes(
        { path: 'api/capture', method: RequestMethod.OPTIONS },
        { path: 'api/capture', method: RequestMethod.POST },
      );
    consumer
      .apply(limiter(this.rules.capture, this.config.rateLimit.enabled))
      .forRoutes({ path: 'api/capture', method: RequestMethod.POST });
  }
}
