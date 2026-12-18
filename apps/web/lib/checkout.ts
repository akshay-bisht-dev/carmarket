'use client';

import { api } from './api';

declare global {
  interface Window {
    Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: unknown) => void) => void };
  }
}

interface Checkout { paymentId: string; checkout: { provider: 'mock' | 'razorpay'; key?: string; orderId: string; amount: number; currency: string; name?: string } ; description: string }

function loadRazorpay() {
  return new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load the payment gateway'));
    document.body.appendChild(s);
  });
}

/** Start a dealer purchase and complete it with the configured gateway. Resolves when the payment is captured. */
export async function pay(body: Record<string, unknown>, prefill: { name?: string; email?: string; contact?: string } = {}) {
  const c = await api<Checkout>('/dealer/billing/checkout', { method: 'POST', body, dealer: true });
  if (c.checkout.provider === 'mock') {
    // Development gateway: the API signs a simulated success; production uses Razorpay below.
    if (!confirm(`Test payment: ${c.description} — ₹${(c.checkout.amount / 100).toLocaleString('en-IN')} incl. GST. Simulate a successful payment?`)) throw new Error('Payment cancelled');
    const sig = await api<{ providerPaymentId: string; signature: string }>(`/dealer/billing/payments/${c.paymentId}/mock-pay`, { method: 'POST', dealer: true });
    return api(`/dealer/billing/payments/${c.paymentId}/confirm`, { method: 'POST', body: sig, dealer: true });
  }
  await loadRazorpay();
  return new Promise((resolve, reject) => {
    const rz = new window.Razorpay!({
      key: c.checkout.key,
      order_id: c.checkout.orderId,
      amount: c.checkout.amount,
      currency: c.checkout.currency,
      name: c.checkout.name ?? 'CarMarket',
      description: c.description,
      prefill,
      handler: (r: { razorpay_payment_id: string; razorpay_signature: string }) =>
        api(`/dealer/billing/payments/${c.paymentId}/confirm`, { method: 'POST', dealer: true, body: { providerPaymentId: r.razorpay_payment_id, signature: r.razorpay_signature } }).then(resolve, reject),
      modal: { ondismiss: () => reject(new Error('Payment cancelled')) },
    });
    rz.on('payment.failed', () => reject(new Error('Payment failed')));
    rz.open();
  });
}
