import type { Metadata } from 'next';

import { ResetPasswordForm } from '@/components/reset-password-form';

export const metadata: Metadata = { title: 'Choose a new password', referrer: 'no-referrer' };

export default function ResetPasswordPage() {
  return (
    <section className="card">
      <h1>Choose a new password</h1>
      <ResetPasswordForm />
    </section>
  );
}
