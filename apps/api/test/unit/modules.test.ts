import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';

import { AppModule } from '../../src/app.module.js';
import { CONFIG, CRM_CLIENT } from '../../src/common/tokens.js';
import { loadConfig, type Config } from '../../src/config/env.js';
import { GoHighLevelClient } from '../../src/crm/gohighlevel/client.js';
import { InMemoryCrm } from '../../src/crm/in-memory-crm.js';

const compile = (env: NodeJS.ProcessEnv) =>
  Test.createTestingModule({
    imports: [AppModule.register(loadConfig({ LOG_LEVEL: 'silent', ...env }))],
  }).compile();

describe('AppModule wiring', () => {
  it('uses the GoHighLevel client when configured', async () => {
    const module = await compile({
      STORE_DRIVER: 'memory',
      GHL_API_TOKEN: 'pit-token',
      GHL_LOCATION_ID: 'loc',
      GHL_FIELD_FIRST_TOUCH_SOURCE: 'f1',
      GHL_FIELD_LAST_TOUCH_SOURCE: 'f2',
      GHL_FIELD_CONSENT_STATUS: 'f3',
    });

    expect(module.get(CRM_CLIENT, { strict: false })).toBeInstanceOf(GoHighLevelClient);
  });

  it('falls back to in-memory fakes for a credential-free local run', async () => {
    const module = await compile({ CRM_DRIVER: 'memory', STORE_DRIVER: 'memory' });

    expect(module.get(CRM_CLIENT, { strict: false })).toBeInstanceOf(InMemoryCrm);
    expect(module.get<Config>(CONFIG, { strict: false }).auth.cookieSecure).toBe(false);
  });
});
