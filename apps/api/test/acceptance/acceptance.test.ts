/**
 * The five acceptance criteria from the brief, one describe block each, run end to end over
 * HTTP against the real app with an in-memory CRM. When DATABASE_URL is set (always in CI)
 * the whole file runs a second time against Postgres.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { buildTestApp, GATED_URL, join, PASSWORD, type TestApp } from '../helpers/test-app.js';
import { disconnectStores, freshStore, STORE_KINDS } from '../helpers/stores.js';

afterAll(disconnectStores);

describe.each(STORE_KINDS)('acceptance criteria (%s store)', (storeKind) => {
  let t: TestApp;

  beforeEach(async () => {
    t = await buildTestApp(await freshStore(storeKind));
  });

  describe('AC1: a submission missing its email', () => {
    it('is rejected with a message, and the CRM is not called', async () => {
      const res = await t
        .browser()
        .post('/api/capture')
        .send({ firstName: 'Ada', source: 'footer', consent: true })
        .expect(422);

      expect(res.body.error).toMatchObject({
        code: 'VALIDATION_FAILED',
        message: 'Email is required.',
        fields: { email: 'Email is required.' },
      });
      expect(t.crm.calls).toHaveLength(0);
      expect(t.crm.count()).toBe(0);
    });

    it.each([
      ['an empty email', { email: '' }],
      ['a whitespace-only email', { email: '   ' }],
      ['an email of the wrong type', { email: 42 }],
    ])('treats %s the same way', async (_label, body) => {
      const res = await t.browser().post('/api/capture').send(body).expect(422);

      expect(res.body.error.message).toBe('Email is required.');
      expect(t.crm.calls).toHaveLength(0);
    });

    it('also stops a join submission before it reaches the CRM or creates an account', async () => {
      await t.browser().post('/api/capture').send({ password: PASSWORD }).expect(422);

      expect(t.crm.calls).toHaveLength(0);
      await t
        .browser()
        .post('/api/auth/sign-in')
        .send({ email: '', password: PASSWORD })
        .expect(422);
    });
  });

  describe('AC2: A@X.com is submitted for an existing a@x.com', () => {
    it('updates the existing contact and leaves the count unchanged', async () => {
      const existing = t.crm.seed({ email: 'a@x.com', firstName: 'Old', firstTouchSource: 'ads' });

      await t
        .browser()
        .post('/api/capture')
        .send({ email: '  A@X.com ', firstName: 'Ada', source: 'newsletter' })
        .expect(202);

      expect(t.crm.count()).toBe(1);
      expect(t.crm.calls.some((call) => call.method === 'createContact')).toBe(false);
      expect(t.crm.get(existing.id)).toMatchObject({
        email: 'a@x.com',
        firstName: 'Ada',
        lastTouchSource: 'newsletter',
      });
    });

    it('looks the contact up by the normalised email', async () => {
      t.crm.seed({ email: 'a@x.com' });

      await t.browser().post('/api/capture').send({ email: 'A@X.com' }).expect(202);

      expect(t.crm.calls[0]).toEqual({ method: 'findContactByEmail', email: 'a@x.com' });
    });

    it('creates exactly one contact when the same new email arrives twice at once', async () => {
      const client = t.browser();
      await Promise.all([
        client.post('/api/capture').send({ email: 'New@X.com' }).expect(202),
        client.post('/api/capture').send({ email: 'new@x.com ' }).expect(202),
      ]);

      expect(t.crm.count()).toBe(1);
    });

    it('links a joining member to the existing contact instead of creating one', async () => {
      const existing = t.crm.seed({ email: 'a@x.com' });

      await join(t, { email: 'A@X.com' });

      expect(t.crm.count()).toBe(1);
      expect(t.crm.get(existing.id)?.tags).toContain('member');
      const member = await t.store.members.findByEmail('a@x.com');
      expect(member?.crmContactId).toBe(existing.id);
    });
  });

  describe('AC3: a contact who withdrew consent resubmits with consent ticked', () => {
    it('keeps consent withdrawn', async () => {
      const existing = t.crm.seed({ email: 'a@x.com', consent: 'withdrawn' });

      await t
        .browser()
        .post('/api/capture')
        .send({ email: 'a@x.com', consent: true, source: 'webinar' })
        .expect(202);

      expect(t.crm.get(existing.id)?.consent).toBe('withdrawn');
      const update = t.crm.calls.find((call) => call.method === 'updateContact');
      expect(update && 'write' in update ? update.write : undefined).not.toHaveProperty('consent');
    });

    it('keeps consent withdrawn when the box arrives from an HTML form as "on"', async () => {
      const existing = t.crm.seed({ email: 'a@x.com', consent: 'withdrawn' });

      await t
        .browser()
        .post('/api/capture')
        .type('form')
        .send('email=a%40x.com&consent=on')
        .expect(202);

      expect(t.crm.get(existing.id)?.consent).toBe('withdrawn');
    });

    it('keeps consent withdrawn when the contact joins as a member', async () => {
      const existing = t.crm.seed({ email: 'a@x.com', consent: 'withdrawn' });

      await join(t, { email: 'a@x.com', consent: true });

      expect(t.crm.get(existing.id)?.consent).toBe('withdrawn');
    });

    it('never overwrites the first-touch source either', async () => {
      const existing = t.crm.seed({ email: 'a@x.com', firstTouchSource: 'facebook-ad' });

      await t
        .browser()
        .post('/api/capture')
        .send({ email: 'a@x.com', source: 'newsletter' })
        .expect(202);

      expect(t.crm.get(existing.id)).toMatchObject({
        firstTouchSource: 'facebook-ad',
        lastTouchSource: 'newsletter',
      });
    });
  });

  describe('AC4: a member resets their password and signs in', () => {
    it('can open gated content', async () => {
      await join(t, { email: 'member@x.com' });

      const browser = t.browser();
      await browser.post('/api/auth/password-reset').send({ email: 'Member@X.com' }).expect(202);
      const mail = t.mailer.lastTo('member@x.com');
      expect(mail?.resetUrl).toMatch(/^https:\/\/members\.example\.com\/reset-password#token=/);

      const newPassword = 'a brand new passphrase';
      await browser
        .post('/api/auth/password-reset/confirm')
        .send({ token: mail?.token, password: newPassword })
        .expect(200);
      await browser
        .post('/api/auth/sign-in')
        .send({ email: 'member@x.com', password: newPassword })
        .expect(200);

      const res = await browser.get(GATED_URL).expect(200);
      expect(res.body.item.title).toBe('Member guide');
    });

    it('no longer accepts the old password, and the reset link only works once', async () => {
      await join(t, { email: 'member@x.com' });
      await t.browser().post('/api/auth/password-reset').send({ email: 'member@x.com' });
      const token = t.mailer.lastTo('member@x.com')?.token;

      await t
        .browser()
        .post('/api/auth/password-reset/confirm')
        .send({ token, password: 'a brand new passphrase' })
        .expect(200);

      await t
        .browser()
        .post('/api/auth/sign-in')
        .send({ email: 'member@x.com', password: PASSWORD })
        .expect(401);
      const reuse = await t
        .browser()
        .post('/api/auth/password-reset/confirm')
        .send({ token, password: 'yet another passphrase' })
        .expect(400);
      expect(reuse.body.error.code).toBe('INVALID_RESET_TOKEN');
    });

    it('signs the member out of sessions opened before the reset', async () => {
      const oldBrowser = await join(t, { email: 'member@x.com' });
      await oldBrowser.get(GATED_URL).expect(200);

      await t.browser().post('/api/auth/password-reset').send({ email: 'member@x.com' });
      await t
        .browser()
        .post('/api/auth/password-reset/confirm')
        .send({ token: t.mailer.lastTo('member@x.com')?.token, password: 'a brand new passphrase' })
        .expect(200);

      await oldBrowser.get(GATED_URL).expect(401);
    });
  });

  describe('AC5: a signed-out visitor opens a gated content URL', () => {
    it('is refused', async () => {
      const res = await t.browser().get(GATED_URL).expect(401);

      expect(res.body.error.code).toBe('AUTHENTICATION_REQUIRED');
      expect(JSON.stringify(res.body)).not.toContain('Members-only');
      expect(res.headers['cache-control']).toBe('private, no-store');
    });

    it('is refused after signing out', async () => {
      const browser = await join(t, { email: 'member@x.com' });
      await browser.get(GATED_URL).expect(200);

      await browser.post('/api/auth/sign-out').expect(204);

      await browser.get(GATED_URL).expect(401);
    });

    it('is refused for every gated URL, including ones that do not exist', async () => {
      await t.browser().get('/api/members/content').expect(401);
      await t.browser().get('/api/members/content/no-such-page').expect(401);
    });

    it('is refused with a forged or expired session cookie', async () => {
      await t.browser().get(GATED_URL).set('Cookie', 'session=forged-token').expect(401);

      const browser = await join(t, { email: 'member@x.com' });
      t.clock.advance(60 * 60 * 1000 + 1);
      await browser.get(GATED_URL).expect(401);
    });

    it('refuses a signed-in account whose membership is not active', async () => {
      const browser = await join(t, { email: 'member@x.com' });
      const member = await t.store.members.findByEmail('member@x.com');
      await t.store.members.updateMembershipStatus(member!.id, 'CANCELLED');

      const res = await browser.get(GATED_URL).expect(403);

      expect(res.body.error.code).toBe('MEMBERSHIP_REQUIRED');
    });
  });
});
