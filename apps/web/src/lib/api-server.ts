import 'server-only';

import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';

import { apiUrl } from './api-url';
import { signInPath } from './next-path';

export interface Member {
  email: string;
  membershipStatus: 'ACTIVE' | 'CANCELLED';
}

export interface ContentSummary {
  slug: string;
  title: string;
}

export interface ContentItem extends ContentSummary {
  body: string;
}

/** Calls the API as the visitor, by passing on their cookies. Never cached. */
async function apiGet(path: `/${string}`): Promise<Response> {
  const cookie = (await headers()).get('cookie');
  return fetch(apiUrl(path), { cache: 'no-store', headers: cookie ? { cookie } : {} });
}

/**
 * Who is signed in, for the header and for skipping the sign-in page. Not a security check, so
 * if the API is down the public pages still render. Cached for one render only.
 */
export const getCurrentMember = cache(async (): Promise<Member | null> => {
  try {
    const response = await apiGet('/api/auth/me');
    if (!response.ok) return null;
    return ((await response.json()) as { member: Member }).member;
  } catch {
    return null;
  }
});

export type Gated<T> = { access: 'granted'; data: T } | { access: 'refused' };

/**
 * Loads members' content. The API makes the access decision on every request; this only turns
 * its answer into a page. When it refuses, there is no content here to leak.
 *
 * - 401, signed out: go to sign-in, and come back to `returnTo` afterwards.
 * - 403, no active membership: "refused", for the page to explain.
 */
export async function getGated<T>(path: `/${string}`, returnTo: string): Promise<Gated<T>> {
  const response = await apiGet(path);
  if (response.status === 401) redirect(signInPath(returnTo));
  if (response.status === 403) return { access: 'refused' };
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error(`API answered ${response.status} for ${path}`);
  return { access: 'granted', data: (await response.json()) as T };
}
