import { useEffect, useRef, useState, type SubmitEvent } from 'react';

import { postJson, type ApiError } from './api-client';

interface Options {
  path: string;
  /** Builds the request body from the form. */
  body: (form: FormData) => object;
  onSuccess: (message: string | undefined) => void;
}

/**
 * Submits a form to the API and keeps its error. Validation rules live only in the API: the form
 * shows what it answers, so the two can never disagree.
 */
export function useApiForm({ path, body, onSuccess }: Options) {
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  // Take keyboard and screen reader users to the first field that needs attention.
  useEffect(() => {
    if (error) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [error]);

  async function submit(form: HTMLFormElement): Promise<void> {
    setPending(true);
    setError(null);
    const result = await postJson(path, body(new FormData(form)));
    setPending(false);
    if (result.ok) onSuccess(result.message);
    else setError(result.error);
  }

  return {
    pending,
    error,
    formProps: {
      ref: formRef,
      // If the form is ever submitted without JavaScript, keep passwords out of the URL.
      method: 'post',
      // The browser's own checks would hide the API's messages.
      noValidate: true,
      onSubmit: (event: SubmitEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!pending) void submit(event.currentTarget);
      },
    },
  };
}
