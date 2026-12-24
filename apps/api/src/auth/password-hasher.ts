import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  type ScryptOptions,
} from 'node:crypto';

function scrypt(password: string, salt: Buffer, keylen: number, options: ScryptOptions) {
  return new Promise<Buffer>((resolve, reject) => {
    scryptCallback(password, salt, keylen, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export interface ScryptParams {
  /** CPU/memory cost. Must be a power of two. */
  N: number;
  r: number;
  p: number;
}

/** OWASP's recommended minimum for scrypt. */
export const DEFAULT_SCRYPT_PARAMS: ScryptParams = { N: 2 ** 17, r: 8, p: 1 };

const KEY_LENGTH = 64;
const SALT_BYTES = 16;

/**
 * Password hashing with scrypt from Node's standard library, so there is no native module to
 * build. Hashes are self-describing ("scrypt$N$r$p$salt$key"), which lets the cost be raised
 * later without breaking existing passwords.
 */
export class PasswordHasher {
  constructor(private readonly params: ScryptParams = DEFAULT_SCRYPT_PARAMS) {}

  async hash(password: string): Promise<string> {
    const salt = randomBytes(SALT_BYTES);
    const key = await scrypt(password, salt, KEY_LENGTH, this.options(this.params));
    const { N, r, p } = this.params;
    return ['scrypt', N, r, p, salt.toString('base64url'), key.toString('base64url')].join('$');
  }

  async verify(password: string, stored: string): Promise<boolean> {
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, n, r, p, saltText, keyText] = parts as [
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    const params = { N: Number(n), r: Number(r), p: Number(p) };
    if (!Object.values(params).every((value) => Number.isInteger(value) && value > 0)) return false;

    const expected = Buffer.from(keyText, 'base64url');
    const actual = await scrypt(
      password,
      Buffer.from(saltText, 'base64url'),
      expected.length,
      this.options(params),
    );
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  private options({ N, r, p }: ScryptParams): ScryptOptions {
    // scrypt needs about 128 * N * r bytes; give it headroom over Node's 32 MiB default.
    return { N, r, p, maxmem: 256 * N * r };
  }
}
