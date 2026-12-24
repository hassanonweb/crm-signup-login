import { Module } from '@nestjs/common';

import { LOGGER, MAILER } from '../common/tokens.js';
import type { Logger } from '../lib/logger.js';

import { LogMailer, type Mailer } from './mailer.js';

@Module({
  providers: [
    {
      provide: MAILER,
      inject: [LOGGER],
      useFactory: (logger: Logger): Mailer => new LogMailer(logger),
    },
  ],
  exports: [MAILER],
})
export class MailModule {}
