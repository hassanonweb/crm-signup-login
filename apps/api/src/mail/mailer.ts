import type { Logger } from '../lib/logger.js';

export interface PasswordResetMail {
  to: string;
  resetUrl: string;
  /** Exposed for the in-memory outbox in tests. Real mailers only use the URL. */
  token: string;
}

export interface Mailer {
  sendPasswordReset(mail: PasswordResetMail): Promise<void>;
}

/** Collects mail instead of sending it. Used by tests. */
export class InMemoryMailer implements Mailer {
  readonly outbox: PasswordResetMail[] = [];

  sendPasswordReset(mail: PasswordResetMail): Promise<void> {
    this.outbox.push(mail);
    return Promise.resolve();
  }

  lastTo(email: string): PasswordResetMail | undefined {
    return this.outbox.findLast((mail) => mail.to === email);
  }
}

/**
 * Development only: prints the reset link to the log. Config refuses to start with this in
 * production; swap in a real provider (Resend, SES, or a GoHighLevel workflow) there.
 */
export class LogMailer implements Mailer {
  constructor(private readonly logger: Logger) {}

  sendPasswordReset(mail: PasswordResetMail): Promise<void> {
    this.logger.info({ to: mail.to, resetUrl: mail.resetUrl }, 'Password reset link (dev mailer)');
    return Promise.resolve();
  }
}
