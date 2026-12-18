import jwt from 'jsonwebtoken';
import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { prisma } from './prisma.js';
import { randomToken, sha256 } from './crypto.js';

export interface AuthUser {
  id: string;
  sessionId: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  phoneVerified: boolean;
  roles: string[];
  permissions: Set<string>;
  privileged: boolean; // holds a role that requires MFA
  mfaEnabled: boolean;
  mfaVerified: boolean;
}

interface AccessClaims {
  sub: string;
  sid: string;
}

export const ACCESS_COOKIE = 'cm_at';
export const REFRESH_COOKIE = 'cm_rt';

export function signAccessToken(userId: string, sessionId: string) {
  return jwt.sign({ sub: userId, sid: sessionId } satisfies AccessClaims, env.JWT_SECRET, {
    expiresIn: env.ACCESS_TOKEN_TTL_SEC,
    issuer: 'carmarket',
    audience: 'carmarket-api',
  });
}

export async function createSession(userId: string, req: Request, mfaVerified = false) {
  const refreshToken = randomToken(48);
  const session = await prisma.session.create({
    data: {
      userId,
      refreshTokenHash: sha256(refreshToken),
      userAgent: req.get('user-agent')?.slice(0, 300),
      ip: req.ip,
      mfaVerified,
      expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86400_000),
    },
  });
  await prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  return { session, refreshToken, accessToken: signAccessToken(userId, session.id) };
}

export function setAuthCookies(res: Response, tokens: { accessToken: string; refreshToken: string }) {
  const base = { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'lax' as const, domain: env.COOKIE_DOMAIN };
  res.cookie(ACCESS_COOKIE, tokens.accessToken, { ...base, path: '/', maxAge: env.ACCESS_TOKEN_TTL_SEC * 1000 });
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, {
    ...base,
    path: '/api/v1/auth',
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86400_000,
  });
}

export function clearAuthCookies(res: Response) {
  res.clearCookie(ACCESS_COOKIE, { path: '/', domain: env.COOKIE_DOMAIN });
  res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth', domain: env.COOKIE_DOMAIN });
}

// Short-lived in-process cache of resolved sessions. Revocation and role changes call clearAuthCache.
const cache = new Map<string, { user: AuthUser; until: number }>();
const CACHE_MS = 15_000;

export function clearAuthCache(userId?: string) {
  if (!userId) return cache.clear();
  for (const [k, v] of cache) if (v.user.id === userId) cache.delete(k);
}

function extractToken(req: Request): string | null {
  const h = req.get('authorization');
  if (h?.startsWith('Bearer ')) return h.slice(7);
  return (req.cookies?.[ACCESS_COOKIE] as string | undefined) ?? null;
}

export async function resolveAuth(req: Request): Promise<AuthUser | null> {
  const token = extractToken(req);
  if (!token) return null;
  let claims: AccessClaims;
  try {
    claims = jwt.verify(token, env.JWT_SECRET, { issuer: 'carmarket', audience: 'carmarket-api' }) as AccessClaims;
  } catch {
    return null;
  }
  const hit = cache.get(claims.sid);
  if (hit && hit.until > Date.now()) return hit.user;

  const session = await prisma.session.findUnique({
    where: { id: claims.sid },
    include: { user: { include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } } } },
  });
  if (!session || session.revokedAt || session.expiresAt < new Date() || session.userId !== claims.sub) return null;
  const u = session.user;
  if (u.status !== 'ACTIVE') return null;

  const permissions = new Set<string>();
  for (const ur of u.roles) for (const rp of ur.role.permissions) permissions.add(rp.permission.key);
  const user: AuthUser = {
    id: u.id,
    sessionId: session.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    phoneVerified: !!u.phoneVerifiedAt,
    roles: u.roles.map((r) => r.role.key),
    permissions,
    privileged: u.roles.some((r) => r.role.privileged),
    mfaEnabled: u.mfaEnabled,
    mfaVerified: session.mfaVerified,
  };
  cache.set(claims.sid, { user, until: Date.now() + CACHE_MS });
  return user;
}

export function hasPermission(user: AuthUser | null, perm: string) {
  if (!user) return false;
  return user.permissions.has('*') || user.permissions.has(perm);
}
