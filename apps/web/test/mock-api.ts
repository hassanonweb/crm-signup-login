import { vi } from 'vitest';

/** Answers the next request with this status and JSON body, and records what was sent. */
export function mockApi(status: number, body?: object) {
  const fetchMock = vi.fn<typeof fetch>(() =>
    Promise.resolve(new Response(body ? JSON.stringify(body) : null, { status })),
  );
  vi.stubGlobal('fetch', fetchMock);
  return {
    fetchMock,
    /** Path and parsed body of the only request made. */
    sent(): { path: unknown; body: unknown } {
      const [call] = fetchMock.mock.calls;
      if (!call || fetchMock.mock.calls.length > 1) throw new Error('Expected one request.');
      const [path, init] = call;
      return { path, body: JSON.parse(init?.body as string) };
    },
  };
}

export function apiError(code: string, message: string, fields?: Record<string, string>) {
  return { error: { code, message, ...(fields ? { fields } : {}) } };
}
