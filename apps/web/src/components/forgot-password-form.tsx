'use client';

import { useState } from 'react';

import { useApiForm } from '@/lib/use-api-form';

import { Field, FormError, SubmitButton, text } from './form';

export function ForgotPasswordForm() {
  const [sent, setSent] = useState<string>();
  const { pending, error, formProps } = useApiForm({
    path: '/api/auth/password-reset',
    body: (form) => ({ email: text(form, 'email') }),
    // The API answers the same whether or not the account exists, and so does this page.
    onSuccess: (message) => {
      setSent(message ?? 'Check your email for a reset link.');
    },
  });

  if (sent) {
    return (
      <p role="status" className="notice notice-success">
        {sent}
      </p>
    );
  }

  return (
    <form {...formProps}>
      <FormError error={error} />
      <Field name="email" label="Email" type="email" autoComplete="email" required error={error} />
      <SubmitButton pending={pending}>Send reset link</SubmitButton>
    </form>
  );
}
