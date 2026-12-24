import { Inject, Module, type OnApplicationShutdown } from '@nestjs/common';

import { CONFIG, LOGGER, STORE } from '../common/tokens.js';
import type { Config } from '../config/env.js';
import type { Logger } from '../lib/logger.js';

import { createInMemoryStore } from './in-memory-store.js';
import { createPrismaStore } from './prisma-store.js';
import type { Store } from './store.js';

@Module({
  providers: [
    {
      provide: STORE,
      inject: [CONFIG, LOGGER],
      useFactory: ({ store }: Config, logger: Logger): Store => {
        if (store.driver === 'prisma') return createPrismaStore();
        logger.warn('STORE_DRIVER=memory: member accounts are lost when the server stops');
        return createInMemoryStore();
      },
    },
  ],
  exports: [STORE],
})
export class MembersModule implements OnApplicationShutdown {
  constructor(@Inject(STORE) private readonly store: Store) {}

  /** Runs after the server has stopped taking requests. */
  async onApplicationShutdown(): Promise<void> {
    await this.store.close();
  }
}
