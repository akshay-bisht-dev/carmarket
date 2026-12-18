import { PrismaClient, Prisma } from '@prisma/client';

// Money is stored as BIGINT paise. Car prices stay well under Number.MAX_SAFE_INTEGER,
// so JSON serialises BigInt as a plain number.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(BigInt.prototype as any).toJSON = function () {
  return Number(this);
};

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = globalForPrisma.prisma ?? new PrismaClient({ log: ['warn', 'error'] });
globalForPrisma.prisma = prisma;

export type Tx = Prisma.TransactionClient;
export type Db = PrismaClient | Tx;
export { Prisma };
