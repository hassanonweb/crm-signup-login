/**
 * The one place emails are normalised. Every lookup and every write (CRM contact, member
 * account, password reset) goes through this, so "A@X.com " and "a@x.com" are the same person.
 *
 * Deliberately conservative: we trim and lowercase, nothing more. Provider-specific rules
 * (Gmail dots, "+tags") would merge addresses that really are different mailboxes elsewhere.
 */
export function normaliseEmail(raw: string): string {
  return raw.trim().toLowerCase();
}
