import type { AppDependencies } from './app.js';
import type { Config } from './config/env.js';
import { GoHighLevelClient } from './crm/gohighlevel/client.js';
import { InMemoryCrm } from './crm/in-memory-crm.js';
import type { CrmClient } from './crm/types.js';
import type { Logger } from './lib/logger.js';
import { LogMailer } from './mail/mailer.js';
import { createInMemoryStore } from './members/in-memory-store.js';
import { createPrismaStore } from './members/prisma-store.js';

/** Turns configuration into real dependencies. The only place that picks implementations. */
export function buildDependencies(config: Config, logger: Logger): AppDependencies {
  let crm: CrmClient;
  if (config.crm.driver === 'ghl') {
    crm = new GoHighLevelClient({ ...config.crm, retryBaseDelayMs: 250 });
  } else {
    logger.warn('CRM_DRIVER=memory: submissions are kept in memory and not sent to GoHighLevel');
    crm = new InMemoryCrm();
  }

  if (config.store.driver === 'memory') {
    logger.warn('STORE_DRIVER=memory: member accounts are lost when the server stops');
  }
  const store = config.store.driver === 'prisma' ? createPrismaStore() : createInMemoryStore();

  return {
    crm,
    store,
    mailer: new LogMailer(logger),
    logger,
    settings: {
      appBaseUrl: config.appBaseUrl,
      corsOrigins: config.corsOrigins,
      trustProxy: config.trustProxy,
      cookieSecure: config.auth.cookieSecure,
      sessionTtlMs: config.auth.sessionTtlMs,
      resetTokenTtlMs: config.auth.resetTokenTtlMs,
      rateLimit: { enabled: config.rateLimit.enabled },
    },
  };
}
