import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { JoinForm } from '@/components/join-form';
import { getCurrentMember } from '@/lib/api-server';
import { MEMBERS_PATH } from '@/lib/next-path';

export const metadata: Metadata = { title: 'Join' };

export default async function JoinPage({ searchParams }: PageProps<'/join'>) {
  if (await getCurrentMember()) redirect(MEMBERS_PATH);
  const { source } = await searchParams;

  return (
    <section className="card">
      <h1>Become a member</h1>
      <JoinForm campaign={typeof source === 'string' && source !== '' ? source : undefined} />
      <p className="card-footer">
        Already a member? <Link href="/sign-in">Sign in</Link>
      </p>
    </section>
  );
}
