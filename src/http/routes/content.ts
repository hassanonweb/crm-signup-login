import { Router } from 'express';

import type { ContentCatalog, ContentItem } from '../../content/catalog.js';
import { NotFoundError } from '../../domain/errors.js';
import { requireMember } from '../middleware/require-member.js';

const summary = ({ slug, title }: ContentItem) => ({ slug, title });

/** Public content, readable by anyone. */
export function publicContentRoutes(catalog: ContentCatalog): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    res.json({ items: catalog.list('public').map(summary) });
  });
  router.get('/:slug', (req, res) => {
    const item = catalog.find(req.params.slug, 'public');
    if (!item) throw new NotFoundError('Content not found.');
    res.json({ item });
  });
  return router;
}

/**
 * Gated content. The gate runs before the lookup, so a signed-out visitor gets the same 401
 * for every gated URL and cannot probe which slugs exist.
 */
export function memberContentRoutes(catalog: ContentCatalog): Router {
  const router = Router();
  router.use(requireMember);
  router.get('/', (_req, res) => {
    res.json({ items: catalog.list('members').map(summary) });
  });
  router.get('/:slug', (req, res) => {
    const item = catalog.find(req.params.slug, 'members');
    if (!item) throw new NotFoundError('Content not found.');
    res.json({ item });
  });
  return router;
}
