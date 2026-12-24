/**
 * Behaviour around the acceptance criteria: failure paths, security headers and the details a
 * reviewer would ask about. Runs against the in-memory store; storage is covered by the
 * contract suite.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { createInMemoryStore } from '../../src/members/in-memory-store.js';
import { buildTestApp, GATED_URL, join, PASSWORD, type TestApp } from '../helpers/test-app.js';

describe('HTTP behaviour', () => {
  let t: TestApp;

  beforeEach(() => {
    t = buildTestApp(createInMemoryStore());
  });

  describe('capture endpoint', () => {
    it('gives the same answer for new and known emails, so it cannot be used to probe the CRM', async () => {
      t.crm.seed({ email: 'known@x.com' });

      const known = await t
        .browser()
        .post('/api/capture')
        .send({ email: 'known@x.com' })
        .expect(202);
      const fresh = await t.browser().post('/api/capture').send({ email: 'new@x.com' }).expect(202);

      expect(known.body).toEqual(fresh.body);
    });

    it('creates a contact with first-touch source and consent for a new email', async () => {
      await t
        .browser()
        .post('/api/capture')
        .send({ email: 'New@X.com', firstName: 'Ada', source: 'webinar', consent: true })
        .expect(202);

      expect(t.crm.all()).toEqual([
        expect.objectContaining({
          email: 'new@x.com',
          firstName: 'Ada',
          firstTouchSource: 'webinar',
          lastTouchSource: 'webinar',
          consent: 'granted',
        }),
      ]);
    });

    it('answers 502 with a retry message when the CRM is down, and creates no account', async () => {
      t.crm.failWith();

      const res = await t
        .browser()
        .post('/api/capture')
        .send({ email: 'a@x.com', password: PASSWORD })
        .expect(502);

      expect(res.body.error.code).toBe('CRM_UNAVAILABLE');
      await expect(t.store.members.findByEmail('a@x.com')).resolves.toBeNull();
    });

    it('refuses to create a second account for the same email, without touching the CRM', async () => {
      await join(t, { email: 'a@x.com' });
      const callsBefore = t.crm.calls.length;

      const res = await t
        .browser()
        .post('/api/capture')
        .send({ email: 'A@x.com', password: 'another long password' })
        .expect(409);

      expect(res.body.error.message).toMatch(/already exists/);
      expect(t.crm.calls).toHaveLength(callsBefore);
    });

    it('returns a validation message for a weak password', async () => {
      const res = await t
        .browser()
        .post('/api/capture')
        .send({ email: 'a@x.com', password: 'short' })
        .expect(422);

      expect(res.body.error.fields).toEqual({
        password: 'Password must be at least 10 characters.',
      });
      expect(t.crm.calls).toHaveLength(0);
    });

    it('rejects malformed JSON and oversized bodies cleanly', async () => {
      await t
        .browser()
        .post('/api/capture')
        .set('Content-Type', 'application/json')
        .send('{"email":')
        .expect(400);
      await t
        .browser()
        .post('/api/capture')
        .send({ email: 'a@x.com', firstName: 'x'.repeat(20_000) })
        .expect(413);
      expect(t.crm.calls).toHaveLength(0);
    });

    it('allows the marketing site origin and no other', async () => {
      const allowed = await t
        .browser()
        .options('/api/capture')
        .set('Origin', 'https://www.example.com')
        .set('Access-Control-Request-Method', 'POST');
      const other = await t
        .browser()
        .options('/api/capture')
        .set('Origin', 'https://evil.example')
        .set('Access-Control-Request-Method', 'POST');

      expect(allowed.headers['access-control-allow-origin']).toBe('https://www.example.com');
      expect(other.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('sign-in and session', () => {
    it('sets an HttpOnly, SameSite=Lax session cookie on join', async () => {
      const res = await t
        .browser()
        .post('/api/capture')
        .send({ email: 'a@x.com', password: PASSWORD })
        .expect(201);

      const cookie = String(res.headers['set-cookie']);
      expect(cookie).toMatch(/^session=[\w-]{43};/);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
    });

    it('signs in with any casing of the email, and reports who is signed in', async () => {
      await join(t, { email: 'a@x.com' });
      const browser = t.browser();

      await browser
        .post('/api/auth/sign-in')
        .send({ email: ' A@X.COM ', password: PASSWORD })
        .expect(200);

      const me = await browser.get('/api/auth/me').expect(200);
      expect(me.body.member).toEqual({ email: 'a@x.com', membershipStatus: 'ACTIVE' });
      expect(me.body.member).not.toHaveProperty('passwordHash');
    });

    it('gives the same error for a wrong password and an unknown email', async () => {
      await join(t, { email: 'a@x.com' });

      const wrong = await t
        .browser()
        .post('/api/auth/sign-in')
        .send({ email: 'a@x.com', password: 'wrong password!' })
        .expect(401);
      const unknown = await t
        .browser()
        .post('/api/auth/sign-in')
        .send({ email: 'nobody@x.com', password: 'wrong password!' })
        .expect(401);

      expect(wrong.body).toEqual(unknown.body);
      expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('clears the cookie on sign-out', async () => {
      const browser = await join(t, { email: 'a@x.com' });

      const res = await browser.post('/api/auth/sign-out').expect(204);

      expect(String(res.headers['set-cookie'])).toMatch(/session=;.*Expires=Thu, 01 Jan 1970/);
      await browser.get('/api/auth/me').expect(401);
    });

    it('rate limits repeated sign-in attempts', async () => {
      t = buildTestApp(createInMemoryStore(), {
        rateLimit: { enabled: true, rules: { signIn: { windowMs: 60_000, limit: 2 } } },
      });
      const attempt = () =>
        t
          .browser()
          .post('/api/auth/sign-in')
          .send({ email: 'a@x.com', password: 'wrong password!' });

      await attempt().expect(401);
      await attempt().expect(401);
      const limited = await attempt().expect(429);

      expect(limited.body.error.code).toBe('RATE_LIMITED');
    });
  });

  describe('password reset', () => {
    it('answers the same way for an unknown email and sends nothing', async () => {
      await join(t, { email: 'a@x.com' });

      const known = await t
        .browser()
        .post('/api/auth/password-reset')
        .send({ email: 'a@x.com' })
        .expect(202);
      const unknown = await t
        .browser()
        .post('/api/auth/password-reset')
        .send({ email: 'nobody@x.com' })
        .expect(202);

      expect(known.body).toEqual(unknown.body);
      expect(t.mailer.outbox.map((mail) => mail.to)).toEqual(['a@x.com']);
    });

    it('refuses an expired link', async () => {
      await join(t, { email: 'a@x.com' });
      await t.browser().post('/api/auth/password-reset').send({ email: 'a@x.com' });
      t.clock.advance(30 * 60 * 1000 + 1);

      await t
        .browser()
        .post('/api/auth/password-reset/confirm')
        .send({ token: t.mailer.lastTo('a@x.com')?.token, password: 'a brand new passphrase' })
        .expect(400);
    });

    it('voids older links once one has been used', async () => {
      await join(t, { email: 'a@x.com' });
      await t.browser().post('/api/auth/password-reset').send({ email: 'a@x.com' });
      const first = t.mailer.lastTo('a@x.com')?.token;
      await t.browser().post('/api/auth/password-reset').send({ email: 'a@x.com' });
      const second = t.mailer.lastTo('a@x.com')?.token;

      await t
        .browser()
        .post('/api/auth/password-reset/confirm')
        .send({ token: second, password: 'a brand new passphrase' })
        .expect(200);

      await t
        .browser()
        .post('/api/auth/password-reset/confirm')
        .send({ token: first, password: 'another new passphrase' })
        .expect(400);
    });

    it('never stores the reset token itself', async () => {
      await join(t, { email: 'a@x.com' });
      await t.browser().post('/api/auth/password-reset').send({ email: 'a@x.com' });
      const token = t.mailer.lastTo('a@x.com')!.token;

      // A raw token used as if it were the stored hash finds nothing.
      await expect(t.store.resetTokens.consume(token, new Date())).resolves.toBeNull();
    });
  });

  describe('content', () => {
    it('serves public content to anyone', async () => {
      const res = await t.browser().get('/api/content/welcome').expect(200);

      expect(res.body.item.title).toBe('Welcome');
    });

    it('does not serve gated content through the public route', async () => {
      await t.browser().get('/api/content/member-guide').expect(404);
    });

    it('lists gated content for members and marks it uncacheable', async () => {
      const browser = await join(t, { email: 'a@x.com' });

      const res = await browser.get('/api/members/content').expect(200);

      expect((res.body.items as { slug: string }[]).map((item) => item.slug)).toEqual([
        'member-guide',
        'pricing-playbook',
      ]);
      expect(res.headers['cache-control']).toBe('private, no-store');
      await browser.get(GATED_URL).expect(200);
    });
  });

  it('sets security headers and hides the framework', async () => {
    const res = await t.browser().get('/health').expect(200);

    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('answers unknown routes with a JSON 404', async () => {
    const res = await t.browser().get('/nope').expect(404);

    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
