import { PrismaClient } from '@prisma/client';

import { createInMemoryStore } from '../../src/members/in-memory-store.js';
import { createPrismaStore } from '../../src/members/prisma-store.js';
import type { Store } from '../../src/members/store.js';

export type StoreKind = 'memory' | 'postgres';

const hasDatabase = Boolean(process.env.DATABASE_URL);

// In CI the Postgres suites must run; silently skipping them would hide a broken pipeline.
if (process.env.CI && !hasDatabase) {
  throw new Error('DATABASE_URL must be set in CI so the Postgres-backed tests run.');
}

/** Every suite that touches storage runs once per store, so both implementations are proven. */
export const STORE_KINDS: StoreKind[] = hasDatabase ? ['memory', 'postgres'] : ['memory'];

let prisma: PrismaClient | undefined;

export async function freshStore(kind: StoreKind): Promise<Store> {
  if (kind === 'memory') return createInMemoryStore();

  prisma ??= new PrismaClient();
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE password_reset_tokens, sessions, members RESTART IDENTITY CASCADE',
  );
  // The shared client is disconnected once, by disconnectStores, not per test.
  return { ...createPrismaStore(prisma), close: () => Promise.resolve() };
}

export async function disconnectStores(): Promise<void> {
  await prisma?.$disconnect();
  prisma = undefined;
}
