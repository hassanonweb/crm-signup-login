'use client';

import { navigate } from '@/lib/navigate';
import { useApiForm } from '@/lib/use-api-form';

import { Field, FormError, SubmitButton, text } from './form';

/** `next` must already be checked with safeNextPath. */
export function SignInForm({ next }: { next: string }) {
  const { pending, error, formProps } = useApiForm({
    path: '/api/auth/sign-in',
    body: (form) => ({ email: text(form, 'email'), password: text(form, 'password') }),
    onSuccess: () => {
      navigate(next);
    },
  });

  return (
    <form {...formProps}>
      <FormError error={error} />
      <Field name="email" label="Email" type="email" autoComplete="email" required error={error} />
      <Field
        name="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        required
        error={error}
      />
      <SubmitButton pending={pending}>Sign in</SubmitButton>
    </form>
  );
}
