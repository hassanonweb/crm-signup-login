import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getCurrentMember, getGated } from '@/lib/api-server';
import { safeNextPath } from '@/lib/next-path';
import { proxy } from '@/proxy';

import { apiError, mockApi } from './mock-api';

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers({ cookie: 'session=abc' })),
}));
// Like the real ones, these stop rendering by throwing.
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
  notFound: () => {
    throw new Error('not found');
  },
}));

beforeEach(() => {
  vi.stubEnv('API_URL', 'http://api.internal:4000');
});

const load = () => getGated('/api/members/content/member-guide', '/members/member-guide');

describe('getGated', () => {
  it('AC5: sends a signed-out visitor to sign in, and back to the page afterwards', async () => {
    mockApi(401, apiError('AUTHENTICATION_REQUIRED', 'Please sign in.'));

    await expect(load()).rejects.toThrow('redirect /sign-in?next=%2Fmembers%2Fmember-guide');
  });

  it('AC5: refuses a member without an active membership', async () => {
    mockApi(403, apiError('MEMBERSHIP_REQUIRED', 'An active membership is required.'));

    await expect(load()).resolves.toEqual({ access: 'refused' });
  });

  it("asks the API as the visitor, with their cookie and without Next's cache", async () => {
    const { fetchMock } = mockApi(200, { item: { title: 'Member guide' } });

    await expect(load()).resolves.toEqual({
      access: 'granted',
      data: { item: { title: 'Member guide' } },
    });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      new URL('http://api.internal:4000/api/members/content/member-guide'),
      { cache: 'no-store', headers: { cookie: 'session=abc' } },
    );
  });

  it('shows not found for unknown content, and fails on anything unexpected', async () => {
    mockApi(404);
    await expect(load()).rejects.toThrow('not found');

    mockApi(500);
    await expect(load()).rejects.toThrow('API answered 500');
  });
});

describe('getCurrentMember', () => {
  it('treats the visitor as signed out when the API is down', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));

    await expect(getCurrentMember()).resolves.toBeNull();
  });
});

describe('safeNextPath', () => {
  it.each(['/members', '/members/member-guide', '/members/member-guide?page=2'])(
    'allows %s',
    (path) => {
      expect(safeNextPath(path)).toBe(path);
    },
  );

  it.each([
    'https://evil.example/members',
    '//evil.example/members',
    '/\\evil.example/members',
    '/.//evil.example/members',
    '/members/..//evil.example',
    'javascript:alert(1)',
    'http://[',
    '/members-only',
    '/',
    ['/members', '/members/x'],
    undefined,
  ])('replaces %s with the members area', (path) => {
    expect(safeNextPath(path)).toBe('/members');
  });
});

describe('proxy', () => {
  it('passes API requests through to API_URL', () => {
    const response = proxy(new NextRequest('https://www.example.com/api/auth/me?x=1'));

    expect(response.headers.get('x-middleware-rewrite')).toBe(
      'http://api.internal:4000/api/auth/me?x=1',
    );
  });

  it('cannot be pointed at another host by the request path', () => {
    const response = proxy(new NextRequest('https://www.example.com//evil.example/api/x'));

    expect(new URL(response.headers.get('x-middleware-rewrite') ?? '').host).toBe(
      'api.internal:4000',
    );
  });
});
