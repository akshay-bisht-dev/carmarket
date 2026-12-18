import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { moduleRouter } from '../lib/route.js';
import { randomToken } from '../lib/crypto.js';
import { getSetting } from '../lib/settings.js';
import { creditWallet } from './wallet.js';

/** Referral programme and first-party analytics. */
const r = moduleRouter('/growth', 'Growth');
export default r;

export async function ensureReferralCode(userId: string) {
  for (let i = 0; i < 5; i++) {
    const code = randomToken(6).replace(/[-_]/g, '').slice(0, 7).toUpperCase();
    const existing = await prisma.user.findUnique({ where: { id: userId }, select: { referralCode: true } });
    if (existing?.referralCode) return existing.referralCode;
    try {
      await prisma.user.updateMany({ where: { id: userId, referralCode: null }, data: { referralCode: code } });
      return code;
    } catch {
      /* code collision — retry */
    }
  }
}

export async function attachReferral(userId: string, code: string) {
  const referrer = await prisma.user.findUnique({ where: { referralCode: code.toUpperCase() } });
  if (!referrer || referrer.id === userId) return;
  await prisma.referral.create({ data: { referrerId: referrer.id, referredUserId: userId } }).catch(() => undefined);
}

/**
 * A referral qualifies when the referred user becomes a member of a verified dealership.
 * Dealers who referred get bonus lead credits.
 */
export async function qualifyReferral(referredUserId: string) {
  const ref = await prisma.referral.findUnique({ where: { referredUserId } });
  if (!ref || ref.rewardStatus !== 'PENDING') return;
  await prisma.referral.update({ where: { id: ref.id }, data: { rewardStatus: 'QUALIFIED', qualifiedAt: new Date() } });
  const membership = await prisma.dealerMember.findFirst({ where: { userId: ref.referrerId, role: 'OWNER', dealer: { status: 'VERIFIED' } } });
  if (membership) {
    const credits = await getSetting('referrals.rewardCredits');
    await prisma.$transaction((tx) =>
      creditWallet(tx, membership.dealerId, { currency: 'CREDIT', amount: BigInt(credits), type: 'REFERRAL_REWARD', referenceType: 'Referral', referenceId: ref.id, description: 'Referral reward' }),
    );
    await prisma.referral.update({ where: { id: ref.id }, data: { rewardStatus: 'PAID' } });
  }
}

r.get('/referrals', { summary: 'My referral code and referrals', auth: 'required' }, async ({ me }) => {
  const code = (await prisma.user.findUnique({ where: { id: me.id } }))?.referralCode ?? (await ensureReferralCode(me.id));
  const referrals = await prisma.referral.findMany({
    where: { referrerId: me.id },
    select: { id: true, rewardStatus: true, createdAt: true, qualifiedAt: true },
    orderBy: { createdAt: 'desc' },
  });
  return { code, referrals };
});

const ALLOWED_EVENTS = ['page_view', 'search', 'listing_view', 'compare', 'enquiry_start', 'contact_click', 'whatsapp_click', 'share', 'pwa_install'];

r.post(
  '/events',
  {
    summary: 'Record a first-party analytics event',
    auth: 'optional',
    rateLimit: { max: 300, windowSec: 60 },
    body: z.object({
      name: z.enum(ALLOWED_EVENTS as [string, ...string[]]),
      anonId: z.string().max(64).optional(),
      path: z.string().max(300).optional(),
      properties: z.record(z.string(), z.union([z.string().max(200), z.number(), z.boolean()])).default({}),
    }),
  },
  async ({ body, user }) => {
    await prisma.analyticsEvent.create({ data: { name: body.name, anonId: body.anonId, path: body.path, properties: body.properties, userId: user?.id } });
  },
);
