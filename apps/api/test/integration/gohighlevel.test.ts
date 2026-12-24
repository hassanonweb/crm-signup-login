/**
 * AC1 to AC3 again, with the real GoHighLevel client talking HTTP to a server that follows
 * GoHighLevel's published rules, instead of the in-memory CRM.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { GoHighLevelClient } from '../../src/crm/gohighlevel/client.js';
import { createInMemoryStore } from '../../src/members/in-memory-store.js';
import {
  GHL_LOCATION,
  GHL_TOKEN,
  startGhlServer,
  type StoredContact,
} from '../helpers/ghl-server.js';
import { buildTestApp, join, type TestApp } from '../helpers/test-app.js';

const fields = { firstTouchSource: 'first', lastTouchSource: 'last', consentStatus: 'consent' };
const custom = (contact: StoredContact | undefined) =>
  Object.fromEntries(contact?.customFields.map(({ id, value }) => [id, value]) ?? []);

describe('capture through the real GoHighLevel client', () => {
  let ghl: Awaited<ReturnType<typeof startGhlServer>>;
  let t: TestApp;

  beforeEach(async () => {
    ghl = await startGhlServer();
    const crm = new GoHighLevelClient({
      baseUrl: ghl.url,
      token: GHL_TOKEN,
      locationId: GHL_LOCATION,
      apiVersion: '2021-07-28',
      fields,
      timeoutMs: 2000,
      maxRetries: 0,
      retryBaseDelayMs: 1,
    });
    t = await buildTestApp(createInMemoryStore(), { crm });
  });

  afterEach(() => ghl.close());

  const submit = (body: object) => t.browser().post('/api/capture').send(body);

  it('AC1: a missing email sends nothing to GoHighLevel', async () => {
    await submit({ firstName: 'Ada' }).expect(422);

    expect(ghl.requests).toEqual([]);
  });

  it('creates a new contact with its sources, consent and member tag', async () => {
    await join(t, { email: 'New@X.com', firstName: 'Ada', source: 'webinar', consent: true });

    expect(ghl.contacts).toHaveLength(1);
    expect(ghl.contacts[0]).toMatchObject({
      email: 'new@x.com',
      firstName: 'Ada',
      source: 'webinar',
      tags: ['member'],
    });
    expect(custom(ghl.contacts[0])).toEqual({
      first: 'webinar',
      last: 'webinar',
      consent: 'granted',
    });
  });

  it('AC2: updates the existing contact, keeping its tags and first-touch source', async () => {
    const contact = ghl.seed({
      email: 'a@x.com',
      source: 'ads',
      tags: ['vip'],
      customFields: [{ id: 'first', value: 'ads' }],
    });

    await join(t, { email: ' A@X.com ', firstName: 'Ada', source: 'newsletter' });

    expect(ghl.contacts).toHaveLength(1);
    expect(contact).toMatchObject({ firstName: 'Ada', source: 'ads', tags: ['vip', 'member'] });
    expect(custom(contact)).toEqual({ first: 'ads', last: 'newsletter' });
  });

  it('AC2: a match on an additional email does not replace the primary email', async () => {
    const contact = ghl.seed({
      email: 'main@x.com',
      additionalEmails: [{ email: 'a@x.com' }],
    });

    await submit({ email: 'a@x.com', firstName: 'Ada' }).expect(202);

    expect(ghl.contacts).toHaveLength(1);
    expect(contact).toMatchObject({ email: 'main@x.com', firstName: 'Ada' });
  });

  it.each<[string, Partial<StoredContact>]>([
    ['the consent field', { customFields: [{ id: 'consent', value: 'withdrawn' }] }],
    ['an email unsubscribe', { dndSettings: { Email: { status: 'active' } } }],
    ['a permanent email opt-out', { dndSettings: { Email: { status: 'permanent' } } }],
    ['Do Not Disturb', { dnd: true }],
  ])('AC3: a withdrawal through %s survives a ticked box', async (_label, withdrawal) => {
    const contact = ghl.seed({ email: 'a@x.com', ...withdrawal });
    const before = custom(contact).consent;

    await submit({ email: 'a@x.com', consent: true }).expect(202);

    expect(custom(contact).consent).toBe(before);
    expect(contact).toMatchObject(
      withdrawal.customFields ? { email: 'a@x.com' } : { ...withdrawal },
    );
  });

  it('AC3: protected fields survive when upsert finds the contact by phone', async () => {
    const contact = ghl.seed({
      email: 'old@x.com',
      phone: '+15550100',
      source: 'ads',
      tags: ['vip'],
      customFields: [
        { id: 'first', value: 'ads' },
        { id: 'consent', value: 'withdrawn' },
      ],
    });

    await submit({
      email: 'new@x.com',
      phone: '+15550100',
      source: 'newsletter',
      consent: true,
      password: 'correct horse battery',
    }).expect(201);

    expect(ghl.contacts).toHaveLength(1);
    expect(contact).toMatchObject({ source: 'ads', tags: ['vip', 'member'] });
    expect(custom(contact)).toEqual({ first: 'ads', last: 'newsletter', consent: 'withdrawn' });
  });
});
