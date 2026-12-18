import { z } from 'zod';
import type { BillingInterval, Payment, PaymentPurpose } from '@prisma/client';
import { prisma, type Tx } from '../lib/prisma.js';
import { env, isProd } from '../config/env.js';
import { moduleRouter, idParams, pageQuery, paginate, paged, zRupees } from '../lib/route.js';
import { badRequest, conflict, notFound, unprocessable } from '../lib/errors.js';
import { hmac, randomToken, safeEqual } from '../lib/crypto.js';
import { getSetting } from '../lib/settings.js';
import { audit } from '../lib/audit.js';
import { addMonths, financialYear, formatInr, rupeesToPaise } from '../lib/util.js';
import { logger } from '../lib/logger.js';
import { creditWallet, debitWallet } from './wallet.js';
import { notify } from './notifications.js';

export const plansPublic = moduleRouter('/plans', 'Plans');
export const dealerBilling = moduleRouter('/dealer/billing', 'Dealer billing');
export const webhooks = moduleRouter('/webhooks', 'Webhooks');

// ─────────────── Payment provider abstraction ───────────────

interface ProviderOrder { orderId: string; checkout: Record<string, unknown> }
interface PaymentProvider {
  name: string;
  createOrder(amountPaise: bigint, receipt: string, notes: Record<string, string>): Promise<ProviderOrder>;
  verifyPayment(orderId: string, paymentId: string, signature: string): boolean;
  refund(providerPaymentId: string, amountPaise: bigint): Promise<{ id: string }>;
}

const MOCK_SECRET = 'mock-provider-secret';

const mockProvider: PaymentProvider = {
  name: 'mock',
  async createOrder(amountPaise) {
    const orderId = `order_mock_${randomToken(10)}`;
    return { orderId, checkout: { provider: 'mock', orderId, amount: Number(amountPaise), currency: 'INR' } };
  },
  verifyPayment: (orderId, paymentId, signature) => safeEqual(signature, hmac(MOCK_SECRET, `${orderId}|${paymentId}`)),
  async refund() {
    return { id: `rfnd_mock_${randomToken(8)}` };
  },
};

const razorpay: PaymentProvider = {
  name: 'razorpay',
  async createOrder(amountPaise, receipt, notes) {
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { authorization: `Basic ${Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64')}`, 'content-type': 'application/json' },
      body: JSON.stringify({ amount: Number(amountPaise), currency: 'INR', receipt, notes }),
    });
    if (!res.ok) throw unprocessable(`Payment gateway error (${res.status})`, 'GATEWAY_ERROR');
    const o = (await res.json()) as { id: string };
    return { orderId: o.id, checkout: { provider: 'razorpay', key: env.RAZORPAY_KEY_ID, orderId: o.id, amount: Number(amountPaise), currency: 'INR', name: 'CarMarket' } };
  },
  verifyPayment: (orderId, paymentId, signature) => safeEqual(signature, hmac(env.RAZORPAY_KEY_SECRET ?? '', `${orderId}|${paymentId}`)),
  async refund(providerPaymentId, amountPaise) {
    const res = await fetch(`https://api.razorpay.com/v1/payments/${providerPaymentId}/refund`, {
      method: 'POST',
      headers: { authorization: `Basic ${Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64')}`, 'content-type': 'application/json' },
      body: JSON.stringify({ amount: Number(amountPaise) }),
    });
    if (!res.ok) throw unprocessable(`Refund failed at gateway (${res.status})`, 'GATEWAY_ERROR');
    return (await res.json()) as { id: string };
  },
};

export const provider = () => (env.PAYMENT_PROVIDER === 'razorpay' ? razorpay : mockProvider);

// ─────────────── Plans & subscriptions ───────────────

const INTERVAL_MONTHS: Record<BillingInterval, number> = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 };

plansPublic.get('/', { summary: 'Dealer plans and lead-credit packs' }, async () => ({
  plans: await prisma.plan.findMany({ where: { isActive: true }, orderBy: [{ tier: 'asc' }, { pricePaise: 'asc' }] }),
  creditPacks: await prisma.creditPack.findMany({ where: { isActive: true }, orderBy: { credits: 'asc' } }),
  gstRatePercent: await getSetting('payments.gstRatePercent'),
}));

/** Every new dealership starts on the free plan. */
export async function startFreePlan(dealerId: string, db: Tx | typeof prisma = prisma) {
  const free = await db.plan.findFirst({ where: { tier: 0, isActive: true }, orderBy: { createdAt: 'asc' } });
  if (!free) return null;
  const now = new Date();
  const sub = await db.subscription.create({
    data: { dealerId, planId: free.id, status: 'ACTIVE', currentPeriodStart: now, currentPeriodEnd: addMonths(now, INTERVAL_MONTHS[free.interval]) },
  });
  if (free.leadCreditsPerCycle > 0) {
    const run = (tx: Tx) => creditWallet(tx, dealerId, { currency: 'CREDIT', amount: BigInt(free.leadCreditsPerCycle), type: 'PLAN_CREDITS', referenceType: 'Subscription', referenceId: sub.id, description: `${free.name} plan credits` });
    if ('$transaction' in db) await db.$transaction(run);
    else await run(db);
  }
  return sub;
}

dealerBilling.get('/subscription', { summary: 'Current subscription and history', dealer: 'billing.manage' }, async ({ dealer }) => ({
  current: await prisma.subscription.findFirst({ where: { dealerId: dealer.dealerId, status: { in: ['ACTIVE', 'PAST_DUE', 'PENDING_PAYMENT'] } }, include: { plan: true }, orderBy: { createdAt: 'desc' } }),
  history: await prisma.subscription.findMany({ where: { dealerId: dealer.dealerId }, include: { plan: true }, orderBy: { createdAt: 'desc' }, take: 24 }),
}));

dealerBilling.post('/subscription/cancel', { summary: 'Turn off auto-renewal (plan stays active until period end)', dealer: 'billing.manage' }, async ({ dealer, me }) => {
  const sub = await prisma.subscription.findFirst({ where: { dealerId: dealer.dealerId, status: 'ACTIVE' } });
  if (!sub) throw notFound('Active subscription');
  const updated = await prisma.subscription.update({ where: { id: sub.id }, data: { autoRenew: false, cancelledAt: new Date() } });
  await audit({ actorId: me.id, action: 'subscription.cancel', entityType: 'Subscription', entityId: sub.id });
  return updated;
});

// ─────────────── Checkout ───────────────

async function taxFor(amountPaise: bigint) {
  const rate = await getSetting('payments.gstRatePercent');
  return (amountPaise * BigInt(Math.round(rate * 100))) / 10_000n;
}

dealerBilling.post(
  '/checkout',
  {
    summary: 'Start a payment for a plan, lead credits or wallet top-up',
    dealer: 'billing.manage',
    status: 201,
    body: z.discriminatedUnion('purpose', [
      z.object({ purpose: z.literal('SUBSCRIPTION'), planId: z.uuid() }),
      z.object({ purpose: z.literal('LEAD_CREDITS'), packId: z.uuid() }),
      z.object({ purpose: z.literal('WALLET_TOPUP'), amount: zRupees.min(500) }),
    ]),
  },
  async ({ dealer, body, me }) => {
    const d = await prisma.dealer.findUniqueOrThrow({ where: { id: dealer.dealerId } });
    if (d.status === 'SUSPENDED') throw unprocessable('Suspended dealerships cannot make purchases');
    let amount: bigint;
    let description: string;
    const metadata: Record<string, string> = {};
    let subscriptionId: string | undefined;

    if (body.purpose === 'SUBSCRIPTION') {
      const plan = await prisma.plan.findFirst({ where: { id: body.planId, isActive: true } });
      if (!plan) throw notFound('Plan');
      if (plan.pricePaise === 0n) throw badRequest('The free plan does not need a payment');
      amount = plan.pricePaise;
      description = `${plan.name} plan (${plan.interval.toLowerCase()})`;
      const sub = await prisma.subscription.create({
        data: { dealerId: d.id, planId: plan.id, status: 'PENDING_PAYMENT', currentPeriodStart: new Date(), currentPeriodEnd: new Date() },
      });
      subscriptionId = sub.id;
      metadata.planId = plan.id;
    } else if (body.purpose === 'LEAD_CREDITS') {
      const pack = await prisma.creditPack.findFirst({ where: { id: body.packId, isActive: true } });
      if (!pack) throw notFound('Credit pack');
      amount = pack.pricePaise;
      description = `${pack.name} — ${pack.credits} lead credits`;
      metadata.packId = pack.id;
      metadata.credits = String(pack.credits);
    } else {
      amount = rupeesToPaise(body.amount);
      description = `Wallet top-up ${formatInr(amount)}`;
    }
    const tax = await taxFor(amount);
    const total = amount + tax;
    const order = await provider().createOrder(total, `cm_${Date.now()}`, { dealerId: d.id, purpose: body.purpose });
    const payment = await prisma.payment.create({
      data: {
        dealerId: d.id,
        subscriptionId,
        purpose: body.purpose as PaymentPurpose,
        provider: provider().name,
        providerOrderId: order.orderId,
        amountPaise: amount,
        taxPaise: tax,
        totalPaise: total,
        metadata: { ...metadata, description },
        createdById: me.id,
      },
    });
    return { paymentId: payment.id, description, amountPaise: amount, taxPaise: tax, totalPaise: total, checkout: order.checkout };
  },
);

dealerBilling.post(
  '/payments/:id/confirm',
  {
    summary: 'Confirm a payment with the gateway signature (client-side callback)',
    dealer: 'billing.manage',
    params: idParams,
    body: z.object({ providerPaymentId: z.string().min(3), signature: z.string().min(10) }),
  },
  async ({ dealer, params, body }) => {
    const p = await prisma.payment.findFirst({ where: { id: params.id, dealerId: dealer.dealerId } });
    if (!p) throw notFound('Payment');
    if (!provider().verifyPayment(p.providerOrderId, body.providerPaymentId, body.signature)) {
      await prisma.payment.update({ where: { id: p.id }, data: { status: 'FAILED', failureReason: 'Signature verification failed' } });
      throw badRequest('Payment verification failed');
    }
    return capturePayment(p.providerOrderId, body.providerPaymentId);
  },
);

if (!isProd) {
  dealerBilling.post('/payments/:id/mock-pay', { summary: '[dev only] Simulate a successful payment with the mock gateway', dealer: 'billing.manage', params: idParams }, async ({ dealer, params }) => {
    const p = await prisma.payment.findFirst({ where: { id: params.id, dealerId: dealer.dealerId, provider: 'mock' } });
    if (!p) throw notFound('Payment');
    const providerPaymentId = `pay_mock_${randomToken(8)}`;
    return { providerPaymentId, signature: hmac(MOCK_SECRET, `${p.providerOrderId}|${providerPaymentId}`) };
  });
}

/** Idempotent capture + fulfilment + GST invoice. Called from client confirmation and webhooks. */
export async function capturePayment(providerOrderId: string, providerPaymentId: string) {
  const result = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM marketplace.payments WHERE provider_order_id = ${providerOrderId} FOR UPDATE`;
    if (!rows.length) throw notFound('Payment');
    const p = await tx.payment.findUniqueOrThrow({ where: { id: rows[0]!.id }, include: { dealer: true } });
    if (p.status === 'CAPTURED' || p.status === 'REFUNDED' || p.status === 'PARTIALLY_REFUNDED') return { payment: p, fresh: false };
    const captured = await tx.payment.update({ where: { id: p.id }, data: { status: 'CAPTURED', providerPaymentId, capturedAt: new Date(), failureReason: null } });
    await fulfil(tx, captured);
    await issueInvoice(tx, captured, p.dealer);
    return { payment: captured, fresh: true };
  });
  if (result.fresh) {
    await audit({ action: 'payment.captured', entityType: 'Payment', entityId: result.payment.id, after: { total: result.payment.totalPaise, purpose: result.payment.purpose } });
    const owners = await prisma.dealerMember.findMany({ where: { dealerId: result.payment.dealerId, role: 'OWNER' } });
    for (const o of owners) await notify(o.userId, { template: 'payment.captured', title: 'Payment received', body: `${formatInr(result.payment.totalPaise)} received. Your invoice is ready.`, data: { url: '/dealer/billing' }, channels: ['EMAIL'] });
  }
  return prisma.payment.findUniqueOrThrow({ where: { id: result.payment.id }, include: { invoice: true } });
}

async function fulfil(tx: Tx, p: Payment) {
  const meta = p.metadata as Record<string, string>;
  if (p.purpose === 'SUBSCRIPTION' && p.subscriptionId) {
    const sub = await tx.subscription.findUniqueOrThrow({ where: { id: p.subscriptionId }, include: { plan: true } });
    const now = new Date();
    // Upgrades take effect immediately; the previous plan ends now.
    await tx.subscription.updateMany({ where: { dealerId: p.dealerId, status: { in: ['ACTIVE', 'PAST_DUE'] }, id: { not: sub.id } }, data: { status: 'EXPIRED', currentPeriodEnd: now } });
    await tx.subscription.update({ where: { id: sub.id }, data: { status: 'ACTIVE', currentPeriodStart: now, currentPeriodEnd: addMonths(now, INTERVAL_MONTHS[sub.plan.interval]) } });
    if (sub.plan.leadCreditsPerCycle > 0)
      await creditWallet(tx, p.dealerId, { currency: 'CREDIT', amount: BigInt(sub.plan.leadCreditsPerCycle), type: 'PLAN_CREDITS', referenceType: 'Payment', referenceId: p.id, description: `${sub.plan.name} plan credits` });
  } else if (p.purpose === 'LEAD_CREDITS') {
    await creditWallet(tx, p.dealerId, { currency: 'CREDIT', amount: BigInt(meta.credits ?? '0'), type: 'CREDIT_PURCHASE', referenceType: 'Payment', referenceId: p.id, description: meta.description });
  } else if (p.purpose === 'WALLET_TOPUP') {
    await creditWallet(tx, p.dealerId, { currency: 'INR', amount: p.amountPaise, type: 'TOPUP', referenceType: 'Payment', referenceId: p.id, description: 'Wallet top-up' });
  }
}

/** GST tax invoice: CGST+SGST for intra-state supply, IGST for inter-state. Sequential numbering per financial year. */
async function issueInvoice(tx: Tx, p: Payment, dealer: { legalName: string; gstin: string | null; stateCode: string }) {
  const fy = financialYear();
  await tx.invoiceSequence.upsert({ where: { financialYear: fy }, update: {}, create: { financialYear: fy } });
  const seq = await tx.invoiceSequence.update({ where: { financialYear: fy }, data: { lastNumber: { increment: 1 } } });
  const intra = dealer.stateCode === env.COMPANY_STATE_CODE;
  const half = p.taxPaise / 2n;
  return tx.invoice.create({
    data: {
      number: `CM/${fy}/${String(seq.lastNumber).padStart(6, '0')}`,
      paymentId: p.id,
      dealerId: p.dealerId,
      billedName: dealer.legalName,
      billedGstin: dealer.gstin,
      placeOfSupply: dealer.stateCode,
      lines: [{ description: (p.metadata as Record<string, string>).description ?? p.purpose, quantity: 1, unitPaise: Number(p.amountPaise), amountPaise: Number(p.amountPaise) }],
      taxablePaise: p.amountPaise,
      cgstPaise: intra ? half : 0n,
      sgstPaise: intra ? p.taxPaise - half : 0n,
      igstPaise: intra ? 0n : p.taxPaise,
      totalPaise: p.totalPaise,
    },
  });
}

dealerBilling.get('/payments', { summary: 'Payment history', dealer: 'billing.manage', query: pageQuery }, async ({ dealer, query }) => {
  const where = { dealerId: dealer.dealerId };
  const [items, total] = await Promise.all([
    prisma.payment.findMany({ where, orderBy: { createdAt: 'desc' }, ...paginate(query), include: { invoice: { select: { id: true, number: true } }, refunds: true } }),
    prisma.payment.count({ where }),
  ]);
  return paged(items, total, query);
});

dealerBilling.get('/invoices', { summary: 'GST invoices', dealer: 'billing.manage' }, ({ dealer }) => prisma.invoice.findMany({ where: { dealerId: dealer.dealerId }, orderBy: { issuedAt: 'desc' } }));

dealerBilling.get('/invoices/:id/html', { summary: 'Printable GST invoice', dealer: 'billing.manage', params: idParams }, async ({ dealer, params, res }) => {
  const inv = await prisma.invoice.findFirst({ where: { id: params.id, dealerId: dealer.dealerId } });
  if (!inv) throw notFound('Invoice');
  res.type('html').send(renderInvoice(inv));
});

export function renderInvoice(inv: Awaited<ReturnType<typeof prisma.invoice.findFirstOrThrow>>) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const lines = inv.lines as Array<{ description: string; quantity: number; amountPaise: number }>;
  const row = (label: string, v: bigint) => (v > 0n ? `<tr><td colspan="2">${label}</td><td class="r">${formatInr(v)}</td></tr>` : '');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${esc(inv.number)}</title>
<style>body{font:14px system-ui,sans-serif;max-width:760px;margin:32px auto;color:#111}table{width:100%;border-collapse:collapse}td,th{padding:8px;border-bottom:1px solid #ddd;text-align:left}.r{text-align:right}h1{font-size:20px}.muted{color:#555}</style></head><body>
<h1>Tax Invoice</h1>
<p><strong>${esc(env.COMPANY_LEGAL_NAME)}</strong><br><span class="muted">${esc(env.COMPANY_ADDRESS)}<br>GSTIN: ${esc(env.COMPANY_GSTIN)}</span></p>
<p>Invoice no: <strong>${esc(inv.number)}</strong><br>Date: ${inv.issuedAt.toLocaleDateString('en-IN')}<br>Place of supply: ${esc(inv.placeOfSupply)}<br>SAC: ${esc(inv.sacCode)}</p>
<p>Billed to: <strong>${esc(inv.billedName)}</strong>${inv.billedGstin ? `<br>GSTIN: ${esc(inv.billedGstin)}` : ''}</p>
<table><thead><tr><th>Description</th><th>Qty</th><th class="r">Amount</th></tr></thead><tbody>
${lines.map((l) => `<tr><td>${esc(l.description)}</td><td>${l.quantity}</td><td class="r">${formatInr(l.amountPaise)}</td></tr>`).join('')}
<tr><td colspan="2"><strong>Taxable value</strong></td><td class="r">${formatInr(inv.taxablePaise)}</td></tr>
${row('CGST @ 9%', inv.cgstPaise)}${row('SGST @ 9%', inv.sgstPaise)}${row('IGST @ 18%', inv.igstPaise)}
<tr><td colspan="2"><strong>Total</strong></td><td class="r"><strong>${formatInr(inv.totalPaise)}</strong></td></tr></tbody></table>
<p class="muted">This is a computer-generated invoice.</p></body></html>`;
}

// ─────────────── Refunds (used by admin module) ───────────────

export async function refundPayment(paymentId: string, adminId: string, amountPaise: bigint, reason: string, reverse: { credits?: number; walletPaise?: bigint } = {}) {
  const p = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!p) throw notFound('Payment');
  if (p.status !== 'CAPTURED' && p.status !== 'PARTIALLY_REFUNDED') throw conflict('Only captured payments can be refunded');
  if (amountPaise <= 0n || p.refundedPaise + amountPaise > p.totalPaise) throw badRequest('Refund amount exceeds what was paid');
  const gw = await provider().refund(p.providerPaymentId!, amountPaise);
  const refund = await prisma.$transaction(async (tx) => {
    const r = await tx.refund.create({ data: { paymentId: p.id, amountPaise, reason, status: 'PROCESSED', providerRefundId: gw.id, createdById: adminId, processedAt: new Date() } });
    const refunded = p.refundedPaise + amountPaise;
    await tx.payment.update({ where: { id: p.id }, data: { refundedPaise: refunded, status: refunded === p.totalPaise ? 'REFUNDED' : 'PARTIALLY_REFUNDED' } });
    if (reverse.credits) await debitWallet(tx, p.dealerId, { currency: 'CREDIT', amount: BigInt(reverse.credits), type: 'REFUND_REVERSAL', referenceType: 'Refund', referenceId: r.id, description: 'Credits reversed on refund', actorId: adminId });
    if (reverse.walletPaise) await debitWallet(tx, p.dealerId, { currency: 'INR', amount: reverse.walletPaise, type: 'REFUND_REVERSAL', referenceType: 'Refund', referenceId: r.id, description: 'Wallet reversed on refund', actorId: adminId });
    if (p.purpose === 'SUBSCRIPTION' && refunded === p.totalPaise && p.subscriptionId) {
      await tx.subscription.update({ where: { id: p.subscriptionId }, data: { status: 'CANCELLED', cancelledAt: new Date(), currentPeriodEnd: new Date() } });
    }
    return r;
  });
  if (p.purpose === 'SUBSCRIPTION' && p.subscriptionId) {
    const active = await prisma.subscription.count({ where: { dealerId: p.dealerId, status: 'ACTIVE' } });
    if (!active) await startFreePlan(p.dealerId);
  }
  await audit({ actorId: adminId, action: 'payment.refund', entityType: 'Payment', entityId: p.id, after: { amountPaise, reason, reverse } });
  return refund;
}

// ─────────────── Renewals (worker) ───────────────

export async function processSubscriptionRenewals() {
  const now = new Date();
  const due = await prisma.subscription.findMany({ where: { status: 'ACTIVE', currentPeriodEnd: { lt: now } }, include: { plan: true }, take: 500 });
  for (const s of due) {
    if (s.plan.pricePaise === 0n && s.autoRenew) {
      // Free plan rolls over with fresh credits.
      await prisma.$transaction(async (tx) => {
        await tx.subscription.update({ where: { id: s.id }, data: { currentPeriodStart: now, currentPeriodEnd: addMonths(now, INTERVAL_MONTHS[s.plan.interval]) } });
        if (s.plan.leadCreditsPerCycle) await creditWallet(tx, s.dealerId, { currency: 'CREDIT', amount: BigInt(s.plan.leadCreditsPerCycle), type: 'PLAN_CREDITS', referenceType: 'Subscription', referenceId: s.id, description: 'Monthly free credits' });
      });
      continue;
    }
    await prisma.subscription.update({ where: { id: s.id }, data: { status: s.autoRenew ? 'PAST_DUE' : 'EXPIRED' } });
    const owners = await prisma.dealerMember.findMany({ where: { dealerId: s.dealerId, role: 'OWNER' } });
    for (const o of owners) await notify(o.userId, { template: 'subscription.renewal_due', title: `Renew your ${s.plan.name} plan`, body: 'Your plan period has ended. Renew within 7 days to keep receiving leads.', data: { url: '/dealer/billing' }, channels: ['EMAIL', 'SMS'] });
    if (!s.autoRenew) await startFreePlan(s.dealerId);
  }
  // Grace period over: fall back to the free plan.
  const lapsed = await prisma.subscription.findMany({ where: { status: 'PAST_DUE', currentPeriodEnd: { lt: new Date(now.getTime() - 7 * 86400_000) } } });
  for (const s of lapsed) {
    await prisma.subscription.update({ where: { id: s.id }, data: { status: 'EXPIRED' } });
    await startFreePlan(s.dealerId);
  }
  // Abandoned checkouts
  await prisma.subscription.updateMany({ where: { status: 'PENDING_PAYMENT', createdAt: { lt: new Date(now.getTime() - 86400_000) } }, data: { status: 'CANCELLED' } });
  return due.length + lapsed.length;
}

// ─────────────── Gateway webhooks ───────────────

webhooks.post('/razorpay', { summary: 'Razorpay webhook (HMAC-verified)' }, async ({ req }) => {
  const raw = (req as unknown as { rawBody?: Buffer }).rawBody;
  const sig = req.get('x-razorpay-signature') ?? '';
  if (!raw || !safeEqual(sig, hmac(env.RAZORPAY_WEBHOOK_SECRET, raw.toString('utf8')))) throw badRequest('Invalid signature');
  const event = req.body as { event: string; payload: { payment?: { entity: { id: string; order_id: string; error_description?: string } } } };
  const pay = event.payload.payment?.entity;
  if (event.event === 'payment.captured' && pay) await capturePayment(pay.order_id, pay.id);
  else if (event.event === 'payment.failed' && pay)
    await prisma.payment.updateMany({ where: { providerOrderId: pay.order_id, status: 'CREATED' }, data: { status: 'FAILED', failureReason: pay.error_description ?? 'Payment failed' } });
  else logger.info({ event: event.event }, 'unhandled razorpay webhook');
  return { ok: true };
});
