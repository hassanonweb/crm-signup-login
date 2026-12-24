import { createHash, randomBytes } from 'node:crypto';

/** 256 bits from the OS CSPRNG, URL-safe so it can sit in a cookie or a reset link. */
export function generateToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Only this hash is stored. A leaked database therefore holds no usable session or reset
 * token. A fast hash is fine here because the token itself has 256 bits of entropy.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
