import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { Express } from 'express';
import request from 'supertest';

import { AppModule } from '../../src/app.module.js';
import { APP_OPTIONS, setupApp } from '../../src/app.setup.js';
import { PasswordHasher } from '../../src/auth/password-hasher.js';
import { RATE_LIMITS, type RateLimits } from '../../src/common/rate-limit.js';
import { CLOCK, CRM_CLIENT, MAILER, RATE_LIMIT_RULES, STORE } from '../../src/common/tokens.js';
import type { Config } from '../../src/config/env.js';
import { InMemoryCrm } from '../../src/crm/in-memory-crm.js';
import type { CrmClient } from '../../src/crm/types.js';
import { InMemoryMailer } from '../../src/mail/mailer.js';
import type { Store } from '../../src/members/store.js';

/** Real scrypt, low cost, so the suite stays fast. Production uses DEFAULT_SCRYPT_PARAMS. */
export const fastHasher = new PasswordHasher({ N: 2 ** 10, r: 8, p: 1 });

export const GATED_URL = '/api/members/content/member-guide';
export const PASSWORD = 'correct horse battery';

export interface TestApp {
  app: Express;
  crm: InMemoryCrm;
  mailer: InMemoryMailer;
  store: Store;
  /** A browser-like client that keeps cookies between requests. */
  browser: () => ReturnType<typeof request.agent>;
  clock: { now: Date; advance: (ms: number) => void };
}

/** The real Nest app, with fakes swapped in for the CRM, store, mailer, clock and hasher. */
export async function buildTestApp(
  store: Store,
  overrides: { rateLimits?: Partial<RateLimits>; crm?: CrmClient } = {},
): Promise<TestApp> {
  const crm = new InMemoryCrm();
  const mailer = new InMemoryMailer();
  const clock = {
    // Starts at real time: the browser drops cookies whose expiry is already past.
    now: new Date(),
    advance(ms: number) {
      this.now = new Date(this.now.getTime() + ms);
    },
  };

  const config: Config = {
    env: 'test',
    port: 0,
    logLevel: 'silent',
    appBaseUrl: 'https://members.example.com',
    corsOrigins: ['https://www.example.com'],
    trustProxy: false,
    store: { driver: 'memory' },
    crm: { driver: 'memory' },
    mail: { driver: 'log' },
    auth: {
      cookieSecure: false,
      sessionTtlMs: 60 * 60 * 1000,
      resetTokenTtlMs: 30 * 60 * 1000,
    },
    rateLimit: { enabled: overrides.rateLimits !== undefined },
  };
  const module = await Test.createTestingModule({ imports: [AppModule.register(config)] })
    .overrideProvider(CRM_CLIENT)
    .useValue(overrides.crm ?? crm)
    .overrideProvider(STORE)
    .useValue(store)
    .overrideProvider(MAILER)
    .useValue(mailer)
    .overrideProvider(CLOCK)
    .useValue(() => clock.now)
    .overrideProvider(PasswordHasher)
    .useValue(fastHasher)
    .overrideProvider(RATE_LIMIT_RULES)
    .useValue({ ...RATE_LIMITS, ...overrides.rateLimits })
    .compile();

  const nest = module.createNestApplication<NestExpressApplication>(APP_OPTIONS);
  setupApp(nest);
  await nest.init();
  const app = nest.getHttpAdapter().getInstance();

  return { app, crm, mailer, store, browser: () => request.agent(app), clock };
}

export interface JoinFields {
  email: string;
  password?: string;
  consent?: boolean;
  source?: string;
  firstName?: string;
}

/** Submits the join form from a fresh browser and returns that (now signed-in) browser. */
export async function join(t: TestApp, fields: JoinFields) {
  const browser = t.browser();
  await browser
    .post('/api/capture')
    .send({ password: PASSWORD, source: 'join-page', ...fields })
    .expect(201);
  return browser;
}
