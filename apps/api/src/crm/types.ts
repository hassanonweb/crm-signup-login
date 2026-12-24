/**
 * The CRM as this app sees it. Nothing outside src/crm knows it is GoHighLevel.
 */

export type ConsentStatus = 'granted' | 'withdrawn' | 'unknown';

export interface CrmContact {
  id: string;
  email: string;
  firstName?: string | undefined;
  lastName?: string | undefined;
  phone?: string | undefined;
  /** Protected: set once, on the first submission we ever see for this email. */
  firstTouchSource?: string | undefined;
  lastTouchSource?: string | undefined;
  /** Protected: once "withdrawn", no submission can move it back. */
  consent: ConsentStatus;
  tags: string[];
}

/**
 * What we send to the CRM. A field that is absent is left untouched by the CRM, which is how
 * protected fields are kept safe on updates: we simply never send them.
 */
export interface ContactWrite {
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  firstTouchSource?: string;
  lastTouchSource?: string;
  /** Only "granted" is ever written by a submission. Withdrawals come from the CRM side. */
  consent?: 'granted';
  /** Added to the contact's existing tags, never replacing them. */
  addTags?: string[];
}

export interface CrmClient {
  findContactByEmail(email: string): Promise<CrmContact | null>;
  createContact(write: ContactWrite): Promise<CrmContact>;
  updateContact(id: string, write: ContactWrite): Promise<CrmContact>;
}
