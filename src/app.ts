import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';

import { AuthService } from './auth/auth-service.js';
import { PasswordHasher } from './auth/password-hasher.js';
import { CaptureService } from './capture/capture-service.js';
import { createContentCatalog, type ContentCatalog } from './content/catalog.js';
import type { CrmClient } from './crm/types.js';
import { errorHandler, notFound } from './http/middleware/error-handler.js';
import { limiter, RATE_LIMITS, type RateLimitRule } from './http/middleware/rate-limit.js';
import { loadMember } from './http/middleware/require-member.js';
import { requestContext } from './http/middleware/request-context.js';
import { authRoutes } from './http/routes/auth.js';
import { captureRoutes } from './http/routes/capture.js';
import { memberContentRoutes, publicContentRoutes } from './http/routes/content.js';
import type { Logger } from './lib/logger.js';
import type { Mailer } from './mail/mailer.js';
import type { Store } from './members/store.js';

export interface AppDependencies {
  crm: CrmClient;
  store: Store;
  mailer: Mailer;
  logger: Logger;
  hasher?: PasswordHasher;
  content?: ContentCatalog;
  now?: () => Date;
  settings: {
    appBaseUrl: string;
    corsOrigins: string[];
    trustProxy: boolean;
    cookieSecure: boolean;
    sessionTtlMs: number;
    resetTokenTtlMs: number;
    rateLimit: { enabled: boolean; rules?: Partial<typeof RATE_LIMITS> };
  };
}

/**
 * Builds the HTTP app from its dependencies. Nothing here reads the environment or opens
 * connections, which is what lets the tests run the real app against fakes.
 */
export function createApp(deps: AppDependencies): Express {
  const { settings } = deps;
  const hasher = deps.hasher ?? new PasswordHasher();
  const cookies = { secure: settings.cookieSecure };
  const auth = new AuthService({
    store: deps.store,
    hasher,
    mailer: deps.mailer,
    settings: {
      appBaseUrl: settings.appBaseUrl,
      sessionTtlMs: settings.sessionTtlMs,
      resetTokenTtlMs: settings.resetTokenTtlMs,
    },
    ...(deps.now ? { now: deps.now } : {}),
  });
  const capture = new CaptureService({ crm: deps.crm, store: deps.store, hasher, auth });
  const content = deps.content ?? createContentCatalog();

  const rules = { ...RATE_LIMITS, ...settings.rateLimit.rules };
  const limit = (rule: RateLimitRule) => limiter(rule, settings.rateLimit.enabled);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', settings.trustProxy ? 1 : false);

  app.use(requestContext(deps.logger));
  app.use(helmet());
  app.use(express.json({ limit: '10kb' }));
  app.use(express.urlencoded({ extended: false, limit: '10kb' }));
  app.use(cookieParser());
  app.use(loadMember(auth, cookies));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(
    '/api/capture',
    captureRoutes({
      capture,
      cookies,
      // Only the capture endpoint is called from other origins (the marketing site's forms).
      cors: cors({ origin: settings.corsOrigins, credentials: true, methods: ['POST'] }),
      limit: limit(rules.capture),
    }),
  );
  app.use(
    '/api/auth',
    authRoutes({
      auth,
      cookies,
      limits: { signIn: limit(rules.signIn), passwordReset: limit(rules.passwordReset) },
    }),
  );
  app.use('/api/content', publicContentRoutes(content));
  app.use('/api/members/content', memberContentRoutes(content));

  app.use(notFound);
  app.use(errorHandler(deps.logger));

  return app;
}
