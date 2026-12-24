import { describe, expect, it } from 'vitest';

import { normaliseEmail } from '../../src/domain/email.js';
import { ValidationError } from '../../src/domain/errors.js';
import { parseSubmission } from '../../src/domain/submission.js';

describe('normaliseEmail', () => {
  it.each([
    ['A@X.com', 'a@x.com'],
    ['  a@x.com\t', 'a@x.com'],
    [' Jane.Doe+News@Example.COM ', 'jane.doe+news@example.com'],
  ])('turns %j into %j', (input, expected) => {
    expect(normaliseEmail(input)).toBe(expected);
  });

  it('keeps dots and plus tags, which are real differences for most providers', () => {
    expect(normaliseEmail('j.doe+a@x.com')).not.toBe(normaliseEmail('jdoe@x.com'));
  });
});

describe('parseSubmission', () => {
  it('normalises the email and applies defaults', () => {
    expect(parseSubmission({ email: ' A@X.com ' })).toEqual({
      email: 'a@x.com',
      source: 'website',
      consent: false,
    });
  });

  it('keeps trimmed profile fields and drops empty ones', () => {
    const result = parseSubmission({
      email: 'a@x.com',
      firstName: '  Ada ',
      lastName: '',
      phone: ' +92 300 0000000 ',
      source: ' homepage ',
    });

    expect(result).toMatchObject({
      firstName: 'Ada',
      phone: '+92 300 0000000',
      source: 'homepage',
    });
    expect(result).not.toHaveProperty('lastName', expect.anything());
  });

  it.each([
    [true, true],
    ['on', true],
    ['true', true],
    ['1', true],
    [false, false],
    ['false', false],
    [undefined, false],
  ])('reads consent %j as %j', (consent, expected) => {
    expect(parseSubmission({ email: 'a@x.com', consent }).consent).toBe(expected);
  });

  it('rejects an invalid email with a readable message', () => {
    expect(() => parseSubmission({ email: 'not-an-email' })).toThrow(
      'Enter a valid email address.',
    );
  });

  it('rejects a short password and names the field', () => {
    try {
      parseSubmission({ email: 'a@x.com', password: 'short' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).details).toEqual({
        fields: { password: 'Password must be at least 10 characters.' },
      });
    }
  });

  it('rejects a body that is not an object', () => {
    expect(() => parseSubmission('email=a@x.com')).toThrow(ValidationError);
    expect(() => parseSubmission(null)).toThrow('Email is required.');
  });
});
