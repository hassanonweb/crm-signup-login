import { normaliseEmail } from '../domain/email.js';
import { InvalidCredentialsError, InvalidResetTokenError } from '../domain/errors.js';
import type { Mailer } from '../mail/mailer.js';
import type { Member, Store } from '../members/store.js';

import type { PasswordHasher } from './password-hasher.js';
import { generateToken, hashToken } from './tokens.js';

export interface AuthSettings {
  sessionTtlMs: number;
  resetTokenTtlMs: number;
  /** Used to build the link in the reset email. */
  appBaseUrl: string;
}

export interface IssuedSession {
  token: string;
  expiresAt: Date;
}

interface Dependencies {
  store: Store;
  hasher: PasswordHasher;
  mailer: Mailer;
  settings: AuthSettings;
  now?: () => Date;
}

export class AuthService {
  private readonly now: () => Date;
  /** Verified against when the email is unknown, so both paths take the same time. */
  private dummyHash: Promise<string> | undefined;

  constructor(private readonly deps: Dependencies) {
    this.now = deps.now ?? (() => new Date());
  }

  async startSession(memberId: string): Promise<IssuedSession> {
    const token = generateToken();
    const expiresAt = new Date(this.now().getTime() + this.deps.settings.sessionTtlMs);
    await this.deps.store.sessions.create({ memberId, tokenHash: hashToken(token), expiresAt });
    return { token, expiresAt };
  }

  async signIn(
    rawEmail: string,
    password: string,
  ): Promise<{ member: Member; session: IssuedSession }> {
    const member = await this.deps.store.members.findByEmail(normaliseEmail(rawEmail));
    if (!member) {
      this.dummyHash ??= this.deps.hasher.hash('not-a-real-password');
      await this.deps.hasher.verify(password, await this.dummyHash);
      throw new InvalidCredentialsError();
    }
    if (!(await this.deps.hasher.verify(password, member.passwordHash))) {
      throw new InvalidCredentialsError();
    }
    return { member, session: await this.startSession(member.id) };
  }

  async signOut(token: string | undefined): Promise<void> {
    if (token) await this.deps.store.sessions.delete(hashToken(token));
  }

  async memberForSession(token: string | undefined): Promise<Member | null> {
    if (!token) return null;
    return this.deps.store.sessions.findMember(hashToken(token), this.now());
  }

  /**
   * Always resolves the same way whether or not the email belongs to a member, so the endpoint
   * cannot be used to find out who has an account.
   */
  async requestPasswordReset(rawEmail: string): Promise<void> {
    const email = normaliseEmail(rawEmail);
    const member = await this.deps.store.members.findByEmail(email);
    if (!member) return;

    const token = generateToken();
    await this.deps.store.resetTokens.create({
      memberId: member.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(this.now().getTime() + this.deps.settings.resetTokenTtlMs),
    });

    const resetUrl = new URL('/reset-password', this.deps.settings.appBaseUrl);
    // The token goes in the fragment so it is not sent to servers or written to access logs.
    resetUrl.hash = new URLSearchParams({ token }).toString();
    await this.deps.mailer.sendPasswordReset({ to: email, resetUrl: resetUrl.toString(), token });
  }

  /** Sets the new password, then signs the member out everywhere and voids other reset links. */
  async resetPassword(token: string, newPassword: string): Promise<void> {
    const now = this.now();
    const memberId = await this.deps.store.resetTokens.consume(hashToken(token), now);
    if (!memberId) throw new InvalidResetTokenError();

    await this.deps.store.members.updatePassword(
      memberId,
      await this.deps.hasher.hash(newPassword),
    );
    await this.deps.store.sessions.deleteAllForMember(memberId);
    await this.deps.store.resetTokens.invalidateAllForMember(memberId, now);
  }
}
