import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

const csv = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    APP_BASE_URL: z.url().default('http://localhost:3000'),
    /** Origins allowed to post forms from the browser, e.g. the marketing site. */
    CORS_ORIGINS: csv.default([]),
    /** Set when running behind a load balancer so rate limits see the real client IP. */
    TRUST_PROXY: bool.default(false),

    STORE_DRIVER: z.enum(['prisma', 'memory']).default('prisma'),
    DATABASE_URL: z.string().optional(),

    CRM_DRIVER: z.enum(['ghl', 'memory']).default('ghl'),
    GHL_API_BASE_URL: z.url().default('https://services.leadconnectorhq.com'),
    GHL_API_VERSION: z.string().default('2021-07-28'),
    GHL_API_TOKEN: z.string().optional(),
    GHL_LOCATION_ID: z.string().optional(),
    GHL_FIELD_FIRST_TOUCH_SOURCE: z.string().optional(),
    GHL_FIELD_LAST_TOUCH_SOURCE: z.string().optional(),
    GHL_FIELD_CONSENT_STATUS: z.string().optional(),
    GHL_TIMEOUT_MS: z.coerce.number().int().positive().default(8000),
    GHL_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),

    MAIL_DRIVER: z.enum(['log']).default('log'),

    SESSION_TTL_HOURS: z.coerce
      .number()
      .positive()
      .default(24 * 7),
    RESET_TOKEN_TTL_MINUTES: z.coerce.number().positive().default(30),
    COOKIE_SECURE: bool.optional(),
    RATE_LIMIT_ENABLED: bool.default(true),
  })
  .superRefine((env, ctx) => {
    const requireFor = (condition: boolean, keys: (keyof typeof env)[], reason: string) => {
      if (!condition) return;
      for (const key of keys) {
        if (!env[key])
          ctx.addIssue({ code: 'custom', path: [key], message: `Required ${reason}.` });
      }
    };
    requireFor(
      env.CRM_DRIVER === 'ghl',
      [
        'GHL_API_TOKEN',
        'GHL_LOCATION_ID',
        'GHL_FIELD_FIRST_TOUCH_SOURCE',
        'GHL_FIELD_LAST_TOUCH_SOURCE',
        'GHL_FIELD_CONSENT_STATUS',
      ],
      'when CRM_DRIVER=ghl',
    );
    requireFor(env.STORE_DRIVER === 'prisma', ['DATABASE_URL'], 'when STORE_DRIVER=prisma');

    if (env.NODE_ENV === 'production') {
      const forbid = (ok: boolean, path: string, message: string) => {
        if (!ok) ctx.addIssue({ code: 'custom', path: [path], message });
      };
      forbid(env.CRM_DRIVER === 'ghl', 'CRM_DRIVER', 'Must be "ghl" in production.');
      forbid(env.STORE_DRIVER === 'prisma', 'STORE_DRIVER', 'Must be "prisma" in production.');
      forbid(env.COOKIE_SECURE !== false, 'COOKIE_SECURE', 'Cannot be false in production.');
      // The only mailer so far writes reset links to the log, which must not happen in production.
      forbid(false, 'MAIL_DRIVER', 'The log mailer is for development only. Add a mail provider.');
    }
  });

export type Env = z.output<typeof envSchema>;

export interface Config {
  env: Env['NODE_ENV'];
  port: number;
  logLevel: Env['LOG_LEVEL'];
  appBaseUrl: string;
  corsOrigins: string[];
  trustProxy: boolean;
  store: { driver: 'prisma' | 'memory' };
  crm:
    | { driver: 'memory' }
    | {
        driver: 'ghl';
        baseUrl: string;
        apiVersion: string;
        token: string;
        locationId: string;
        fields: { firstTouchSource: string; lastTouchSource: string; consentStatus: string };
        timeoutMs: number;
        maxRetries: number;
      };
  mail: { driver: 'log' };
  auth: { sessionTtlMs: number; resetTokenTtlMs: number; cookieSecure: boolean };
  rateLimit: { enabled: boolean };
}

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid configuration:\n  ${problems.join('\n  ')}`);
    this.name = 'ConfigError';
  }
}

/** Reads and checks the environment once at startup, so a bad deploy fails fast and loudly. */
export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    throw new ConfigError(
      parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`),
    );
  }
  const env = parsed.data;

  return {
    env: env.NODE_ENV,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    appBaseUrl: env.APP_BASE_URL,
    corsOrigins: env.CORS_ORIGINS,
    trustProxy: env.TRUST_PROXY,
    store: { driver: env.STORE_DRIVER },
    crm:
      env.CRM_DRIVER === 'memory'
        ? { driver: 'memory' }
        : {
            driver: 'ghl',
            baseUrl: env.GHL_API_BASE_URL,
            apiVersion: env.GHL_API_VERSION,
            token: env.GHL_API_TOKEN ?? '',
            locationId: env.GHL_LOCATION_ID ?? '',
            fields: {
              firstTouchSource: env.GHL_FIELD_FIRST_TOUCH_SOURCE ?? '',
              lastTouchSource: env.GHL_FIELD_LAST_TOUCH_SOURCE ?? '',
              consentStatus: env.GHL_FIELD_CONSENT_STATUS ?? '',
            },
            timeoutMs: env.GHL_TIMEOUT_MS,
            maxRetries: env.GHL_MAX_RETRIES,
          },
    mail: { driver: env.MAIL_DRIVER },
    auth: {
      sessionTtlMs: env.SESSION_TTL_HOURS * 60 * 60 * 1000,
      resetTokenTtlMs: env.RESET_TOKEN_TTL_MINUTES * 60 * 1000,
      cookieSecure: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
    },
    rateLimit: { enabled: env.RATE_LIMIT_ENABLED },
  };
}
