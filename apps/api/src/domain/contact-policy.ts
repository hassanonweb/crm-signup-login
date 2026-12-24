import type { ContactWrite, CrmContact } from '../crm/types.js';

import type { Submission } from './submission.js';

export const MEMBER_TAG = 'member';

/**
 * Decides exactly what a submission is allowed to write to the CRM.
 *
 * This is a pure function so the rules can be tested without any I/O, and it is the only
 * place that knows which fields are protected:
 *
 * - First-touch source is written only when the contact has none yet.
 * - Consent can be granted by a ticked box, but a withdrawal is never undone by a submission,
 *   and an unticked box is not treated as a withdrawal (forms often omit the box entirely).
 * - Profile fields are updated only when the submission actually carries a value, so a short
 *   form never blanks out data a longer form collected earlier.
 */
export function planContactWrite(
  existing: CrmContact | null,
  submission: Submission,
  options: { joining: boolean },
): ContactWrite {
  const write: ContactWrite = {
    email: submission.email,
    lastTouchSource: submission.source,
    firstTouchSource: submission.source,
  };

  if (submission.firstName !== undefined) write.firstName = submission.firstName;
  if (submission.lastName !== undefined) write.lastName = submission.lastName;
  if (submission.phone !== undefined) write.phone = submission.phone;

  if (submission.consent) write.consent = 'granted';

  if (options.joining && !existing?.tags.includes(MEMBER_TAG)) {
    write.addTags = [MEMBER_TAG];
  }

  return existing ? withoutProtectedFields(write, existing) : write;
}

/** Drops every field that this contact's current state protects from being written. */
export function withoutProtectedFields(write: ContactWrite, existing: CrmContact): ContactWrite {
  const allowed = { ...write };
  if (existing.firstTouchSource) delete allowed.firstTouchSource;
  if (existing.consent === 'withdrawn') delete allowed.consent;
  return allowed;
}
