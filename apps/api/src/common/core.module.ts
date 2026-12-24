import { Global, Module, type DynamicModule } from '@nestjs/common';

import type { Config } from '../config/env.js';
import { createLogger } from '../lib/logger.js';

import { RATE_LIMITS } from './rate-limit.js';
import { CLOCK, CONFIG, LOGGER, RATE_LIMIT_RULES, type Clock } from './tokens.js';

/** What every module may need: validated config, the logger, the clock and the rate limits. */
@Global()
@Module({})
export class CoreModule {
  static register(config: Config): DynamicModule {
    const clock: Clock = () => new Date();
    return {
      module: CoreModule,
      providers: [
        { provide: CONFIG, useValue: config },
        { provide: LOGGER, useFactory: () => createLogger(config.logLevel) },
        { provide: CLOCK, useValue: clock },
        { provide: RATE_LIMIT_RULES, useValue: RATE_LIMITS },
      ],
      exports: [CONFIG, LOGGER, CLOCK, RATE_LIMIT_RULES],
    };
  }
}
