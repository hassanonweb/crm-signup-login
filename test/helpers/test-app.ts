import type { Express } from 'express';
import { pino } from 'pino';
import request from 'supertest';

import { createApp, type AppDependencies } from '../../src/app.js';
import { PasswordHasher } from '../../src/auth/password-hasher.js';
import { InMemoryCrm } from '../../src/crm/in-memory-crm.js';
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

export function buildTestApp(
  store: Store,
  overrides: { rateLimit?: AppDependencies['settings']['rateLimit'] } = {},
): TestApp {
  const crm = new InMemoryCrm();
  const mailer = new InMemoryMailer();
  const clock = {
    // Starts at real time: the browser drops cookies whose expiry is already past.
    now: new Date(),
    advance(ms: number) {
      this.now = new Date(this.now.getTime() + ms);
    },
  };

  const app = createApp({
    crm,
    store,
    mailer,
    logger: pino({ level: 'silent' }),
    hasher: fastHasher,
    now: () => clock.now,
    settings: {
      appBaseUrl: 'https://members.example.com',
      corsOrigins: ['https://www.example.com'],
      trustProxy: false,
      cookieSecure: false,
      sessionTtlMs: 60 * 60 * 1000,
      resetTokenTtlMs: 30 * 60 * 1000,
      rateLimit: overrides.rateLimit ?? { enabled: false },
    },
  });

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
