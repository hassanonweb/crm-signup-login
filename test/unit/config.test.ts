import { describe, expect, it } from 'vitest';

import { ConfigError, loadConfig } from '../../src/config/env.js';

const ghl = {
  GHL_API_TOKEN: 'pit-token',
  GHL_LOCATION_ID: 'loc',
  GHL_FIELD_FIRST_TOUCH_SOURCE: 'f1',
  GHL_FIELD_LAST_TOUCH_SOURCE: 'f2',
  GHL_FIELD_CONSENT_STATUS: 'f3',
};

const problems = (env: Record<string, string>) => {
  try {
    loadConfig(env);
    return [];
  } catch (error) {
    if (error instanceof ConfigError) return error.problems;
    throw error;
  }
};

describe('loadConfig', () => {
  it('loads a GoHighLevel + Postgres setup', () => {
    const config = loadConfig({ ...ghl, DATABASE_URL: 'postgresql://localhost/db' });

    expect(config.crm).toMatchObject({
      driver: 'ghl',
      baseUrl: 'https://services.leadconnectorhq.com',
      apiVersion: '2021-07-28',
      fields: { firstTouchSource: 'f1', lastTouchSource: 'f2', consentStatus: 'f3' },
    });
    expect(config.auth.cookieSecure).toBe(false);
  });

  it('lists every missing GoHighLevel setting', () => {
    expect(problems({ DATABASE_URL: 'postgresql://localhost/db' })).toEqual([
      'GHL_API_TOKEN: Required when CRM_DRIVER=ghl.',
      'GHL_LOCATION_ID: Required when CRM_DRIVER=ghl.',
      'GHL_FIELD_FIRST_TOUCH_SOURCE: Required when CRM_DRIVER=ghl.',
      'GHL_FIELD_LAST_TOUCH_SOURCE: Required when CRM_DRIVER=ghl.',
      'GHL_FIELD_CONSENT_STATUS: Required when CRM_DRIVER=ghl.',
    ]);
  });

  it('allows a fully in-memory local run without credentials', () => {
    const config = loadConfig({ CRM_DRIVER: 'memory', STORE_DRIVER: 'memory' });

    expect(config.crm.driver).toBe('memory');
    expect(config.store.driver).toBe('memory');
  });

  it('refuses unsafe production settings', () => {
    const issues = problems({
      NODE_ENV: 'production',
      CRM_DRIVER: 'memory',
      STORE_DRIVER: 'memory',
      COOKIE_SECURE: 'false',
    });

    expect(issues).toEqual(
      expect.arrayContaining([
        'CRM_DRIVER: Must be "ghl" in production.',
        'STORE_DRIVER: Must be "prisma" in production.',
        'COOKIE_SECURE: Cannot be false in production.',
      ]),
    );
  });

  it('accepts a full production setup apart from the development mailer', () => {
    const issues = problems({ NODE_ENV: 'production', ...ghl, DATABASE_URL: 'postgresql://x/db' });

    // Only the mailer, which is development-only today, stops this production config.
    expect(issues).toEqual([expect.stringMatching(/^MAIL_DRIVER:/)]);
  });

  it('parses comma-separated CORS origins', () => {
    const config = loadConfig({
      CRM_DRIVER: 'memory',
      STORE_DRIVER: 'memory',
      CORS_ORIGINS: 'https://a.com, https://b.com,',
    });

    expect(config.corsOrigins).toEqual(['https://a.com', 'https://b.com']);
  });
});
