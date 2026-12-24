export type Access = 'public' | 'members';

export interface ContentItem {
  slug: string;
  title: string;
  body: string;
  access: Access;
}

export interface ContentCatalog {
  find(slug: string, access: Access): ContentItem | undefined;
  list(access: Access): ContentItem[];
}

/**
 * Content is static in this exercise. In a real site it would come from a CMS; the gating
 * rule lives in the route, not here, so swapping the source changes nothing about access.
 */
export const DEFAULT_CONTENT: ContentItem[] = [
  {
    slug: 'welcome',
    title: 'Welcome',
    body: 'Public introduction that anyone can read.',
    access: 'public',
  },
  {
    slug: 'member-guide',
    title: 'Member guide',
    body: 'Members-only guide to getting the most out of your membership.',
    access: 'members',
  },
  {
    slug: 'pricing-playbook',
    title: 'Pricing playbook',
    body: 'Members-only playbook with worked pricing examples.',
    access: 'members',
  },
];

export function createContentCatalog(items: ContentItem[] = DEFAULT_CONTENT): ContentCatalog {
  return {
    find: (slug, access) => items.find((item) => item.slug === slug && item.access === access),
    list: (access) => items.filter((item) => item.access === access),
  };
}
