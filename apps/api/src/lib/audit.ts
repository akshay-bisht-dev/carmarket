import type { Prisma } from '@prisma/client';
import { prisma, type Db } from './prisma.js';
import { logger } from './logger.js';

export interface AuditInput {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string;
  userAgent?: string;
}

const SENSITIVE = /password|secret|token|hash|registrationNumber|vin|otp/i;

function scrub(v: unknown): Prisma.InputJsonValue | undefined {
  if (v === undefined || v === null) return undefined;
  return JSON.parse(
    JSON.stringify(v, (k, val) => (SENSITIVE.test(k) ? '[redacted]' : typeof val === 'bigint' ? Number(val) : val)),
  );
}

/** Append an entry to the immutable audit log. Pass a transaction client to make it atomic with the change. */
export async function audit(input: AuditInput, db: Db = prisma) {
  try {
    await db.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        before: scrub(input.before),
        after: scrub(input.after),
        ip: input.ip,
        userAgent: input.userAgent?.slice(0, 300),
      },
    });
  } catch (err) {
    if (db !== prisma) throw err; // inside a transaction the caller decides
    logger.error({ err, action: input.action }, 'audit write failed');
  }
}
