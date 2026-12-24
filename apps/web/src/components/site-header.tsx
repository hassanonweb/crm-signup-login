import Link from 'next/link';

import { getCurrentMember } from '@/lib/api-server';

import { SignOutButton } from './sign-out-button';

export async function SiteHeader() {
  const member = await getCurrentMember();
  return (
    <header className="site-header">
      <Link href="/" className="brand">
        Member Hub
      </Link>
      <nav aria-label="Main">
        <Link href="/members">Members</Link>
        {member ? (
          <>
            <span className="signed-in-as">{member.email}</span>
            <SignOutButton />
          </>
        ) : (
          <>
            <Link href="/sign-in">Sign in</Link>
            <Link href="/join" className="button button-small">
              Join
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
