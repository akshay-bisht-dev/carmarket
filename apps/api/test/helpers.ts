import request from 'supertest';
import { authenticator } from 'otplib';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { decrypt } from '../src/lib/crypto.js';

export const app = createApp();
export const api = () => request(app);
export const PASSWORD = 'Password@123';

export interface Client {
  token: string;
  userId: string;
  get(path: string, dealerId?: string): request.Test;
  post(path: string, body?: object, dealerId?: string): request.Test;
  put(path: string, body?: object): request.Test;
  patch(path: string, body?: object, dealerId?: string): request.Test;
  del(path: string, dealerId?: string): request.Test;
}

export function client(token: string, userId: string): Client {
  const h = (t: request.Test, dealerId?: string) => (dealerId ? t.set('authorization', `Bearer ${token}`).set('x-dealer-id', dealerId) : t.set('authorization', `Bearer ${token}`));
  return {
    token,
    userId,
    get: (p, d) => h(api().get(`/api/v1${p}`), d),
    post: (p, b = {}, d) => h(api().post(`/api/v1${p}`), d).send(b),
    put: (p, b = {}) => h(api().put(`/api/v1${p}`)).send(b),
    patch: (p, b = {}, d) => h(api().patch(`/api/v1${p}`), d).send(b),
    del: (p, d) => h(api().delete(`/api/v1${p}`), d),
  };
}

/** Sign in with email/password; completes MFA automatically for privileged users. */
export async function login(email: string): Promise<Client> {
  const res = await api().post('/api/v1/auth/login').send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  const c = client(res.body.accessToken, res.body.user.id);
  if (res.body.user.privileged) {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: c.userId } });
    if (!u.mfaEnabled) {
      const setup = await c.post('/auth/mfa/setup');
      await c.post('/auth/mfa/enable', { code: authenticator.generate(setup.body.secret) });
    } else {
      await c.post('/auth/mfa/verify', { code: authenticator.generate(decrypt(u.mfaSecret!)) });
    }
  }
  return c;
}

export async function otpSignup(phone: string, name: string): Promise<Client> {
  const r1 = await api().post('/api/v1/auth/otp/request').send({ phone });
  const r2 = await api().post('/api/v1/auth/otp/verify').send({ phone, code: r1.body.devCode, name, acceptTerms: true });
  if (r2.status !== 200) throw new Error(JSON.stringify(r2.body));
  return client(r2.body.accessToken, r2.body.user.id);
}

export const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
export const PDF = Buffer.from('%PDF-1.4\n%test\n');

export async function variantId(model: string, variant?: string) {
  const v = await prisma.variant.findFirstOrThrow({ where: { generation: { model: { slug: model } }, ...(variant ? { name: variant } : {}) } });
  return v.id;
}
export const cityId = async (slug: string) => (await prisma.city.findUniqueOrThrow({ where: { slug } })).id;
export const dealerId = async (slug: string) => (await prisma.dealer.findUniqueOrThrow({ where: { slug } })).id;
export { prisma };
