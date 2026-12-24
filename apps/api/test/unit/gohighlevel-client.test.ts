import { describe, expect, it, vi } from 'vitest';

import { GoHighLevelClient, type GoHighLevelConfig } from '../../src/crm/gohighlevel/client.js';
import { fromGhlContact } from '../../src/crm/gohighlevel/mapper.js';
import { CrmUnavailableError } from '../../src/domain/errors.js';

const fields = {
  firstTouchSource: 'cf_first',
  lastTouchSource: 'cf_last',
  consentStatus: 'cf_consent',
};

const config: GoHighLevelConfig = {
  baseUrl: 'https://services.leadconnectorhq.com',
  token: 'pit-secret-token',
  locationId: 'loc_123',
  apiVersion: '2021-07-28',
  fields,
  timeoutMs: 1000,
  maxRetries: 2,
  retryBaseDelayMs: 100,
};

const ghlContact = {
  id: 'c1',
  email: 'a@x.com',
  firstName: 'Ada',
  tags: ['newsletter'],
  customFields: [
    { id: 'cf_first', value: 'ads' },
    { id: 'cf_last', value: 'blog' },
    { id: 'cf_consent', value: 'granted' },
  ],
};

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

function setup(...responses: (Response | Error)[]) {
  const fetch = vi.fn<typeof globalThis.fetch>();
  for (const response of responses) {
    if (response instanceof Error) fetch.mockRejectedValueOnce(response);
    else fetch.mockResolvedValueOnce(response);
  }
  const sleep = vi.fn((_ms: number) => Promise.resolve());
  const client = new GoHighLevelClient(config, { fetch, sleep });
  const call = (index: number) => {
    const [url, init] = fetch.mock.calls[index]!;
    return {
      url: (url as URL).href,
      method: init?.method,
      headers: init?.headers as Record<string, string>,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
  };
  return { client, fetch, sleep, call };
}

describe('GoHighLevelClient', () => {
  it('searches for a duplicate by email within the location, with v2 headers', async () => {
    const { client, call } = setup(json({ contact: ghlContact }));

    const found = await client.findContactByEmail('a@x.com');

    expect(call(0)).toMatchObject({
      url: 'https://services.leadconnectorhq.com/contacts/search/duplicate?locationId=loc_123&email=a%40x.com',
      method: 'GET',
      headers: {
        Authorization: 'Bearer pit-secret-token',
        Version: '2021-07-28',
        Accept: 'application/json',
      },
    });
    expect(found).toMatchObject({
      id: 'c1',
      firstTouchSource: 'ads',
      lastTouchSource: 'blog',
      consent: 'granted',
    });
  });

  it('returns null when GoHighLevel has no contact for the email', async () => {
    const { client } = setup(json({ contact: null }));

    await expect(client.findContactByEmail('nobody@x.com')).resolves.toBeNull();
  });

  it('creates through upsert, then adds the protected fields and tags to the new contact', async () => {
    const { client, call } = setup(
      json({ new: true, contact: { id: 'c1', customFields: [] } }, 201),
      json({ succeeded: true, contact: ghlContact }),
      json({ tags: ['member'] }, 201),
    );

    await client.createContact({
      email: 'a@x.com',
      firstName: 'Ada',
      firstTouchSource: 'ads',
      lastTouchSource: 'ads',
      consent: 'granted',
      addTags: ['member'],
    });

    expect(call(0)).toMatchObject({
      url: 'https://services.leadconnectorhq.com/contacts/upsert',
      method: 'POST',
    });
    expect(call(0).body).toEqual({
      locationId: 'loc_123',
      email: 'a@x.com',
      firstName: 'Ada',
      customFields: [{ id: 'cf_last', field_value: 'ads' }],
    });
    expect(call(1)).toMatchObject({
      url: 'https://services.leadconnectorhq.com/contacts/c1',
      method: 'PUT',
    });
    expect(call(1).body).toEqual({
      source: 'ads',
      customFields: [
        { id: 'cf_first', field_value: 'ads' },
        { id: 'cf_consent', field_value: 'granted' },
      ],
    });
    expect(call(2).body).toEqual({ tags: ['member'] });
  });

  it('updates with only the fields it was given, and adds tags without replacing them', async () => {
    const { client, call, fetch } = setup(
      json({ succeded: true, contact: ghlContact }),
      json({ tags: [] }),
    );

    const updated = await client.updateContact('c1', {
      email: 'a@x.com',
      lastTouchSource: 'webinar',
      addTags: ['member'],
    });

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(call(0)).toMatchObject({
      url: 'https://services.leadconnectorhq.com/contacts/c1',
      method: 'PUT',
    });
    // No email, first-touch source, consent, built-in source or tags on the PUT.
    expect(call(0).body).toEqual({
      customFields: [{ id: 'cf_last', field_value: 'webinar' }],
    });
    expect(call(1)).toMatchObject({
      url: 'https://services.leadconnectorhq.com/contacts/c1/tags',
      method: 'POST',
      body: { tags: ['member'] },
    });
    expect(updated.tags).toEqual(['newsletter', 'member']);
  });

  it('retries rate limits and server errors, honouring Retry-After', async () => {
    const { client, fetch, sleep } = setup(
      json({ message: 'slow down' }, 429, { 'retry-after': '2' }),
      json({ message: 'oops' }, 502),
      json({ contact: null }),
    );

    await expect(client.findContactByEmail('a@x.com')).resolves.toBeNull();

    expect(fetch).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([2000, 200]);
  });

  it('retries a network failure', async () => {
    const { client, fetch } = setup(new TypeError('fetch failed'), json({ contact: null }));

    await expect(client.findContactByEmail('a@x.com')).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('does not retry client errors, and never puts the token in the error', async () => {
    const { client, fetch } = setup(json({ message: 'Invalid JWT' }, 401));

    const error = await client.findContactByEmail('a@x.com').catch((e: unknown) => e);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(error).toBeInstanceOf(CrmUnavailableError);
    expect((error as CrmUnavailableError).upstreamStatus).toBe(401);
    expect(JSON.stringify(error)).not.toContain('pit-secret-token');
    expect(String(error)).not.toContain('pit-secret-token');
  });

  it('gives up after the configured number of retries', async () => {
    const { client, fetch } = setup(json({}, 503), json({}, 503), json({}, 503));

    await expect(client.findContactByEmail('a@x.com')).rejects.toBeInstanceOf(CrmUnavailableError);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});

describe('fromGhlContact', () => {
  it('reads Do Not Disturb as a withdrawal even if the consent field says granted', () => {
    expect(fromGhlContact({ ...ghlContact, dnd: true }, fields).consent).toBe('withdrawn');
  });

  it('ignores an email channel that is not blocked', () => {
    const raw = { ...ghlContact, dndSettings: { Email: { status: 'inactive' } } };
    expect(fromGhlContact(raw, fields).consent).toBe('granted');
  });

  it.each([
    ['withdrawn', 'withdrawn'],
    ['Withdrawn', 'withdrawn'],
    ['granted', 'granted'],
    ['', 'unknown'],
  ])('reads consent field %j as %j', (value, expected) => {
    const raw = { id: 'c1', email: 'a@x.com', customFields: [{ id: 'cf_consent', value }] };
    expect(fromGhlContact(raw, fields).consent).toBe(expected);
  });

  it('copes with missing optional fields', () => {
    expect(fromGhlContact({ id: 'c1' }, fields)).toEqual({
      id: 'c1',
      email: '',
      firstName: undefined,
      lastName: undefined,
      phone: undefined,
      firstTouchSource: undefined,
      lastTouchSource: undefined,
      consent: 'unknown',
      tags: [],
    });
  });
});
