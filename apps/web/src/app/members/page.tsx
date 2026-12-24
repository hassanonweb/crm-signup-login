import type { Metadata } from 'next';
import Link from 'next/link';

import { MembershipRequired } from '@/components/membership-required';
import { getGated, type ContentSummary } from '@/lib/api-server';
import { MEMBERS_PATH } from '@/lib/next-path';

export const metadata: Metadata = { title: 'Members' };

export default async function MembersPage() {
  const result = await getGated<{ items: ContentSummary[] }>('/api/members/content', MEMBERS_PATH);
  if (result.access === 'refused') return <MembershipRequired />;

  return (
    <section>
      <h1>Members area</h1>
      <p>Everything here is included in your membership.</p>
      <ul className="content-list">
        {result.data.items.map(({ slug, title }) => (
          <li key={slug}>
            <Link href={`${MEMBERS_PATH}/${slug}`}>{title}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
