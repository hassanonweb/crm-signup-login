import { Inject, Injectable } from '@nestjs/common';

import { CLOCK, CONFIG, MAILER, STORE, type Clock } from '../common/tokens.js';
import type { Config } from '../config/env.js';
import { normaliseEmail } from '../domain/email.js';
import { InvalidCredentialsError, InvalidResetTokenError } from '../domain/errors.js';
import type { Mailer } from '../mail/mailer.js';
import type { Member, Store } from '../members/store.js';

import { PasswordHasher } from './password-hasher.js';
import { generateToken, hashToken } from './tokens.js';

export interface IssuedSession {
  token: string;
  expiresAt: Date;
}

@Injectable()
export class AuthService {
  /** Verified against when the email is unknown, so both paths take the same time. */
  private dummyHash: Promise<string> | undefined;

  constructor(
    @Inject(STORE) private readonly store: Store,
    @Inject(PasswordHasher) private readonly hasher: PasswordHasher,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(CLOCK) private readonly now: Clock,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  async startSession(memberId: string): Promise<IssuedSession> {
    const token = generateToken();
    const expiresAt = new Date(this.now().getTime() + this.config.auth.sessionTtlMs);
    await this.store.sessions.create({ memberId, tokenHash: hashToken(token), expiresAt });
    return { token, expiresAt };
  }

  async signIn(
    rawEmail: string,
    password: string,
  ): Promise<{ member: Member; session: IssuedSession }> {
    const member = await this.store.members.findByEmail(normaliseEmail(rawEmail));
    if (!member) {
      this.dummyHash ??= this.hasher.hash('not-a-real-password');
      await this.hasher.verify(password, await this.dummyHash);
      throw new InvalidCredentialsError();
    }
    if (!(await this.hasher.verify(password, member.passwordHash))) {
      throw new InvalidCredentialsError();
    }
    return { member, session: await this.startSession(member.id) };
  }

  async signOut(token: string | undefined): Promise<void> {
    if (token) await this.store.sessions.delete(hashToken(token));
  }

  async memberForSession(token: string | undefined): Promise<Member | null> {
    if (!token) return null;
    return this.store.sessions.findMember(hashToken(token), this.now());
  }

  /**
   * Always resolves the same way whether or not the email belongs to a member, so the endpoint
   * cannot be used to find out who has an account.
   */
  async requestPasswordReset(rawEmail: string): Promise<void> {
    const email = normaliseEmail(rawEmail);
    const member = await this.store.members.findByEmail(email);
    if (!member) return;

    const token = generateToken();
    await this.store.resetTokens.create({
      memberId: member.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(this.now().getTime() + this.config.auth.resetTokenTtlMs),
    });

    const resetUrl = new URL('/reset-password', this.config.appBaseUrl);
    // The token goes in the fragment so it is not sent to servers or written to access logs.
    resetUrl.hash = new URLSearchParams({ token }).toString();
    await this.mailer.sendPasswordReset({ to: email, resetUrl: resetUrl.toString(), token });
  }

  /** Sets the new password, then signs the member out everywhere and voids other reset links. */
  async resetPassword(token: string, newPassword: string): Promise<void> {
    const now = this.now();
    const memberId = await this.store.resetTokens.consume(hashToken(token), now);
    if (!memberId) throw new InvalidResetTokenError();

    await this.store.members.updatePassword(memberId, await this.hasher.hash(newPassword));
    await this.store.sessions.deleteAllForMember(memberId);
    await this.store.resetTokens.invalidateAllForMember(memberId, now);
  }
}
