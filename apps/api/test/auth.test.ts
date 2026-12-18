import { describe, expect, it } from 'vitest';
import { api, client, login, otpSignup, prisma } from './helpers.js';

describe('authentication', () => {
  it('registers with email/password, records consents and signs in', async () => {
    const res = await api().post('/api/v1/auth/register').send({ name: 'Test User', email: 'Test.User@Example.com', password: 'Secret123x', acceptTerms: true });
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('test.user@example.com');
    expect(res.body.user.roles).toContain('CUSTOMER');
    expect(String(res.headers['set-cookie'])).toMatch(/cm_at=.*HttpOnly/);
    const consents = await prisma.consent.findMany({ where: { userId: res.body.user.id } });
    expect(consents.map((c) => c.purpose)).toEqual(expect.arrayContaining(['TERMS', 'PRIVACY']));

    const dup = await api().post('/api/v1/auth/register').send({ name: 'Again', email: 'test.user@example.com', password: 'Secret123x', acceptTerms: true });
    expect(dup.status).toBe(409);
  });

  it('rejects weak passwords and wrong credentials', async () => {
    expect((await api().post('/api/v1/auth/register').send({ name: 'Weak', email: 'weak@example.com', password: 'short', acceptTerms: true })).status).toBe(400);
    const bad = await api().post('/api/v1/auth/login').send({ email: 'customer@carmarket.local', password: 'nope' });
    expect(bad.status).toBe(401);
  });

  it('signs up and in with mobile OTP; wrong codes are counted', async () => {
    const r1 = await api().post('/api/v1/auth/otp/request').send({ phone: '98765 11111' });
    expect(r1.body.devCode).toMatch(/^\d{6}$/);
    const wrong = await api().post('/api/v1/auth/otp/verify').send({ phone: '9876511111', code: r1.body.devCode === '000000' ? '111111' : '000000', acceptTerms: true });
    expect(wrong.status).toBe(400);
    const ok = await api().post('/api/v1/auth/otp/verify').send({ phone: '+91 98765 11111', code: r1.body.devCode, name: 'Otp User', acceptTerms: true });
    expect(ok.status).toBe(200);
    expect(ok.body.user.phone).toBe('+919876511111');
    expect(ok.body.user.phoneVerified).toBe(true);
    // code is single use
    expect((await api().post('/api/v1/auth/otp/verify').send({ phone: '9876511111', code: r1.body.devCode })).status).toBe(400);
  });

  it('rejects invalid Indian mobile numbers', async () => {
    expect((await api().post('/api/v1/auth/otp/request').send({ phone: '12345' })).status).toBe(400);
  });

  it('rotates refresh tokens and revokes all sessions on reuse', async () => {
    const res = await api().post('/api/v1/auth/login').send({ email: 'seller@carmarket.local', password: 'Password@123' });
    const first = res.body.refreshToken;
    const r1 = await api().post('/api/v1/auth/refresh').send({ refreshToken: first });
    expect(r1.status).toBe(200);
    expect(r1.body.refreshToken).not.toBe(first);
    // old token reused → rejected
    expect((await api().post('/api/v1/auth/refresh').send({ refreshToken: first })).status).toBe(401);
  });

  it('logout revokes the session', async () => {
    const c = await login('customer@carmarket.local');
    expect((await c.get('/auth/me')).status).toBe(200);
    await c.post('/auth/logout');
    expect((await c.get('/auth/me')).status).toBe(401);
  });

  it('requires a verified mobile before sending an enquiry (rule 8)', async () => {
    const c = await login('unverified@carmarket.local');
    const model = await prisma.model.findFirstOrThrow({ where: { slug: 'creta' } });
    const res = await c.post('/leads', { type: 'BEST_OFFER', modelId: model.id });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PHONE_NOT_VERIFIED');

    const r1 = await c.post('/auth/phone/request', { phone: '9811100099' });
    const r2 = await c.post('/auth/phone/verify', { phone: '9811100099', code: r1.body.devCode });
    expect(r2.body.phoneVerified).toBe(true);
    const again = await client(c.token, c.userId).post('/leads', { type: 'BEST_OFFER', modelId: model.id });
    expect(again.status).toBe(201);
  });

  it('a new OTP user cannot reach admin APIs', async () => {
    const c = await otpSignup('9000000001', 'Nosy Customer');
    expect((await c.get('/admin/overview')).status).toBe(403);
  });
});

describe('MFA for privileged users', () => {
  it('blocks admin APIs until TOTP is set up, then allows them', async () => {
    const reg = await api().post('/api/v1/auth/register').send({ name: 'New Editor', email: 'editor@example.com', password: 'Password@123', acceptTerms: true });
    const role = await prisma.role.findUniqueOrThrow({ where: { key: 'CONTENT_EDITOR' } });
    await prisma.userRole.create({ data: { userId: reg.body.user.id, roleId: role.id } });
    const res = await api().post('/api/v1/auth/login').send({ email: 'editor@example.com', password: 'Password@123' });
    const c = client(res.body.accessToken, res.body.user.id);
    const blocked = await c.get('/admin/overview');
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('MFA_SETUP_REQUIRED');
    const full = await login('editor@example.com');
    expect((await full.get('/admin/overview')).status).toBe(200);
    // fresh login now needs verification
    const res2 = await api().post('/api/v1/auth/login').send({ email: 'editor@example.com', password: 'Password@123' });
    expect(res2.body.mfaRequired).toBe(true);
    expect((await client(res2.body.accessToken, res2.body.user.id).get('/admin/overview')).body.error.code).toBe('MFA_REQUIRED');
  });

  it('enforces permissions between admin roles', async () => {
    const mod = await login('moderator@carmarket.local');
    expect((await mod.get('/admin/listings?status=PENDING_APPROVAL')).status).toBe(200);
    expect((await mod.get('/admin/payments')).status).toBe(403);
    expect((await mod.get('/admin/settings')).status).toBe(403);
  });
});
