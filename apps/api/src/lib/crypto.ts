import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';

const key = Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64');
if (key.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes (base64-encoded)');

/** AES-256-GCM field encryption. Output: v1.<iv>.<tag>.<ciphertext> (base64url). */
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ct.toString('base64url')].join('.');
}

export function decrypt(token: string): string {
  const [v, iv, tag, ct] = token.split('.');
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Unsupported ciphertext');
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(ct, 'base64url')), decipher.final()]).toString('utf8');
}

// Separate key for blind indexes, derived from the encryption key so no new secret is needed,
// but never used for encryption itself.
const indexKey = createHmac('sha256', key).update('carmarket:blind-index:v1').digest();

/**
 * Deterministic keyed hash ("blind index") of a sensitive value, for equality lookups on encrypted
 * columns. Values are normalised (upper-case, letters and digits only) so "MH 12-AB 1234" matches
 * "MH12AB1234". Returns null for empty input.
 */
export function blindIndex(kind: 'registration' | 'vin', value: string | null | undefined): string | null {
  const norm = (value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!norm) return null;
  return createHmac('sha256', indexKey).update(`${kind}:${norm}`).digest('hex');
}

export const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const hmac = (secret: string, data: string) => createHmac('sha256', secret).update(data).digest('hex');

export function safeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function randomDigits(n: number) {
  const bytes = randomBytes(n);
  return Array.from(bytes, (b) => (b % 10).toString()).join('');
}
