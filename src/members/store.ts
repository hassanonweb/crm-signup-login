/**
 * Persistence ports for member accounts. Two implementations: Postgres (Prisma) for real runs,
 * in-memory for fast tests. The same contract test suite runs against both.
 */

export type MembershipStatus = 'ACTIVE' | 'CANCELLED';

export interface Member {
  id: string;
  email: string;
  passwordHash: string;
  crmContactId: string;
  membershipStatus: MembershipStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewMember {
  email: string;
  passwordHash: string;
  crmContactId: string;
}

export interface MemberRepository {
  findByEmail(email: string): Promise<Member | null>;
  findById(id: string): Promise<Member | null>;
  /** Throws DuplicateMemberError if the email is taken. */
  create(member: NewMember): Promise<Member>;
  updatePassword(id: string, passwordHash: string): Promise<void>;
  updateMembershipStatus(id: string, status: MembershipStatus): Promise<void>;
}

export interface SessionRepository {
  create(session: { memberId: string; tokenHash: string; expiresAt: Date }): Promise<void>;
  /** The session's member, if the session exists and has not expired. */
  findMember(tokenHash: string, now: Date): Promise<Member | null>;
  delete(tokenHash: string): Promise<void>;
  deleteAllForMember(memberId: string): Promise<void>;
}

export interface PasswordResetRepository {
  create(token: { memberId: string; tokenHash: string; expiresAt: Date }): Promise<void>;
  /**
   * Marks the token used and returns its member id, in one atomic step, so a token can only
   * ever be redeemed once. Returns null for unknown, used or expired tokens.
   */
  consume(tokenHash: string, now: Date): Promise<string | null>;
  /** Used after a successful reset so older links in the inbox stop working. */
  invalidateAllForMember(memberId: string, now: Date): Promise<void>;
}

export interface Store {
  members: MemberRepository;
  sessions: SessionRepository;
  resetTokens: PasswordResetRepository;
  close(): Promise<void>;
}

export class DuplicateMemberError extends Error {
  constructor() {
    super('A member with this email already exists.');
    this.name = 'DuplicateMemberError';
  }
}
