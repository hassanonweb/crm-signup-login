export interface ApiError {
  code: string;
  message: string;
  /** Field name -> message, for showing next to the input. */
  fields: Partial<Record<string, string>>;
}

export type ApiResult = { ok: true; message?: string } | { ok: false; error: ApiError };

const UNREACHABLE: ApiError = {
  code: 'UNREACHABLE',
  message: "We couldn't reach the server. Please check your connection and try again.",
  fields: {},
};

const UNEXPECTED: ApiError = {
  code: 'UNEXPECTED',
  message: 'Something went wrong. Please try again.',
  fields: {},
};

/** Posts JSON to the API from the browser. Never throws: every failure has a message to show. */
export async function postJson(path: string, body: object = {}): Promise<ApiResult> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, error: UNREACHABLE };
  }

  // Not every response is JSON: sign-out has no body, and a dead API gives a plain-text 500.
  const payload = (await response.json().catch(() => null)) as {
    message?: string;
    error?: Partial<ApiError>;
  } | null;

  if (response.ok) return { ok: true, message: payload?.message };
  return { ok: false, error: { ...UNEXPECTED, ...payload?.error } };
}
