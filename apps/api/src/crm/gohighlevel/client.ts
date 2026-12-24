import { withoutProtectedFields } from '../../domain/contact-policy.js';
import { CrmUnavailableError } from '../../domain/errors.js';
import type { ContactWrite, CrmClient, CrmContact } from '../types.js';

import { fromGhlContact, toGhlBody, type GhlContact, type GhlFieldIds } from './mapper.js';

export interface GoHighLevelConfig {
  baseUrl: string;
  /** A Private Integration token for the location, with contacts read/write scopes. */
  token: string;
  locationId: string;
  apiVersion: string;
  fields: GhlFieldIds;
  timeoutMs: number;
  maxRetries: number;
  retryBaseDelayMs: number;
}

interface Dependencies {
  fetch?: typeof globalThis.fetch;
  sleep?: (ms: number) => Promise<void>;
}

type HttpMethod = 'GET' | 'POST' | 'PUT';

const MAX_RETRY_AFTER_MS = 10_000;

/**
 * GoHighLevel API v2 (LeadConnector) contacts client.
 * https://github.com/GoHighLevel/highlevel-api-docs/blob/main/apps/contacts.json
 *
 * Credentials stay here, on the server. Errors carry the upstream status but never the token,
 * the request body or the response body, so nothing sensitive reaches logs or clients.
 */
export class GoHighLevelClient implements CrmClient {
  private readonly fetch: typeof globalThis.fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(
    private readonly config: GoHighLevelConfig,
    deps: Dependencies = {},
  ) {
    this.fetch = deps.fetch ?? globalThis.fetch.bind(globalThis);
    this.sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async findContactByEmail(email: string): Promise<CrmContact | null> {
    const query = new URLSearchParams({ locationId: this.config.locationId, email });
    const body = await this.request<{ contact?: GhlContact | null }>(
      'GET',
      `/contacts/search/duplicate?${query.toString()}`,
    );
    return body.contact ? fromGhlContact(body.contact, this.config.fields) : null;
  }

  /**
   * Uses the upsert endpoint rather than plain create, so that if another server created the
   * same email a moment ago, GoHighLevel merges into that contact instead of duplicating it.
   *
   * Upsert can also match an existing contact by phone, so protected fields and tags are held
   * back until the answer says whose contact it is.
   */
  async createContact(write: ContactWrite): Promise<CrmContact> {
    const { firstTouchSource, consent, addTags, ...unprotected } = write;
    const { new: isNew, contact } = await this.request<{ new: boolean; contact: GhlContact }>(
      'POST',
      '/contacts/upsert',
      {
        locationId: this.config.locationId,
        ...toGhlBody(unprotected, this.config.fields, { includeSource: false }),
      },
    );

    const heldBack: ContactWrite = { email: write.email, firstTouchSource, consent, addTags };
    const existing = fromGhlContact(contact, this.config.fields);
    return this.update(contact.id, isNew ? heldBack : withoutProtectedFields(heldBack, existing), {
      includeSource: isNew,
      current: contact,
    });
  }

  async updateContact(id: string, write: ContactWrite): Promise<CrmContact> {
    return this.update(id, write, { includeSource: false });
  }

  private async update(
    id: string,
    write: ContactWrite,
    options: { includeSource: boolean; current?: GhlContact },
  ): Promise<CrmContact> {
    const contactPath = `/contacts/${encodeURIComponent(id)}`;
    // The email is how the contact was found, so it is not sent back. It may be one of the
    // contact's additional emails, and sending it would replace their primary one.
    const body = toGhlBody({ ...write, email: undefined }, this.config.fields, options);
    const { contact } =
      options.current && Object.keys(body).length === 0
        ? { contact: options.current }
        : await this.request<{ contact: GhlContact }>('PUT', contactPath, body);
    if (!write.addTags?.length) return fromGhlContact(contact, this.config.fields);

    // "tags" on the contact itself would replace the ones already there.
    await this.request('POST', `${contactPath}/tags`, { tags: write.addTags });
    const tags = [...new Set([...(contact.tags ?? []), ...write.addTags])];
    return fromGhlContact({ ...contact, tags }, this.config.fields);
  }

  private async request<T>(method: HttpMethod, path: string, payload?: unknown): Promise<T> {
    const url = new URL(path.replace(/^\//, ''), this.config.baseUrl.replace(/\/?$/, '/'));
    let lastStatus: number | undefined;
    let lastError: unknown;

    for (let attempt = 0; attempt <= this.config.maxRetries; attempt++) {
      if (attempt > 0) await this.sleep(this.backoff(attempt, lastError));

      let response: Response;
      try {
        response = await this.fetch(url, {
          method,
          headers: {
            Authorization: `Bearer ${this.config.token}`,
            Version: this.config.apiVersion,
            Accept: 'application/json',
            ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }),
          },
          body: payload === undefined ? null : JSON.stringify(payload),
          signal: AbortSignal.timeout(this.config.timeoutMs),
        });
      } catch (error) {
        // Network failure or timeout: worth another try.
        lastStatus = undefined;
        lastError = error;
        continue;
      }

      if (response.ok) {
        const text = await response.text();
        return (text ? JSON.parse(text) : {}) as T;
      }

      lastStatus = response.status;
      lastError = new RetryAfter(response.headers.get('retry-after'));
      // Drain the body so the connection can be reused.
      await response.text().catch(() => undefined);
      if (!isRetryable(response.status)) break;
    }

    throw new CrmUnavailableError(lastStatus, {
      cause: lastError instanceof RetryAfter ? undefined : lastError,
    });
  }

  private backoff(attempt: number, lastError: unknown): number {
    const exponential = this.config.retryBaseDelayMs * 2 ** (attempt - 1);
    if (lastError instanceof RetryAfter && lastError.ms !== undefined) {
      return Math.min(Math.max(lastError.ms, exponential), MAX_RETRY_AFTER_MS);
    }
    return exponential;
  }
}

class RetryAfter {
  readonly ms: number | undefined;

  constructor(header: string | null) {
    const seconds = header === null ? Number.NaN : Number(header);
    this.ms = Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : undefined;
  }
}

function isRetryable(status: number): boolean {
  return status === 429 || status >= 500;
}
