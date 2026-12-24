import { z } from 'zod';

import { normaliseEmail } from './email.js';
import { ValidationError } from './errors.js';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 200;

/** HTML checkboxes arrive as "on" (or are absent). JSON clients send booleans. */
const checkbox = z
  .union([z.boolean(), z.enum(['on', 'true', 'false', '1', '0', 'yes', 'no'])])
  .optional()
  .transform(
    (value) =>
      value === true || value === 'on' || value === 'true' || value === '1' || value === 'yes',
  );

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === '' ? undefined : value));

export const passwordSchema = z
  .string({ error: 'Password is required.' })
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`)
  .max(PASSWORD_MAX_LENGTH, `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`);

export const emailSchema = z
  .string({ error: 'Email is required.' })
  .transform(normaliseEmail)
  .pipe(
    z.string().min(1, 'Email is required.').max(254).pipe(z.email('Enter a valid email address.')),
  );

export const submissionSchema = z.object({
  email: emailSchema,
  firstName: optionalText(100),
  lastName: optionalText(100),
  phone: optionalText(32),
  /** Where this submission came from, e.g. "homepage-hero" or a utm_source. */
  source: optionalText(100).transform((value) => value ?? 'website'),
  /** The marketing consent checkbox. Unticked is "no change", never a withdrawal. */
  consent: checkbox,
  /** Present only on the join form. Creates a member account. */
  password: passwordSchema.optional(),
});

export type Submission = z.output<typeof submissionSchema>;

/** Field name -> first error message, for forms to show next to the input. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= issue.message;
  }
  return fields;
}

export function parseWith<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input ?? {});
  if (!result.success) {
    const fields = fieldErrors(result.error);
    const message = Object.values(fields)[0] ?? 'The submission is invalid.';
    throw new ValidationError(message, { fields });
  }
  return result.data;
}

export function parseSubmission(input: unknown): Submission {
  return parseWith(submissionSchema, input);
}
