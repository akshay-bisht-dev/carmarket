import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, resolve } from 'node:path';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';
import { hmac, safeEqual } from './crypto.js';
import { badRequest } from './errors.js';

/**
 * Two buckets: public (listing photos, logos) and private (ownership & KYC documents).
 * Private objects are only ever reached through short-lived signed URLs.
 */
export interface StoredObject {
  key: string;
  url: string | null; // public URL; null for private objects
}

const root = resolve(env.STORAGE_DIR);
let s3: S3Client | null = null;
const s3c = () => (s3 ??= new S3Client({ region: env.S3_REGION }));

function safeKey(key: string) {
  const n = normalize(key).replace(/^(\.\.(\/|\\|$))+/, '');
  if (n.includes('..')) throw badRequest('Invalid storage key');
  return n;
}

export async function putObject(key: string, body: Buffer, opts: { private: boolean; contentType: string }): Promise<StoredObject> {
  key = safeKey(key);
  if (env.STORAGE_DRIVER === 's3') {
    const Bucket = opts.private ? env.S3_PRIVATE_BUCKET : env.S3_PUBLIC_BUCKET;
    await s3c().send(
      new PutObjectCommand({ Bucket, Key: key, Body: body, ContentType: opts.contentType, ServerSideEncryption: 'AES256' }),
    );
    return { key, url: opts.private ? null : `${env.S3_PUBLIC_BASE_URL}/${key}` };
  }
  const path = join(root, opts.private ? 'private' : 'public', key);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, body);
  return { key, url: opts.private ? null : `${env.PUBLIC_API_URL}/media/${key}` };
}

/** Short-lived URL for a private object. */
export async function signedPrivateUrl(key: string, ttlSec = 300) {
  if (env.STORAGE_DRIVER === 's3') {
    return getSignedUrl(s3c(), new GetObjectCommand({ Bucket: env.S3_PRIVATE_BUCKET, Key: key }), { expiresIn: ttlSec });
  }
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = hmac(env.JWT_SECRET, `${key}:${exp}`);
  return `${env.PUBLIC_API_URL}/api/v1/files/private?key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}`;
}

export async function readPrivateLocal(key: string, exp: number, sig: string) {
  if (exp < Date.now() / 1000) throw badRequest('Link expired');
  if (!safeEqual(sig, hmac(env.JWT_SECRET, `${key}:${exp}`))) throw badRequest('Invalid signature');
  return readFile(join(root, 'private', safeKey(key)));
}

export const publicStorageDir = () => join(root, 'public');

/** Server-side read of a private object (e.g. queued import files). */
export async function getPrivateObject(key: string): Promise<Buffer> {
  if (env.STORAGE_DRIVER === 's3') {
    const res = await s3c().send(new GetObjectCommand({ Bucket: env.S3_PRIVATE_BUCKET, Key: key }));
    return Buffer.from(await res.Body!.transformToByteArray());
  }
  return readFile(join(root, 'private', safeKey(key)));
}
