import type { Metadata } from 'next';
import Link from 'next/link';

import { MembershipRequired } from '@/components/membership-required';
import { getGated, type ContentItem } from '@/lib/api-server';
import { MEMBERS_PATH } from '@/lib/next-path';

// Fixed on purpose: the real title is gated content too.
export const metadata: Metadata = { title: 'Members' };

export default async function MemberContentPage({ params }: PageProps<'/members/[slug]'>) {
  // Dynamic params arrive still URL-encoded, so a slash in one cannot reach another API path.
  const { slug } = await params;
  const result = await getGated<{ item: ContentItem }>(
    `/api/members/content/${slug}`,
    `${MEMBERS_PATH}/${slug}`,
  );
  if (result.access === 'refused') return <MembershipRequired />;

  const { title, body } = result.data.item;
  return (
    <article>
      <p>
        <Link href={MEMBERS_PATH}>← Members area</Link>
      </p>
      <h1>{title}</h1>
      <p>{body}</p>
    </article>
  );
}
