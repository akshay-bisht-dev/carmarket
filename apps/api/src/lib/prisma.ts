import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Prisma } from '@prisma/client';

// Money is stored as BIGINT paise. Car prices stay well under Number.MAX_SAFE_INTEGER,
// so JSON serialises BigInt as a plain number.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(BigInt.prototype as any).toJSON = function () {
  return Number(this);
};

/**
 * Prisma 7 talks to PostgreSQL through the `pg` driver adapter. DATABASE_URL keeps the Prisma-style
 * `?schema=` parameter; it becomes the adapter's default schema (models and raw SQL are schema-qualified anyway).
 */
export function createPrismaClient(url = process.env.DATABASE_URL, options: Omit<Prisma.PrismaClientOptions, 'adapter'> = {}) {
  if (!url) throw new Error('DATABASE_URL is not set');
  const parsed = new URL(url);
  const schema = parsed.searchParams.get('schema') ?? undefined;
  parsed.searchParams.delete('schema');
  const max = Number(parsed.searchParams.get('connection_limit') ?? process.env.DATABASE_POOL_MAX ?? 10);
  parsed.searchParams.delete('connection_limit');
  const adapter = new PrismaPg({ connectionString: parsed.toString(), max }, schema ? { schema } : undefined);
  // Blind-index hashes never leave the API: they are omitted from every query unless selected explicitly.
  return new PrismaClient({ ...options, adapter, omit: { listing: { registrationHash: true, vinHash: true } } });
}

type AppPrismaClient = ReturnType<typeof createPrismaClient>;
const globalForPrisma = globalThis as unknown as { prisma?: AppPrismaClient };
export const prisma = globalForPrisma.prisma ?? createPrismaClient(process.env.DATABASE_URL, { log: ['warn', 'error'] });
globalForPrisma.prisma = prisma;

export type Tx = Parameters<Parameters<AppPrismaClient['$transaction']>[0]>[0];
export type Db = AppPrismaClient | Tx;
export { Prisma };

/** A listing row as the API reads it: the blind-index hash columns are omitted globally. */
export type StoredListing = Omit<import('@prisma/client').Listing, 'registrationHash' | 'vinHash'>;
