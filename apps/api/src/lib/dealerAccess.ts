import type { DealerMemberRole, DealerStatus } from '@prisma/client';
import { prisma } from './prisma.js';
import { badRequest, forbidden } from './errors.js';

/** Permissions a dealer staff member can hold. OWNER and MANAGER implicitly hold all of them. */
export const DEALER_PERMISSIONS = [
  'profile.write',
  'branches.manage',
  'staff.manage',
  'inventory.read',
  'inventory.write',
  'leads.read',
  'leads.write',
  'offers.write',
  'billing.manage',
  'reviews.reply',
] as const;
export type DealerPermission = (typeof DEALER_PERMISSIONS)[number];

export const DEFAULT_SALES_PERMISSIONS: DealerPermission[] = ['inventory.read', 'leads.read', 'leads.write'];

export interface DealerCtx {
  dealerId: string;
  status: DealerStatus;
  role: DealerMemberRole;
  branchId: string | null;
  permissions: Set<string>;
}

export async function resolveDealerCtx(userId: string, dealerId: string | undefined, required?: string): Promise<DealerCtx> {
  if (!dealerId) throw badRequest('Select a dealership (x-dealer-id header)');
  const m = await prisma.dealerMember.findUnique({
    where: { dealerId_userId: { dealerId, userId } },
    include: { dealer: { select: { status: true } } },
  });
  if (!m || !m.isActive) throw forbidden('You are not a member of this dealership');
  if (m.dealer.status === 'SUSPENDED') throw forbidden('This dealership is suspended', 'DEALER_SUSPENDED');
  const perms =
    m.role === 'SALES'
      ? new Set<string>(m.permissions.length ? m.permissions : DEFAULT_SALES_PERMISSIONS)
      : new Set<string>(DEALER_PERMISSIONS);
  if (required && !perms.has(required)) throw forbidden(`Missing dealership permission: ${required}`);
  return { dealerId, status: m.dealer.status, role: m.role, branchId: m.branchId, permissions: perms };
}

export function requireVerifiedDealer(ctx: DealerCtx) {
  if (ctx.status !== 'VERIFIED')
    throw forbidden('Your dealership must be verified before you can do this', 'DEALER_NOT_VERIFIED');
}
