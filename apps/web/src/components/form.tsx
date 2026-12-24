'use client';

import type { ComponentProps, ReactNode } from 'react';

import type { ApiError } from '@/lib/api-client';
import { useHydrated } from '@/lib/use-hydrated';

interface FieldProps extends Omit<ComponentProps<'input'>, 'id'> {
  name: string;
  label: string;
  hint?: string;
  error: ApiError | null;
}

/** A labelled input with the API's message for that field, tied together for screen readers. */
export function Field({ name, label, hint, error, ...input }: FieldProps) {
  const message = error?.fields[name];
  const describedBy = [hint && `${name}-hint`, message && `${name}-error`].filter(Boolean);
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input
        {...input}
        id={name}
        name={name}
        aria-invalid={message ? true : undefined}
        aria-describedby={describedBy.join(' ') || undefined}
      />
      {hint && (
        <p id={`${name}-hint`} className="hint">
          {hint}
        </p>
      )}
      {message && (
        <p id={`${name}-error`} className="field-error">
          {message}
        </p>
      )}
    </div>
  );
}

/** The API's overall message, announced as soon as it appears. */
export function FormError({ error, children }: { error: ApiError | null; children?: ReactNode }) {
  if (!error) return null;
  return (
    <div role="alert" className="notice notice-error">
      <p>{error.message}</p>
      {children}
    </div>
  );
}

/** Disabled until the page is interactive, so a fast click cannot bypass the submit handler. */
export function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
  const hydrated = useHydrated();
  return (
    <button type="submit" className="button" disabled={!hydrated || pending} aria-busy={pending}>
      {pending ? 'Please wait…' : children}
    </button>
  );
}

/** Text of a form field. Files are never used in these forms. */
export function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}
