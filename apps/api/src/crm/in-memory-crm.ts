import { randomUUID } from 'node:crypto';

import { CrmUnavailableError } from '../domain/errors.js';

import type { ContactWrite, CrmClient, CrmContact } from './types.js';

export type CrmCall =
  | { method: 'findContactByEmail'; email: string }
  | { method: 'createContact'; write: ContactWrite }
  | { method: 'updateContact'; id: string; write: ContactWrite };

/**
 * A stand-in for GoHighLevel, used by tests and by local runs without CRM credentials.
 *
 * It behaves like the real API in the ways that matter for this app, and on purpose it is
 * not clever on our behalf:
 * - Email lookup is an exact match on what is stored, so tests prove that normalisation
 *   happens in our code, not in the CRM.
 * - Updates overwrite whatever fields are sent, exactly like GoHighLevel's PUT. If our code
 *   ever sent a protected field, the fake would happily overwrite it and the tests would fail.
 */
export class InMemoryCrm implements CrmClient {
  readonly calls: CrmCall[] = [];
  private readonly contacts = new Map<string, CrmContact>();
  private failure: Error | null = null;

  /** Put a contact in place as if it already existed in the CRM. */
  seed(contact: Partial<CrmContact> & { email: string }): CrmContact {
    const stored: CrmContact = { id: randomUUID(), consent: 'unknown', tags: [], ...contact };
    this.contacts.set(stored.id, stored);
    return { ...stored, tags: [...stored.tags] };
  }

  /** Make every following call fail, as if the CRM were down. */
  failWith(error: Error = new CrmUnavailableError(503)): void {
    this.failure = error;
  }

  recover(): void {
    this.failure = null;
  }

  count(): number {
    return this.contacts.size;
  }

  all(): CrmContact[] {
    return [...this.contacts.values()].map((contact) => ({ ...contact, tags: [...contact.tags] }));
  }

  get(id: string): CrmContact | undefined {
    const contact = this.contacts.get(id);
    return contact && { ...contact, tags: [...contact.tags] };
  }

  findContactByEmail(email: string): Promise<CrmContact | null> {
    this.calls.push({ method: 'findContactByEmail', email });
    return this.run(() => {
      const found = [...this.contacts.values()].find((contact) => contact.email === email);
      return found ? { ...found, tags: [...found.tags] } : null;
    });
  }

  createContact(write: ContactWrite): Promise<CrmContact> {
    this.calls.push({ method: 'createContact', write });
    return this.run(() => {
      const contact = this.apply(
        { id: randomUUID(), email: write.email, consent: 'unknown', tags: [] },
        write,
      );
      this.contacts.set(contact.id, contact);
      return { ...contact, tags: [...contact.tags] };
    });
  }

  updateContact(id: string, write: ContactWrite): Promise<CrmContact> {
    this.calls.push({ method: 'updateContact', id, write });
    return this.run(() => {
      const current = this.contacts.get(id);
      if (!current) throw new CrmUnavailableError(404);
      const contact = this.apply(current, write);
      this.contacts.set(id, contact);
      return { ...contact, tags: [...contact.tags] };
    });
  }

  private apply(contact: CrmContact, write: ContactWrite): CrmContact {
    const { addTags, ...fields } = write;
    const next: CrmContact = { ...contact, ...fields, tags: [...contact.tags] };
    for (const tag of addTags ?? []) {
      if (!next.tags.includes(tag)) next.tags.push(tag);
    }
    return next;
  }

  private async run<T>(operation: () => T): Promise<T> {
    await Promise.resolve();
    if (this.failure) throw this.failure;
    return operation();
  }
}
