import { Inject, Injectable } from '@nestjs/common';

import { AuthService, type IssuedSession } from '../auth/auth.service.js';
import { PasswordHasher } from '../auth/password-hasher.js';
import { CRM_CLIENT, STORE } from '../common/tokens.js';
import type { CrmClient } from '../crm/types.js';
import { planContactWrite } from '../domain/contact-policy.js';
import { ConflictError } from '../domain/errors.js';
import { parseSubmission } from '../domain/submission.js';
import { KeyedLock } from '../lib/keyed-lock.js';
import { DuplicateMemberError, type Store } from '../members/store.js';

export type CaptureResult =
  | { kind: 'lead'; contactId: string; created: boolean }
  | { kind: 'member'; contactId: string; created: boolean; session: IssuedSession };

const ACCOUNT_EXISTS =
  'An account already exists for this email. Sign in, or reset your password if you have forgotten it.';

/**
 * The single entry point for every website form.
 *
 * Order matters:
 * 1. Validate first. Nothing invalid ever reaches the CRM.
 * 2. Find the contact by normalised email, then create or update it. The CRM stays the
 *    system of record and a known email never produces a second contact.
 * 3. Only after the CRM has the contact, create the member account (for the join form).
 */
@Injectable()
export class CaptureService {
  private readonly lock = new KeyedLock();

  constructor(
    @Inject(CRM_CLIENT) private readonly crm: CrmClient,
    @Inject(STORE) private readonly store: Store,
    @Inject(PasswordHasher) private readonly hasher: PasswordHasher,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  async capture(input: unknown): Promise<CaptureResult> {
    const submission = parseSubmission(input);
    const joining = submission.password !== undefined;

    if (joining && (await this.store.members.findByEmail(submission.email))) {
      throw new ConflictError(ACCOUNT_EXISTS);
    }

    const { contact, created } = await this.lock.run(submission.email, async () => {
      const existing = await this.crm.findContactByEmail(submission.email);
      const write = planContactWrite(existing, submission, { joining });
      return existing
        ? { contact: await this.crm.updateContact(existing.id, write), created: false }
        : { contact: await this.crm.createContact(write), created: true };
    });

    if (submission.password === undefined) {
      return { kind: 'lead', contactId: contact.id, created };
    }

    try {
      const member = await this.store.members.create({
        email: submission.email,
        passwordHash: await this.hasher.hash(submission.password),
        crmContactId: contact.id,
      });
      const session = await this.auth.startSession(member.id);
      return { kind: 'member', contactId: contact.id, created, session };
    } catch (error) {
      // Two join submissions for the same email at once: the second one loses here.
      if (error instanceof DuplicateMemberError) throw new ConflictError(ACCOUNT_EXISTS);
      throw error;
    }
  }
}
