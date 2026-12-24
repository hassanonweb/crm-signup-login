/**
 * Address of the NestJS API, for server-side code. The browser uses /api on this origin.
 * The path is appended, not resolved, so one like "//other.example" cannot change the host.
 */
export function apiUrl(path: `/${string}`): URL {
  const { origin } = new URL(process.env.API_URL ?? 'http://localhost:4000');
  return new URL(origin + path);
}
