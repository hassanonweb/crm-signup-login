import { pino } from 'pino';
import { describe, expect, it } from 'vitest';

import { loadConfig } from '../../src/config/env.js';
import { buildDependencies } from '../../src/container.js';
import { GoHighLevelClient } from '../../src/crm/gohighlevel/client.js';
import { InMemoryCrm } from '../../src/crm/in-memory-crm.js';

const logger = pino({ level: 'silent' });

describe('buildDependencies', () => {
  it('wires the GoHighLevel client when configured', () => {
    const config = loadConfig({
      STORE_DRIVER: 'memory',
      GHL_API_TOKEN: 'pit-token',
      GHL_LOCATION_ID: 'loc',
      GHL_FIELD_FIRST_TOUCH_SOURCE: 'f1',
      GHL_FIELD_LAST_TOUCH_SOURCE: 'f2',
      GHL_FIELD_CONSENT_STATUS: 'f3',
    });

    expect(buildDependencies(config, logger).crm).toBeInstanceOf(GoHighLevelClient);
  });

  it('falls back to in-memory fakes for a credential-free local run', () => {
    const deps = buildDependencies(
      loadConfig({ CRM_DRIVER: 'memory', STORE_DRIVER: 'memory' }),
      logger,
    );

    expect(deps.crm).toBeInstanceOf(InMemoryCrm);
    expect(deps.settings.cookieSecure).toBe(false);
  });
});
