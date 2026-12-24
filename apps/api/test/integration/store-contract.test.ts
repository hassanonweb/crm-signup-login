/**
 * One contract, two implementations. If the in-memory store ever behaves differently from
 * Postgres, the tests that rely on it would be lying, so both are held to the same rules.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { DuplicateMemberError, type Store } from '../../src/members/store.js';
import { disconnectStores, freshStore, STORE_KINDS } from '../helpers/stores.js';

afterAll(disconnectStores);

describe.each(STORE_KINDS)('store contract (%s)', (kind) => {
  let store: Store;
  const now = new Date('2026-12-24T10:00:00Z');
  const later = (ms: number) => new Date(now.getTime() + ms);

  beforeEach(async () => {
    store = await freshStore(kind);
  });

  const newMember = (email = 'a@x.com') =>
    store.members.create({ email, passwordHash: 'hash', crmContactId: 'c1' });

  describe('members', () => {
    it('creates an active member and finds it by email and id', async () => {
      const member = await newMember();

      expect(member).toMatchObject({
        email: 'a@x.com',
        crmContactId: 'c1',
        membershipStatus: 'ACTIVE',
      });
      await expect(store.members.findByEmail('a@x.com')).resolves.toMatchObject({ id: member.id });
      await expect(store.members.findById(member.id)).resolves.toMatchObject({ email: 'a@x.com' });
      await expect(store.members.findByEmail('b@x.com')).resolves.toBeNull();
    });

    it('refuses a second member with the same email', async () => {
      await newMember();

      await expect(newMember()).rejects.toBeInstanceOf(DuplicateMemberError);
    });

    it('updates the password and the membership status', async () => {
      const member = await newMember();

      await store.members.updatePassword(member.id, 'new-hash');
      await store.members.updateMembershipStatus(member.id, 'CANCELLED');

      await expect(store.members.findById(member.id)).resolves.toMatchObject({
        passwordHash: 'new-hash',
        membershipStatus: 'CANCELLED',
      });
    });
  });

  describe('sessions', () => {
    it('finds the member until the session expires', async () => {
      const member = await newMember();
      await store.sessions.create({ memberId: member.id, tokenHash: 's1', expiresAt: later(1000) });

      await expect(store.sessions.findMember('s1', now)).resolves.toMatchObject({ id: member.id });
      await expect(store.sessions.findMember('s1', later(1000))).resolves.toBeNull();
      await expect(store.sessions.findMember('unknown', now)).resolves.toBeNull();
    });

    it('deletes one session, or all of a member', async () => {
      const member = await newMember();
      for (const tokenHash of ['s1', 's2', 's3']) {
        await store.sessions.create({ memberId: member.id, tokenHash, expiresAt: later(1000) });
      }

      await store.sessions.delete('s1');
      await expect(store.sessions.findMember('s1', now)).resolves.toBeNull();
      await expect(store.sessions.findMember('s2', now)).resolves.not.toBeNull();

      await store.sessions.deleteAllForMember(member.id);
      await expect(store.sessions.findMember('s2', now)).resolves.toBeNull();
      await expect(store.sessions.findMember('s3', now)).resolves.toBeNull();
    });
  });

  describe('password reset tokens', () => {
    it('can be consumed once, before expiry', async () => {
      const member = await newMember();
      await store.resetTokens.create({
        memberId: member.id,
        tokenHash: 'r1',
        expiresAt: later(1000),
      });

      await expect(store.resetTokens.consume('r1', now)).resolves.toBe(member.id);
      await expect(store.resetTokens.consume('r1', now)).resolves.toBeNull();
    });

    it('cannot be consumed after expiry', async () => {
      const member = await newMember();
      await store.resetTokens.create({
        memberId: member.id,
        tokenHash: 'r1',
        expiresAt: later(1000),
      });

      await expect(store.resetTokens.consume('r1', later(1000))).resolves.toBeNull();
    });

    it('lets only one of two simultaneous redemptions win', async () => {
      const member = await newMember();
      await store.resetTokens.create({
        memberId: member.id,
        tokenHash: 'r1',
        expiresAt: later(1000),
      });

      const results = await Promise.all([
        store.resetTokens.consume('r1', now),
        store.resetTokens.consume('r1', now),
      ]);

      expect(results.filter(Boolean)).toHaveLength(1);
    });

    it('can all be voided for a member', async () => {
      const member = await newMember();
      await store.resetTokens.create({
        memberId: member.id,
        tokenHash: 'r1',
        expiresAt: later(1000),
      });
      await store.resetTokens.create({
        memberId: member.id,
        tokenHash: 'r2',
        expiresAt: later(1000),
      });

      await store.resetTokens.invalidateAllForMember(member.id, now);

      await expect(store.resetTokens.consume('r1', now)).resolves.toBeNull();
      await expect(store.resetTokens.consume('r2', now)).resolves.toBeNull();
    });
  });
});
