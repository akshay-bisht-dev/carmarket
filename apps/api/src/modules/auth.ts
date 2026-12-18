import bcrypt from 'bcryptjs';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import type { Request, Response } from 'express';
import { env, isProd } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { moduleRouter, idParams } from '../lib/route.js';
import {
  clearAuthCache,
  clearAuthCookies,
  createSession,
  REFRESH_COOKIE,
  setAuthCookies,
  signAccessToken,
} from '../lib/auth.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../lib/errors.js';
import { decrypt, encrypt, randomDigits, randomToken, sha256 } from '../lib/crypto.js';
import { normalizeIndianPhone } from '../lib/util.js';
import { sendEmail, sendSms } from '../lib/messaging.js';
import { redis } from '../lib/redis.js';
import { audit } from '../lib/audit.js';
import { hitRateLimit } from '../lib/rateLimit.js';
import { attachReferral, ensureReferralCode } from './growth.js';

const r = moduleRouter('/auth', 'Auth');
export default r;

const TERMS_VERSION = '2026-01';
const zPhone = z.string().transform((v, ctx) => {
  const p = normalizeIndianPhone(v);
  if (!p) ctx.addIssue({ code: 'custom', message: 'Enter a valid 10-digit Indian mobile number' });
  return p ?? '';
});
const zPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

async function ensureCustomerRole(userId: string) {
  const role = await prisma.role.findUnique({ where: { key: 'CUSTOMER' } });
  if (role) await prisma.userRole.upsert({ where: { userId_roleId: { userId, roleId: role.id } }, update: {}, create: { userId, roleId: role.id } });
}

async function recordSignupConsents(userId: string, ip: string | undefined, marketing: boolean) {
  await prisma.consent.createMany({
    data: [
      { userId, purpose: 'TERMS', granted: true, version: TERMS_VERSION, ip },
      { userId, purpose: 'PRIVACY', granted: true, version: TERMS_VERSION, ip },
      { userId, purpose: 'MARKETING_EMAIL', granted: marketing, version: TERMS_VERSION, ip },
      { userId, purpose: 'MARKETING_WHATSAPP', granted: marketing, version: TERMS_VERSION, ip },
    ],
  });
}

export async function profile(userId: string) {
  const u = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
      dealerMemberships: {
        where: { isActive: true },
        include: { dealer: { select: { id: true, displayName: true, slug: true, status: true } } },
      },
      city: { select: { id: true, name: true, slug: true } },
    },
  });
  const permissions = new Set<string>();
  u.roles.forEach((ur) => ur.role.permissions.forEach((p) => permissions.add(p.permission.key)));
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    phoneVerified: !!u.phoneVerifiedAt,
    emailVerified: !!u.emailVerifiedAt,
    locale: u.locale,
    city: u.city,
    referralCode: u.referralCode,
    mfaEnabled: u.mfaEnabled,
    hasPassword: !!u.passwordHash,
    roles: u.roles.map((r) => r.role.key),
    privileged: u.roles.some((r) => r.role.privileged),
    permissions: [...permissions],
    dealerships: u.dealerMemberships.map((m) => ({ ...m.dealer, memberRole: m.role })),
    createdAt: u.createdAt,
  };
}

async function issue(req: Request, res: Response, userId: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (user.status !== 'ACTIVE') throw forbidden('This account is not active', 'ACCOUNT_INACTIVE');
  const tokens = await createSession(userId, req, false);
  setAuthCookies(res, tokens);
  return {
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    mfaRequired: user.mfaEnabled,
    user: await profile(userId),
  };
}

// ── Email / password ──────────────────────────────────────────

r.post(
  '/register',
  {
    summary: 'Register with email and password',
    rateLimit: { max: 10, windowSec: 3600 },
    status: 201,
    body: z.object({
      name: z.string().min(2).max(100),
      email: z.email().transform((e) => e.toLowerCase()),
      password: zPassword,
      acceptTerms: z.literal(true, { error: 'You must accept the terms' }),
      marketingConsent: z.boolean().default(false),
      referralCode: z.string().optional(),
    }),
  },
  async ({ body, req, res, meta }) => {
    if (await prisma.user.findUnique({ where: { email: body.email } })) throw conflict('An account with this email already exists', 'EMAIL_TAKEN');
    const user = await prisma.user.create({
      data: { name: body.name, email: body.email, passwordHash: await bcrypt.hash(body.password, 12) },
    });
    await ensureCustomerRole(user.id);
    await ensureReferralCode(user.id);
    await recordSignupConsents(user.id, meta.ip, body.marketingConsent);
    if (body.referralCode) await attachReferral(user.id, body.referralCode);
    await audit({ actorId: user.id, action: 'user.register', entityType: 'User', entityId: user.id, ip: meta.ip });
    return issue(req, res, user.id);
  },
);

r.post(
  '/login',
  {
    summary: 'Sign in with email and password',
    rateLimit: { max: 20, windowSec: 900 },
    body: z.object({ email: z.email().transform((e) => e.toLowerCase()), password: z.string().min(1) }),
  },
  async ({ body, req, res, meta }) => {
    await hitRateLimit(`login:${body.email}`, 10, 900);
    const user = await prisma.user.findUnique({ where: { email: body.email } });
    // Constant-ish time: always run a bcrypt compare.
    const ok = await bcrypt.compare(body.password, user?.passwordHash ?? '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvali');
    if (!user || !user.passwordHash || !ok) {
      await audit({ action: 'auth.login_failed', entityType: 'User', entityId: user?.id, after: { email: body.email }, ip: meta.ip });
      throw unauthorized('Incorrect email or password');
    }
    return issue(req, res, user.id);
  },
);

// ── Mobile OTP ────────────────────────────────────────────────

const OTP_TTL_MS = 5 * 60_000;
const otpHash = (phone: string, code: string) => sha256(`${phone}:${code}:${env.JWT_SECRET}`);

async function createOtp(phone: string, purpose: 'LOGIN' | 'VERIFY_PHONE') {
  await hitRateLimit(`otp:${phone}`, 5, 900);
  const code = randomDigits(6);
  await prisma.otpChallenge.create({
    data: { phone, purpose, codeHash: otpHash(phone, code), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
  });
  await sendSms(phone, `${code} is your CarMarket verification code. It expires in 5 minutes. Do not share it with anyone.`, { otp: code });
  return code;
}

async function consumeOtp(phone: string, code: string, purpose: 'LOGIN' | 'VERIFY_PHONE') {
  const ch = await prisma.otpChallenge.findFirst({
    where: { phone, purpose, consumedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
  });
  if (!ch) throw badRequest('Code expired. Please request a new one.');
  if (ch.attempts >= 5) throw badRequest('Too many incorrect attempts. Please request a new code.');
  if (ch.codeHash !== otpHash(phone, code)) {
    await prisma.otpChallenge.update({ where: { id: ch.id }, data: { attempts: { increment: 1 } } });
    throw badRequest('Incorrect code');
  }
  await prisma.otpChallenge.update({ where: { id: ch.id }, data: { consumedAt: new Date() } });
}

r.post(
  '/otp/request',
  {
    summary: 'Send a one-time code by SMS',
    rateLimit: { max: 10, windowSec: 900 },
    body: z.object({ phone: zPhone, purpose: z.enum(['LOGIN', 'VERIFY_PHONE']).default('LOGIN') }),
  },
  async ({ body }) => {
    const code = await createOtp(body.phone, body.purpose);
    return { sent: true, expiresInSec: OTP_TTL_MS / 1000, ...(env.OTP_DEV_ECHO && !isProd ? { devCode: code } : {}) };
  },
);

r.post(
  '/otp/verify',
  {
    summary: 'Sign in (or sign up) with a mobile one-time code',
    rateLimit: { max: 20, windowSec: 900 },
    body: z.object({
      phone: zPhone,
      code: z.string().regex(/^\d{6}$/),
      name: z.string().min(2).max(100).optional(),
      acceptTerms: z.boolean().optional(),
      referralCode: z.string().optional(),
    }),
  },
  async ({ body, req, res, meta }) => {
    await consumeOtp(body.phone, body.code, 'LOGIN');
    let user = await prisma.user.findUnique({ where: { phone: body.phone } });
    if (!user) {
      if (!body.acceptTerms) throw badRequest('Please accept the terms to create an account', { needsSignup: true });
      user = await prisma.user.create({ data: { phone: body.phone, name: body.name, phoneVerifiedAt: new Date() } });
      await ensureCustomerRole(user.id);
      await ensureReferralCode(user.id);
      await recordSignupConsents(user.id, meta.ip, false);
      if (body.referralCode) await attachReferral(user.id, body.referralCode);
      await audit({ actorId: user.id, action: 'user.register_otp', entityType: 'User', entityId: user.id, ip: meta.ip });
    } else if (!user.phoneVerifiedAt) {
      user = await prisma.user.update({ where: { id: user.id }, data: { phoneVerifiedAt: new Date() } });
    }
    return issue(req, res, user.id);
  },
);

r.post(
  '/phone/request',
  { summary: 'Send a code to verify a mobile number on the current account', auth: 'required', rateLimit: { max: 5, windowSec: 900, key: 'user' }, body: z.object({ phone: zPhone }) },
  async ({ body, me }) => {
    const owner = await prisma.user.findUnique({ where: { phone: body.phone } });
    if (owner && owner.id !== me.id) throw conflict('This number is linked to another account', 'PHONE_TAKEN');
    const code = await createOtp(body.phone, 'VERIFY_PHONE');
    return { sent: true, ...(env.OTP_DEV_ECHO && !isProd ? { devCode: code } : {}) };
  },
);

r.post(
  '/phone/verify',
  { summary: 'Verify and attach a mobile number', auth: 'required', body: z.object({ phone: zPhone, code: z.string().regex(/^\d{6}$/) }) },
  async ({ body, me, meta }) => {
    await consumeOtp(body.phone, body.code, 'VERIFY_PHONE');
    const owner = await prisma.user.findUnique({ where: { phone: body.phone } });
    if (owner && owner.id !== me.id) throw conflict('This number is linked to another account', 'PHONE_TAKEN');
    await prisma.user.update({ where: { id: me.id }, data: { phone: body.phone, phoneVerifiedAt: new Date() } });
    clearAuthCache(me.id);
    await audit({ actorId: me.id, action: 'user.phone_verified', entityType: 'User', entityId: me.id, ip: meta.ip });
    return profile(me.id);
  },
);

// ── Google ────────────────────────────────────────────────────

let google: OAuth2Client | null = null;
r.post(
  '/google',
  { summary: 'Sign in with a Google ID token', rateLimit: { max: 30, windowSec: 900 }, body: z.object({ idToken: z.string().min(10) }) },
  async ({ body, req, res, meta }) => {
    if (!env.GOOGLE_CLIENT_ID) throw badRequest('Google sign-in is not configured');
    google ??= new OAuth2Client(env.GOOGLE_CLIENT_ID);
    const ticket = await google.verifyIdToken({ idToken: body.idToken, audience: env.GOOGLE_CLIENT_ID }).catch(() => null);
    const p = ticket?.getPayload();
    if (!p?.sub || !p.email || !p.email_verified) throw unauthorized('Google sign-in failed');
    const email = p.email.toLowerCase();
    let user = (await prisma.user.findUnique({ where: { googleSub: p.sub } })) ?? (await prisma.user.findUnique({ where: { email } }));
    if (!user) {
      user = await prisma.user.create({ data: { email, name: p.name, googleSub: p.sub, emailVerifiedAt: new Date() } });
      await ensureCustomerRole(user.id);
      await ensureReferralCode(user.id);
      await recordSignupConsents(user.id, meta.ip, false);
    } else if (!user.googleSub) {
      user = await prisma.user.update({ where: { id: user.id }, data: { googleSub: p.sub, emailVerifiedAt: user.emailVerifiedAt ?? new Date() } });
    }
    return issue(req, res, user.id);
  },
);

// ── Tokens & sessions ─────────────────────────────────────────

r.post(
  '/refresh',
  { summary: 'Rotate the refresh token and get a new access token', rateLimit: { max: 60, windowSec: 900 }, body: z.object({ refreshToken: z.string().optional() }) },
  async ({ body, req, res }) => {
    const token = body.refreshToken ?? (req.cookies?.[REFRESH_COOKIE] as string | undefined);
    if (!token) throw unauthorized();
    const session = await prisma.session.findUnique({ where: { refreshTokenHash: sha256(token) }, include: { user: true } });
    if (!session || session.revokedAt || session.expiresAt < new Date() || session.user.status !== 'ACTIVE') {
      if (session && session.revokedAt) {
        // Reuse of a rotated token: revoke every session of the user (token theft signal).
        await prisma.session.updateMany({ where: { userId: session.userId, revokedAt: null }, data: { revokedAt: new Date() } });
        clearAuthCache(session.userId);
      }
      clearAuthCookies(res);
      throw unauthorized('Session expired');
    }
    const refreshToken = randomToken(48);
    await prisma.session.update({
      where: { id: session.id },
      data: { refreshTokenHash: sha256(refreshToken), lastUsedAt: new Date() },
    });
    const accessToken = signAccessToken(session.userId, session.id);
    setAuthCookies(res, { accessToken, refreshToken });
    return { accessToken, refreshToken, mfaRequired: session.user.mfaEnabled && !session.mfaVerified };
  },
);

r.post('/logout', { summary: 'Sign out of the current session', auth: 'optional' }, async ({ user, res }) => {
  if (user) {
    await prisma.session.update({ where: { id: user.sessionId }, data: { revokedAt: new Date() } });
    clearAuthCache(user.id);
  }
  clearAuthCookies(res);
});

r.get('/me', { summary: 'Current user profile, roles and dealerships', auth: 'required' }, ({ me }) => profile(me.id));

r.patch(
  '/me',
  {
    summary: 'Update profile',
    auth: 'required',
    body: z.object({ name: z.string().min(2).max(100).optional(), locale: z.enum(['en', 'hi']).optional(), cityId: z.uuid().nullable().optional() }),
  },
  async ({ me, body }) => {
    await prisma.user.update({ where: { id: me.id }, data: body });
    clearAuthCache(me.id);
    return profile(me.id);
  },
);

r.get('/sessions', { summary: 'List active sessions', auth: 'required' }, async ({ me }) => {
  const rows = await prisma.session.findMany({
    where: { userId: me.id, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastUsedAt: 'desc' },
    select: { id: true, userAgent: true, ip: true, createdAt: true, lastUsedAt: true },
  });
  return rows.map((s) => ({ ...s, current: s.id === me.sessionId }));
});

r.delete('/sessions/:id', { summary: 'Revoke a session', auth: 'required', params: idParams }, async ({ me, params }) => {
  const res = await prisma.session.updateMany({ where: { id: params.id, userId: me.id }, data: { revokedAt: new Date() } });
  if (!res.count) throw notFound('Session');
  clearAuthCache(me.id);
});

// ── Passwords ─────────────────────────────────────────────────

r.post(
  '/password/change',
  { summary: 'Change or set password', auth: 'required', body: z.object({ currentPassword: z.string().optional(), newPassword: zPassword }) },
  async ({ me, body, meta }) => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });
    if (u.passwordHash && !(await bcrypt.compare(body.currentPassword ?? '', u.passwordHash))) throw badRequest('Current password is incorrect');
    await prisma.user.update({ where: { id: me.id }, data: { passwordHash: await bcrypt.hash(body.newPassword, 12) } });
    await prisma.session.updateMany({ where: { userId: me.id, revokedAt: null, NOT: { id: me.sessionId } }, data: { revokedAt: new Date() } });
    clearAuthCache(me.id);
    await audit({ actorId: me.id, action: 'user.password_changed', entityType: 'User', entityId: me.id, ip: meta.ip });
  },
);

r.post(
  '/password/forgot',
  { summary: 'Email a password reset link', rateLimit: { max: 5, windowSec: 3600 }, body: z.object({ email: z.email().transform((e) => e.toLowerCase()) }) },
  async ({ body }) => {
    const user = await prisma.user.findUnique({ where: { email: body.email } });
    if (user) {
      const token = randomToken(32);
      await redis().set(`pwreset:${sha256(token)}`, user.id, 'EX', 1800);
      await sendEmail(body.email, 'Reset your CarMarket password', `Reset your password: ${env.PUBLIC_WEB_URL}/reset-password?token=${token}\nThis link expires in 30 minutes.`);
    }
    return { sent: true }; // never reveal whether the email exists
  },
);

r.post(
  '/password/reset',
  { summary: 'Reset password with an emailed token', rateLimit: { max: 10, windowSec: 3600 }, body: z.object({ token: z.string().min(20), password: zPassword }) },
  async ({ body, meta }) => {
    const key = `pwreset:${sha256(body.token)}`;
    const userId = await redis().get(key);
    if (!userId) throw badRequest('This reset link is invalid or has expired');
    await redis().del(key);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(body.password, 12) } });
    await prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    clearAuthCache(userId);
    await audit({ actorId: userId, action: 'user.password_reset', entityType: 'User', entityId: userId, ip: meta.ip });
  },
);

// ── MFA (TOTP) ────────────────────────────────────────────────

authenticator.options = { window: 1 };

r.post('/mfa/setup', { summary: 'Start TOTP enrolment (returns secret and QR code)', auth: 'required' }, async ({ me }) => {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });
  if (u.mfaEnabled) throw conflict('Two-factor authentication is already enabled');
  const secret = authenticator.generateSecret();
  await prisma.user.update({ where: { id: me.id }, data: { mfaSecret: encrypt(secret) } });
  const otpauthUrl = authenticator.keyuri(u.email ?? u.phone ?? u.id, 'CarMarket', secret);
  return { secret, otpauthUrl, qrDataUrl: await QRCode.toDataURL(otpauthUrl) };
});

async function checkTotp(userId: string, code: string) {
  const u = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!u.mfaSecret) throw badRequest('Two-factor authentication is not set up');
  await hitRateLimit(`mfa:${userId}`, 10, 900);
  if (!authenticator.check(code, decrypt(u.mfaSecret))) throw badRequest('Incorrect authentication code');
}

r.post('/mfa/enable', { summary: 'Confirm TOTP enrolment', auth: 'required', body: z.object({ code: z.string().regex(/^\d{6}$/) }) }, async ({ me, body, meta }) => {
  await checkTotp(me.id, body.code);
  await prisma.user.update({ where: { id: me.id }, data: { mfaEnabled: true } });
  await prisma.session.update({ where: { id: me.sessionId }, data: { mfaVerified: true } });
  clearAuthCache(me.id);
  await audit({ actorId: me.id, action: 'user.mfa_enabled', entityType: 'User', entityId: me.id, ip: meta.ip });
  return { mfaEnabled: true };
});

r.post('/mfa/verify', { summary: 'Complete sign-in with a TOTP code', auth: 'required', body: z.object({ code: z.string().regex(/^\d{6}$/) }) }, async ({ me, body }) => {
  await checkTotp(me.id, body.code);
  await prisma.session.update({ where: { id: me.sessionId }, data: { mfaVerified: true } });
  clearAuthCache(me.id);
  return { mfaVerified: true };
});

r.post('/mfa/disable', { summary: 'Disable TOTP', auth: 'required', body: z.object({ code: z.string().regex(/^\d{6}$/) }) }, async ({ me, body, meta }) => {
  if (me.privileged && env.MFA_ENFORCED) throw forbidden('Two-factor authentication is mandatory for your role');
  await checkTotp(me.id, body.code);
  await prisma.user.update({ where: { id: me.id }, data: { mfaEnabled: false, mfaSecret: null } });
  clearAuthCache(me.id);
  await audit({ actorId: me.id, action: 'user.mfa_disabled', entityType: 'User', entityId: me.id, ip: meta.ip });
});
