import { Controller, Get, Inject, Param, UseGuards } from '@nestjs/common';

import { ActiveMemberGuard } from '../auth/member.guards.js';
import { CONTENT_CATALOG } from '../common/tokens.js';
import { NotFoundError } from '../domain/errors.js';

import type { Access, ContentCatalog, ContentItem } from './catalog.js';

const summary = ({ slug, title }: ContentItem) => ({ slug, title });

function findOrThrow(catalog: ContentCatalog, slug: string, access: Access): ContentItem {
  const item = catalog.find(slug, access);
  if (!item) throw new NotFoundError('Content not found.');
  return item;
}

/** Public content, readable by anyone. */
@Controller('api/content')
export class PublicContentController {
  constructor(@Inject(CONTENT_CATALOG) private readonly catalog: ContentCatalog) {}

  @Get()
  list() {
    return { items: this.catalog.list('public').map(summary) };
  }

  @Get(':slug')
  read(@Param('slug') slug: string) {
    return { item: findOrThrow(this.catalog, slug, 'public') };
  }
}

/**
 * Gated content. The guard covers the whole controller and runs before the lookup, so a
 * signed-out visitor gets the same 401 for every gated URL and cannot probe which slugs exist.
 */
@Controller('api/members/content')
@UseGuards(ActiveMemberGuard)
export class MemberContentController {
  constructor(@Inject(CONTENT_CATALOG) private readonly catalog: ContentCatalog) {}

  @Get()
  list() {
    return { items: this.catalog.list('members').map(summary) };
  }

  @Get(':slug')
  read(@Param('slug') slug: string) {
    return { item: findOrThrow(this.catalog, slug, 'members') };
  }
}
