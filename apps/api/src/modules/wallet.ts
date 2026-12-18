import { z } from 'zod';
import type { LedgerCurrency } from '@prisma/client';
import { prisma, type Tx } from '../lib/prisma.js';
import { moduleRouter, pageQuery, paginate, paged } from '../lib/route.js';
import { unprocessable } from '../lib/errors.js';

const r = moduleRouter('/dealer/wallet', 'Dealer billing');
export default r;

export interface LedgerInput {
  currency: LedgerCurrency;
  amount: bigint; // positive amount; sign is applied by credit/debit
  type: string;
  referenceType?: string;
  referenceId?: string;
  description?: string;
  actorId?: string | null;
}

/** Lock (or create) the wallet row for update inside a transaction. */
async function lockWallet(tx: Tx, dealerId: string) {
  await tx.wallet.upsert({ where: { dealerId }, update: {}, create: { dealerId } });
  const rows = await tx.$queryRaw<Array<{ id: string; balance_paise: bigint; lead_credits: number }>>`
    SELECT id, balance_paise, lead_credits FROM marketplace.wallets WHERE dealer_id = ${dealerId}::uuid FOR UPDATE`;
  return rows[0]!;
}

async function post(tx: Tx, dealerId: string, input: LedgerInput, sign: 1n | -1n) {
  if (input.amount <= 0n) throw unprocessable('Ledger amount must be positive');
  const w = await lockWallet(tx, dealerId);
  const delta = input.amount * sign;
  const current = input.currency === 'INR' ? BigInt(w.balance_paise) : BigInt(w.lead_credits);
  const after = current + delta;
  if (after < 0n) {
    throw unprocessable(input.currency === 'INR' ? 'Insufficient wallet balance' : 'Insufficient lead credits', 'INSUFFICIENT_FUNDS');
  }
  await tx.wallet.update({
    where: { id: w.id },
    data: input.currency === 'INR' ? { balancePaise: after, version: { increment: 1 } } : { leadCredits: Number(after), version: { increment: 1 } },
  });
  return tx.ledgerEntry.create({
    data: {
      walletId: w.id,
      currency: input.currency,
      amount: delta,
      balanceAfter: after,
      type: input.type,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      description: input.description,
      actorId: input.actorId ?? null,
    },
  });
}

export const creditWallet = (tx: Tx, dealerId: string, input: LedgerInput) => post(tx, dealerId, input, 1n);
export const debitWallet = (tx: Tx, dealerId: string, input: LedgerInput) => post(tx, dealerId, input, -1n);

export async function walletSummary(dealerId: string) {
  const w = await prisma.wallet.upsert({ where: { dealerId }, update: {}, create: { dealerId } });
  return { balancePaise: w.balancePaise, leadCredits: w.leadCredits, updatedAt: w.updatedAt };
}

r.get('/', { summary: 'Wallet balance and lead credits', dealer: 'billing.manage' }, ({ dealer }) => walletSummary(dealer.dealerId));

r.get(
  '/ledger',
  { summary: 'Wallet ledger (immutable transaction history)', dealer: 'billing.manage', query: pageQuery.extend({ currency: z.enum(['INR', 'CREDIT']).optional() }) },
  async ({ dealer, query }) => {
    const wallet = await prisma.wallet.upsert({ where: { dealerId: dealer.dealerId }, update: {}, create: { dealerId: dealer.dealerId } });
    const where = { walletId: wallet.id, ...(query.currency ? { currency: query.currency } : {}) };
    const [items, total] = await Promise.all([
      prisma.ledgerEntry.findMany({ where, orderBy: { createdAt: 'desc' }, ...paginate(query) }),
      prisma.ledgerEntry.count({ where }),
    ]);
    return paged(items, total, query);
  },
);
