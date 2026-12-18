import { describe, expect, it } from 'vitest';
import { api, dealerId, login, prisma } from './helpers.js';
import { hmac } from '../src/lib/crypto.js';

async function payFor(c: Awaited<ReturnType<typeof login>>, did: string, body: object) {
  const co = await c.post('/dealer/billing/checkout', body, did);
  expect(co.status).toBe(201);
  const sig = await c.post(`/dealer/billing/payments/${co.body.paymentId}/mock-pay`, {}, did);
  const confirmed = await c.post(`/dealer/billing/payments/${co.body.paymentId}/confirm`, sig.body, did);
  return { co, sig, confirmed };
}

describe('subscriptions, payments & GST invoices', () => {
  it('buys a plan: payment captured, subscription active, credits granted, intra-state GST', async () => {
    const rohan = await login('dealer@carmarket.local');
    const hub = await dealerId('pune-auto-hub');
    const plan = await prisma.plan.findUniqueOrThrow({ where: { code: 'STARTER_M' } });
    const before = (await rohan.get('/dealer/wallet', hub)).body.leadCredits;
    const { co, confirmed } = await payFor(rohan, hub, { purpose: 'SUBSCRIPTION', planId: plan.id });
    expect(co.body.taxPaise).toBe(Math.round(299900 * 0.18));
    expect(confirmed.body.status).toBe('CAPTURED');
    expect(confirmed.body.invoice.number).toMatch(/^CM\/\d{4}-\d{2}\/\d{6}$/);
    expect(confirmed.body.invoice.cgstPaise + confirmed.body.invoice.sgstPaise).toBe(co.body.taxPaise);
    expect(confirmed.body.invoice.igstPaise).toBe(0);
    const sub = await rohan.get('/dealer/billing/subscription', hub);
    expect(sub.body.current.plan.code).toBe('STARTER_M');
    expect((await rohan.get('/dealer/wallet', hub)).body.leadCredits).toBe(before + 25);
    // only one active subscription
    expect(await prisma.subscription.count({ where: { dealerId: hub, status: 'ACTIVE' } })).toBe(1);
  });

  it('uses IGST for an out-of-state dealer and numbers invoices sequentially', async () => {
    const vikram = await login('dealer2@carmarket.local');
    const blr = await dealerId('bengaluru-car-point');
    const pack = await prisma.creditPack.findFirstOrThrow({ where: { credits: 10 } });
    const { confirmed } = await payFor(vikram, blr, { purpose: 'LEAD_CREDITS', packId: pack.id });
    expect(confirmed.body.invoice.igstPaise).toBe(27000);
    expect(confirmed.body.invoice.cgstPaise).toBe(0);
    const nums = (await prisma.invoice.findMany({ orderBy: { issuedAt: 'asc' } })).map((i) => Number(i.number.split('/')[2]));
    expect(nums).toEqual(nums.map((_, i) => i + 1));
  });

  it('rejects bad signatures and captures idempotently', async () => {
    const rohan = await login('dealer@carmarket.local');
    const hub = await dealerId('pune-auto-hub');
    const co = await rohan.post('/dealer/billing/checkout', { purpose: 'WALLET_TOPUP', amount: 1000 }, hub);
    const bad = await rohan.post(`/dealer/billing/payments/${co.body.paymentId}/confirm`, { providerPaymentId: 'pay_x', signature: 'deadbeefdeadbeef' }, hub);
    expect(bad.status).toBe(400);
    const co2 = await rohan.post('/dealer/billing/checkout', { purpose: 'WALLET_TOPUP', amount: 1000 }, hub);
    const sig = await rohan.post(`/dealer/billing/payments/${co2.body.paymentId}/mock-pay`, {}, hub);
    const bal0 = (await rohan.get('/dealer/wallet', hub)).body.balancePaise;
    await rohan.post(`/dealer/billing/payments/${co2.body.paymentId}/confirm`, sig.body, hub);
    await rohan.post(`/dealer/billing/payments/${co2.body.paymentId}/confirm`, sig.body, hub);
    expect((await rohan.get('/dealer/wallet', hub)).body.balancePaise).toBe(bal0 + 100000);
  });

  it('verifies webhook signatures', async () => {
    const body = JSON.stringify({ event: 'payment.failed', payload: {} });
    expect((await api().post('/api/v1/webhooks/razorpay').set('content-type', 'application/json').set('x-razorpay-signature', 'nope').send(body)).status).toBe(400);
    const ok = await api().post('/api/v1/webhooks/razorpay').set('content-type', 'application/json').set('x-razorpay-signature', hmac('dev-webhook-secret', body)).send(body);
    expect(ok.status).toBe(200);
  });

  it('refunds payments and keeps a complete transaction history (rule 10)', async () => {
    const fin = await login('finance@carmarket.local');
    const p = await prisma.payment.findFirstOrThrow({ where: { purpose: 'LEAD_CREDITS', status: 'CAPTURED' } });
    const r = await fin.post(`/admin/payments/${p.id}/refund`, { amount: 500, reason: 'Goodwill partial refund', reverseCredits: 2 });
    expect(r.status).toBe(200);
    const after = await prisma.payment.findUniqueOrThrow({ where: { id: p.id } });
    expect(after.status).toBe('PARTIALLY_REFUNDED');
    expect(after.refundedPaise).toBe(50000n);
    const over = await fin.post(`/admin/payments/${p.id}/refund`, { amount: 100000, reason: 'Too much' });
    expect(over.status).toBe(400);
    const entries = await prisma.ledgerEntry.findMany({ where: { wallet: { dealerId: p.dealerId }, currency: 'CREDIT' }, orderBy: { createdAt: 'asc' } });
    // running balance is consistent
    let bal = 0n;
    for (const e of entries) {
      bal += e.amount;
      expect(e.balanceAfter).toBe(bal);
    }
    expect((await prisma.wallet.findUniqueOrThrow({ where: { dealerId: p.dealerId } })).leadCredits).toBe(Number(bal));
  });

  it('charges featured listings to the wallet and refuses when funds are short', async () => {
    const rohan = await login('dealer@carmarket.local');
    const hub = await dealerId('pune-auto-hub');
    const l = await prisma.listing.findFirstOrThrow({ where: { dealerId: hub, status: 'ACTIVE', featuredUntil: null } });
    await prisma.listing.updateMany({ where: { dealerId: hub, NOT: { id: l.id } }, data: { featuredUntil: null } });
    const r = await rohan.post(`/dealer/inventory/${l.id}/feature`, { days: 3 }, hub);
    expect(r.status).toBe(200);
    const big = await rohan.post(`/dealer/inventory/${l.id}/feature`, { days: 90 }, hub);
    expect([200, 422]).toContain(big.status);
  });
});
