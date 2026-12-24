/**
 * Injection tokens for everything that is an interface or a plain value, not a class.
 * Tests replace these with fakes through Nest's overrideProvider.
 *
 * Every constructor names its token with @Inject, so nothing relies on emitted type metadata,
 * which esbuild-based tools (tsx) do not produce.
 */
export const CONFIG = Symbol('CONFIG');
export const LOGGER = Symbol('LOGGER');
export const CLOCK = Symbol('CLOCK');
export const RATE_LIMIT_RULES = Symbol('RATE_LIMIT_RULES');
export const CRM_CLIENT = Symbol('CRM_CLIENT');
export const STORE = Symbol('STORE');
export const MAILER = Symbol('MAILER');
export const CONTENT_CATALOG = Symbol('CONTENT_CATALOG');

export type Clock = () => Date;
