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
 * https://highlevel.stoplight.io/docs/integrations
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
   */
  async createContact(write: ContactWrite): Promise<CrmContact> {
    const payload = {
      locationId: this.config.locationId,
      ...toGhlBody(write, this.config.fields, { includeSource: true }),
      ...(write.addTags?.length ? { tags: write.addTags } : {}),
    };
    const body = await this.request<{ contact: GhlContact }>('POST', '/contacts/upsert', payload);
    return fromGhlContact(body.contact, this.config.fields);
  }

  async updateContact(id: string, write: ContactWrite): Promise<CrmContact> {
    const contactPath = `/contacts/${encodeURIComponent(id)}`;
    const body = await this.request<{ contact: GhlContact }>(
      'PUT',
      contactPath,
      toGhlBody(write, this.config.fields, { includeSource: false }),
    );
    let contact = body.contact;

    if (write.addTags?.length) {
      await this.request('POST', `${contactPath}/tags`, { tags: write.addTags });
      contact = { ...contact, tags: [...new Set([...(contact.tags ?? []), ...write.addTags])] };
    }
    return fromGhlContact(contact, this.config.fields);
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
