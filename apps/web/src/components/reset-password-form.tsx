'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';

import { navigate } from '@/lib/navigate';
import { useApiForm } from '@/lib/use-api-form';

import { Field, FormError, SubmitButton, text } from './form';

function subscribeToHash(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => {
    window.removeEventListener('hashchange', onChange);
  };
}

const readToken = () => new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';

/**
 * The emailed link carries its token after the "#", which browsers never send to a server, so it
 * stays out of access logs and can only be read here.
 */
export function ResetPasswordForm() {
  // Undefined on the server, where the token cannot be known yet.
  const token = useSyncExternalStore(subscribeToHash, readToken, () => undefined);
  const { pending, error, formProps } = useApiForm({
    path: '/api/auth/password-reset/confirm',
    body: (form) => ({ token, password: text(form, 'password') }),
    onSuccess: () => {
      navigate('/sign-in?reset=done');
    },
  });

  if (token === '') {
    return (
      <div role="alert" className="notice notice-error">
        <p>This page needs the link from your reset email.</p>
        <p>
          <Link href="/forgot-password">Request a new link</Link>
        </p>
      </div>
    );
  }

  return (
    <form {...formProps}>
      <FormError error={error}>
        {error?.code === 'INVALID_RESET_TOKEN' && (
          <p>
            <Link href="/forgot-password">Request a new link</Link>
          </p>
        )}
      </FormError>
      <Field
        name="password"
        label="New password"
        type="password"
        autoComplete="new-password"
        hint="At least 10 characters."
        required
        error={error}
      />
      <SubmitButton pending={pending}>Change password</SubmitButton>
    </form>
  );
}
