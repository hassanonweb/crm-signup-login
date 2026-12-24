import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { SignInForm } from '@/components/sign-in-form';
import { getCurrentMember } from '@/lib/api-server';
import { safeNextPath } from '@/lib/next-path';

export const metadata: Metadata = { title: 'Sign in' };

export default async function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  const { next, reset } = await searchParams;
  const destination = safeNextPath(next);
  if (await getCurrentMember()) redirect(destination);

  return (
    <section className="card">
      <h1>Sign in</h1>
      {reset === 'done' && (
        <p role="status" className="notice notice-success">
          Your password has been changed. Please sign in.
        </p>
      )}
      {next !== undefined && (
        <p role="status" className="notice">
          Please sign in to view this content.
        </p>
      )}
      <SignInForm next={destination} />
      <p className="card-footer">
        <Link href="/forgot-password">Forgot your password?</Link>
        <Link href="/join">Join</Link>
      </p>
    </section>
  );
}
