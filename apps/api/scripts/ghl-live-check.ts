/**
 * Checks this app against a real GoHighLevel sub-account: npm run ghl:check -w apps/api
 *
 * Uses the GHL_* values in apps/api/.env. Creates one test contact with a made-up address at
 * example.com, puts it through AC1 to AC3 using the real app, and deletes it at the end. No other
 * contact is touched, and no email is sent by this app. Use a test sub-account if yours has
 * workflows that react to new contacts.
 */
import assert from 'node:assert/strict';

import { loadConfig } from '../src/config/env.js';
import { GoHighLevelClient } from '../src/crm/gohighlevel/client.js';
import { createInMemoryStore } from '../src/members/in-memory-store.js';
import { buildTestApp } from '../test/helpers/test-app.js';

interface RawContact {
  id: string;
  tags?: string[];
  customFields?: { id: string; value?: unknown }[];
}

const config = loadConfig({ ...process.env, CRM_DRIVER: 'ghl', STORE_DRIVER: 'memory' });
assert(config.crm.driver === 'ghl');
const { baseUrl, token, apiVersion, locationId, fields } = config.crm;

/** Direct calls, so the results do not depend on the client being checked. */
async function ghl(method: string, path: string, body?: object): Promise<{ contact?: RawContact }> {
  const response = await fetch(new URL(path, baseUrl), {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Version: apiVersion,
      'Content-Type': 'application/json',
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`GoHighLevel answered ${response.status}: ${text}`);
  return JSON.parse(text) as { contact?: RawContact };
}

const email = `crm-check-${Date.now()}@example.com`;
const query = new URLSearchParams({ locationId, email }).toString();
const findByEmail = async () => (await ghl('GET', `/contacts/search/duplicate?${query}`)).contact;
const read = async (id: string) => {
  const { contact } = await ghl('GET', `/contacts/${id}`);
  assert(contact);
  const custom = new Map(contact.customFields?.map((field) => [field.id, field.value]));
  return {
    tags: contact.tags ?? [],
    firstTouch: custom.get(fields.firstTouchSource),
    lastTouch: custom.get(fields.lastTouchSource),
    consent: custom.get(fields.consentStatus),
  };
};

const crm = new GoHighLevelClient({ ...config.crm, retryBaseDelayMs: 250 });
const t = await buildTestApp(createInMemoryStore(), { crm });
const submit = (body: object, status: number) =>
  t.browser().post('/api/capture').send(body).expect(status);
const pass = (text: string) => process.stdout.write(`  ok  ${text}\n`);

let id: string | undefined;
try {
  await submit({ firstName: 'Check' }, 422);
  pass('AC1: a missing email is rejected');

  await submit({ email, firstName: 'Check', source: 'live-check', consent: true }, 202);
  id = (await findByEmail())?.id;
  assert(id, 'The new contact was not found by email.');
  const created = await read(id);
  assert.equal(created.firstTouch, 'live-check');
  assert.equal(created.consent, 'granted');
  pass('a new contact is created with its first-touch source and consent');

  await submit(
    { email: ` ${email.toUpperCase()} `, source: 'second', password: 'live check password' },
    201,
  );
  assert.equal((await findByEmail())?.id, id);
  const updated = await read(id);
  assert.equal(updated.firstTouch, 'live-check');
  assert.equal(updated.lastTouch, 'second');
  assert(updated.tags.includes('member'));
  pass('AC2: the same email in capitals updates that contact, and first-touch is kept');

  await ghl('PUT', `/contacts/${id}`, {
    customFields: [{ id: fields.consentStatus, field_value: 'withdrawn' }],
  });
  await submit({ email, consent: true }, 202);
  assert.equal((await read(id)).consent, 'withdrawn');
  pass('AC3: consent stays withdrawn when the box is ticked');

  await ghl('PUT', `/contacts/${id}`, {
    customFields: [{ id: fields.consentStatus, field_value: '' }],
    dndSettings: { Email: { status: 'active' } },
  });
  await submit({ email, consent: true }, 202);
  assert.notEqual((await read(id)).consent, 'granted');
  pass('AC3: an email unsubscribe in GoHighLevel counts as a withdrawal');
} finally {
  id ??= (await findByEmail().catch(() => undefined))?.id;
  if (id) {
    await ghl('DELETE', `/contacts/${id}`);
    pass('the test contact was deleted');
  }
}
process.stdout.write('\nGoHighLevel live check passed.\n');
