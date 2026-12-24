import { randomUUID } from 'node:crypto';

import {
  DuplicateMemberError,
  type Member,
  type MemberRepository,
  type MembershipStatus,
  type NewMember,
  type PasswordResetRepository,
  type SessionRepository,
  type Store,
} from './store.js';

interface SessionRow {
  memberId: string;
  expiresAt: Date;
}

interface ResetRow {
  memberId: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export function createInMemoryStore(): Store {
  const members = new Map<string, Member>();
  const sessions = new Map<string, SessionRow>();
  const resetTokens = new Map<string, ResetRow>();
  const copy = (member: Member | undefined): Member | null => (member ? { ...member } : null);

  const memberRepository: MemberRepository = {
    findByEmail(email) {
      return Promise.resolve(copy([...members.values()].find((m) => m.email === email)));
    },
    findById(id) {
      return Promise.resolve(copy(members.get(id)));
    },
    create(input: NewMember) {
      if ([...members.values()].some((m) => m.email === input.email)) {
        return Promise.reject(new DuplicateMemberError());
      }
      const now = new Date();
      const member: Member = {
        id: randomUUID(),
        membershipStatus: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
        ...input,
      };
      members.set(member.id, member);
      return Promise.resolve({ ...member });
    },
    updatePassword(id, passwordHash) {
      const member = members.get(id);
      if (member) members.set(id, { ...member, passwordHash, updatedAt: new Date() });
      return Promise.resolve();
    },
    updateMembershipStatus(id, membershipStatus: MembershipStatus) {
      const member = members.get(id);
      if (member) members.set(id, { ...member, membershipStatus, updatedAt: new Date() });
      return Promise.resolve();
    },
  };

  const sessionRepository: SessionRepository = {
    create({ memberId, tokenHash, expiresAt }) {
      sessions.set(tokenHash, { memberId, expiresAt });
      return Promise.resolve();
    },
    findMember(tokenHash, now) {
      const session = sessions.get(tokenHash);
      if (!session || session.expiresAt <= now) return Promise.resolve(null);
      return Promise.resolve(copy(members.get(session.memberId)));
    },
    delete(tokenHash) {
      sessions.delete(tokenHash);
      return Promise.resolve();
    },
    deleteAllForMember(memberId) {
      for (const [hash, session] of sessions) {
        if (session.memberId === memberId) sessions.delete(hash);
      }
      return Promise.resolve();
    },
  };

  const resetRepository: PasswordResetRepository = {
    create({ memberId, tokenHash, expiresAt }) {
      resetTokens.set(tokenHash, { memberId, expiresAt, usedAt: null });
      return Promise.resolve();
    },
    consume(tokenHash, now) {
      const row = resetTokens.get(tokenHash);
      if (!row || row.usedAt !== null || row.expiresAt <= now) return Promise.resolve(null);
      row.usedAt = now;
      return Promise.resolve(row.memberId);
    },
    invalidateAllForMember(memberId, now) {
      for (const row of resetTokens.values()) {
        if (row.memberId === memberId && row.usedAt === null) row.usedAt = now;
      }
      return Promise.resolve();
    },
  };

  return {
    members: memberRepository,
    sessions: sessionRepository,
    resetTokens: resetRepository,
    close: () => Promise.resolve(),
  };
}
