import { Module } from '@nestjs/common';

import { CONFIG, CRM_CLIENT, LOGGER } from '../common/tokens.js';
import type { Config } from '../config/env.js';
import type { Logger } from '../lib/logger.js';

import { GoHighLevelClient } from './gohighlevel/client.js';
import { InMemoryCrm } from './in-memory-crm.js';
import type { CrmClient } from './types.js';

@Module({
  providers: [
    {
      provide: CRM_CLIENT,
      inject: [CONFIG, LOGGER],
      useFactory: ({ crm }: Config, logger: Logger): CrmClient => {
        if (crm.driver === 'ghl') return new GoHighLevelClient({ ...crm, retryBaseDelayMs: 250 });
        logger.warn('CRM_DRIVER=memory: submissions are kept in memory, not sent to GoHighLevel');
        return new InMemoryCrm();
      },
    },
  ],
  exports: [CRM_CLIENT],
})
export class CrmModule {}
