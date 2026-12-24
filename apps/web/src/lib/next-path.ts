export const MEMBERS_PATH = '/members';

export function signInPath(returnTo: string): string {
  return `/sign-in?${new URLSearchParams({ next: returnTo }).toString()}`;
}

/**
 * Where to go after signing in. `next` comes from the URL, so anyone can craft it: only pages in
 * the members area are allowed, which rules out redirects to other sites.
 */
export function safeNextPath(next: unknown): string {
  if (typeof next !== 'string') return MEMBERS_PATH;
  let url: URL;
  try {
    url = new URL(next, 'http://this-site.invalid');
  } catch {
    return MEMBERS_PATH;
  }
  const { origin, pathname, search } = url;
  const inMembersArea = pathname === MEMBERS_PATH || pathname.startsWith(`${MEMBERS_PATH}/`);
  return origin === 'http://this-site.invalid' && inMembersArea ? pathname + search : MEMBERS_PATH;
}
