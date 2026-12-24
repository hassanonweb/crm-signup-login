/**
 * A small HTTP server that follows GoHighLevel's published rules for the contact endpoints
 * this app and its live check use, including the awkward ones:
 * https://github.com/GoHighLevel/highlevel-api-docs/blob/main/apps/contacts.json
 *
 * - Duplicate search also matches additional emails.
 * - Upsert matches by email, then by phone, and updates whatever it finds.
 * - Updates are partial, but "tags" replaces every tag.
 * - Unsubscribes are stored per channel in dndSettings, separately from the global dnd switch.
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

export const GHL_TOKEN = 'pit-test-token';
export const GHL_LOCATION = 'loc_123';

export interface StoredContact {
  id: string;
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  source?: string;
  dnd?: boolean;
  dndSettings?: Record<string, { status: 'active' | 'inactive' | 'permanent' }>;
  additionalEmails?: { email: string }[];
  tags: string[];
  customFields: { id: string; value: unknown }[];
}

interface Body extends Partial<Omit<StoredContact, 'customFields'>> {
  locationId?: string;
  customFields?: { id: string; field_value: unknown }[];
}

const WRITABLE = [
  'email',
  'phone',
  'firstName',
  'lastName',
  'source',
  'tags',
  'customFields',
  'dndSettings',
];

export async function startGhlServer() {
  const contacts: StoredContact[] = [];
  const requests: string[] = [];

  function apply(contact: StoredContact, { customFields = [], ...fields }: Body): void {
    delete fields.locationId;
    Object.assign(contact, fields);
    for (const { id, field_value: value } of customFields) {
      const current = contact.customFields.find((field) => field.id === id);
      if (current) current.value = value;
      else contact.customFields.push({ id, value });
    }
  }

  function seed(contact: Partial<StoredContact>): StoredContact {
    const stored = { id: `c${contacts.length + 1}`, tags: [], customFields: [], ...contact };
    contacts.push(stored);
    return stored;
  }

  function handle(method: string, url: URL, body: Body): [status: number, body: unknown] {
    const allowed = url.pathname === '/contacts/upsert' ? [...WRITABLE, 'locationId'] : WRITABLE;
    const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
    if (unknown.length > 0) return [422, { message: `${unknown.join()} should not exist` }];

    if (method === 'GET' && url.pathname === '/contacts/search/duplicate') {
      if (url.searchParams.get('locationId') !== GHL_LOCATION) return [403, {}];
      const email = url.searchParams.get('email');
      const contact = contacts.find(
        (c) => c.email === email || c.additionalEmails?.some((extra) => extra.email === email),
      );
      return [200, { contact: contact ?? null }];
    }
    if (method === 'POST' && url.pathname === '/contacts/upsert') {
      if (body.locationId !== GHL_LOCATION) return [403, {}];
      const existing =
        contacts.find((c) => body.email && c.email === body.email) ??
        contacts.find((c) => body.phone && c.phone === body.phone);
      const contact = existing ?? seed({});
      apply(contact, body);
      return [201, { new: !existing, contact }];
    }
    const [, id, tags] = /^\/contacts\/([^/]+)(\/tags)?$/.exec(url.pathname) ?? [];
    const contact = contacts.find((c) => c.id === id);
    if (!contact) return [400, { message: 'Contact not found' }];
    if (method === 'GET' && !tags) return [200, { contact }];
    if (method === 'DELETE' && !tags) {
      contacts.splice(contacts.indexOf(contact), 1);
      return [200, { succeded: true }];
    }
    if (method === 'PUT' && !tags) {
      apply(contact, body);
      return [200, { succeeded: true, succeded: true, contact }];
    }
    if (method === 'POST' && tags) {
      contact.tags = [...new Set([...contact.tags, ...(body.tags ?? [])])];
      return [201, { tags: contact.tags }];
    }
    return [404, {}];
  }

  const server = createServer((req, res) => {
    let text = '';
    req.on('data', (chunk: Buffer) => (text += chunk.toString()));
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://localhost');
      requests.push(`${req.method} ${url.pathname}`);
      const authorised =
        req.headers.authorization === `Bearer ${GHL_TOKEN}` && req.headers.version === '2021-07-28';
      const [status, body] = authorised
        ? handle(req.method ?? '', url, JSON.parse(text || '{}') as Body)
        : [401, { message: 'Invalid Private Integration token' }];
      res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    contacts,
    requests,
    seed,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}
