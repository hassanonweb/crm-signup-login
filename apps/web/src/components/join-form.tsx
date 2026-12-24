'use client';

import Link from 'next/link';

import { navigate } from '@/lib/navigate';
import { MEMBERS_PATH } from '@/lib/next-path';
import { useApiForm } from '@/lib/use-api-form';

import { Field, FormError, SubmitButton, text } from './form';

const SOURCES = [
  { value: 'website', label: 'This website' },
  { value: 'search', label: 'A search engine' },
  { value: 'social', label: 'Social media' },
  { value: 'friend', label: 'A friend or colleague' },
];

/**
 * Posts to the capture endpoint. The password is what makes it a join and not just a lead.
 * `campaign` comes from a tracked link (?source=…) and is preselected.
 */
export function JoinForm({ campaign }: { campaign?: string }) {
  const { pending, error, formProps } = useApiForm({
    path: '/api/capture',
    body: (form) => ({
      email: text(form, 'email'),
      firstName: text(form, 'firstName'),
      lastName: text(form, 'lastName'),
      source: text(form, 'source'),
      consent: form.has('consent'),
      password: text(form, 'password'),
    }),
    onSuccess: () => {
      navigate(MEMBERS_PATH);
    },
  });
  const known = SOURCES.some(({ value }) => value === campaign);

  return (
    <form {...formProps}>
      <FormError error={error}>
        {error?.code === 'CONFLICT' && (
          <p>
            <Link href="/sign-in">Sign in</Link> or{' '}
            <Link href="/forgot-password">reset your password</Link>.
          </p>
        )}
      </FormError>
      <div className="field-row">
        <Field name="firstName" label="First name" autoComplete="given-name" error={error} />
        <Field name="lastName" label="Last name" autoComplete="family-name" error={error} />
      </div>
      <Field name="email" label="Email" type="email" autoComplete="email" required error={error} />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete="new-password"
        hint="At least 10 characters."
        required
        error={error}
      />
      <div className="field">
        <label htmlFor="source">How did you hear about us?</label>
        <select id="source" name="source" defaultValue={campaign ?? 'website'}>
          {campaign && !known && <option value={campaign}>{campaign}</option>}
          {SOURCES.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <label className="checkbox">
        <input type="checkbox" name="consent" />
        <span>Email me news and offers. You can unsubscribe at any time.</span>
      </label>
      <SubmitButton pending={pending}>Join</SubmitButton>
    </form>
  );
}
