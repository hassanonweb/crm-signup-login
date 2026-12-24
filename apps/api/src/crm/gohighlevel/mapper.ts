import type { ConsentStatus, ContactWrite, CrmContact } from '../types.js';

/** Ids of the custom fields created in the GoHighLevel location (Settings > Custom Fields). */
export interface GhlFieldIds {
  firstTouchSource: string;
  lastTouchSource: string;
  consentStatus: string;
}

/** The subset of a GoHighLevel v2 contact this app reads. */
export interface GhlContact {
  id: string;
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  phone?: string | null;
  dnd?: boolean | null;
  /** Per channel, and separate from `dnd`. Unsubscribing from email is recorded here. */
  dndSettings?: { Email?: { status?: string } | null } | null;
  tags?: string[] | null;
  customFields?: { id: string; value?: unknown }[] | null;
}

export interface GhlContactBody {
  email?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  source?: string;
  tags?: string[];
  customFields?: { id: string; field_value: string }[];
}

const CONSENT_GRANTED = 'granted';
const CONSENT_WITHDRAWN = 'withdrawn';

function text(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim() !== '') return value;
  return undefined;
}

export function fromGhlContact(raw: GhlContact, fields: GhlFieldIds): CrmContact {
  const custom = new Map((raw.customFields ?? []).map((field) => [field.id, field.value]));
  const consentValue = text(custom.get(fields.consentStatus))?.toLowerCase();

  // Someone who unsubscribed from email or is on Do Not Disturb has withdrawn, whatever the custom
  // field says. A channel is blocked when its status is "active" or "permanent".
  const emailDnd = raw.dndSettings?.Email?.status;
  const blocked = raw.dnd === true || emailDnd === 'active' || emailDnd === 'permanent';
  let consent: ConsentStatus = 'unknown';
  if (blocked || consentValue === CONSENT_WITHDRAWN) consent = 'withdrawn';
  else if (consentValue === CONSENT_GRANTED) consent = 'granted';

  return {
    id: raw.id,
    email: raw.email ?? '',
    firstName: text(raw.firstName),
    lastName: text(raw.lastName),
    phone: text(raw.phone),
    firstTouchSource: text(custom.get(fields.firstTouchSource)),
    lastTouchSource: text(custom.get(fields.lastTouchSource)),
    consent,
    tags: raw.tags ?? [],
  };
}

/**
 * Builds the request body. Only fields present in the write are sent, because GoHighLevel
 * overwrites every field it receives. Tags are left out: they are added through the tags
 * endpoint so existing tags are never replaced.
 */
export function toGhlBody(
  write: Partial<ContactWrite>,
  fields: GhlFieldIds,
  options: { includeSource: boolean },
): GhlContactBody {
  const body: GhlContactBody = {};
  if (write.email !== undefined) body.email = write.email;
  if (write.firstName !== undefined) body.firstName = write.firstName;
  if (write.lastName !== undefined) body.lastName = write.lastName;
  if (write.phone !== undefined) body.phone = write.phone;

  const customFields: { id: string; field_value: string }[] = [];
  if (write.firstTouchSource !== undefined) {
    customFields.push({ id: fields.firstTouchSource, field_value: write.firstTouchSource });
    // GoHighLevel's built-in "source" is also first-touch by nature, so it is set on new contacts only.
    if (options.includeSource) body.source = write.firstTouchSource;
  }
  if (write.lastTouchSource !== undefined) {
    customFields.push({ id: fields.lastTouchSource, field_value: write.lastTouchSource });
  }
  if (write.consent !== undefined) {
    customFields.push({ id: fields.consentStatus, field_value: CONSENT_GRANTED });
  }
  if (customFields.length > 0) body.customFields = customFields;

  return body;
}
