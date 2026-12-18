import { z } from 'zod';

const bool = (def: boolean) =>
  z.preprocess((v) => (v === undefined || v === '' ? def : String(v) === 'true' || v === '1'), z.boolean());

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  PUBLIC_WEB_URL: z.string().default('http://localhost:3000'),
  PUBLIC_API_URL: z.string().default('http://localhost:4000'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  JWT_SECRET: z.string().min(32).default('dev-only-jwt-secret-change-me-please-32chars'),
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().default(15 * 60),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().default(30),
  // 32-byte key, base64. Used for AES-256-GCM field encryption (MFA secrets, registration numbers).
  DATA_ENCRYPTION_KEY: z.string().default('ZGV2LW9ubHktZW5jcnlwdGlvbi1rZXktMzItYnl0ZXM='),
  COOKIE_SECURE: bool(false),
  COOKIE_DOMAIN: z.string().optional(),
  MFA_ENFORCED: bool(false),

  GOOGLE_CLIENT_ID: z.string().optional(),

  SMS_PROVIDER: z.enum(['console', 'msg91']).default('console'),
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_OTP_TEMPLATE_ID: z.string().optional(),
  WHATSAPP_PROVIDER: z.enum(['console', 'meta']).default('console'),
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default('CarMarket <no-reply@carmarket.local>'),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('mailto:support@carmarket.local'),
  OTP_DEV_ECHO: bool(false), // return OTP in API response (development/test only)

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_DIR: z.string().default('./storage'),
  S3_REGION: z.string().default('ap-south-1'),
  S3_PUBLIC_BUCKET: z.string().optional(),
  S3_PRIVATE_BUCKET: z.string().optional(),
  S3_PUBLIC_BASE_URL: z.string().optional(),

  PAYMENT_PROVIDER: z.enum(['mock', 'razorpay']).default('mock'),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().default('dev-webhook-secret'),
  COMPANY_LEGAL_NAME: z.string().default('CarMarket India Pvt Ltd'),
  COMPANY_GSTIN: z.string().default('27AAACC1234F1Z5'),
  COMPANY_STATE_CODE: z.string().default('MH'),
  COMPANY_ADDRESS: z.string().default('Baner, Pune, Maharashtra 411045'),

  SEARCH_PROVIDER: z.enum(['postgres', 'opensearch']).default('postgres'),
  OPENSEARCH_URL: z.string().default('http://localhost:9200'),
  OPENSEARCH_INDEX: z.string().default('listings'),

  QUEUE_MODE: z.enum(['bullmq', 'inline']).default('bullmq'),
  RATE_LIMIT_ENABLED: bool(true),
  LOG_LEVEL: z.string().default('info'),
});

export type Env = z.infer<typeof schema>;

function load(): Env {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    console.error('Invalid environment configuration', z.treeifyError(parsed.error));
    process.exit(1);
  }
  const env = parsed.data;
  if (env.NODE_ENV === 'production') {
    const insecure: string[] = [];
    if (env.JWT_SECRET.startsWith('dev-only')) insecure.push('JWT_SECRET');
    if (env.DATA_ENCRYPTION_KEY.startsWith('ZGV2LW9ubHk')) insecure.push('DATA_ENCRYPTION_KEY');
    if (env.OTP_DEV_ECHO) insecure.push('OTP_DEV_ECHO');
    if (env.RAZORPAY_WEBHOOK_SECRET === 'dev-webhook-secret') insecure.push('RAZORPAY_WEBHOOK_SECRET');
    if (!env.MFA_ENFORCED) insecure.push('MFA_ENFORCED (must be true: privileged users need two-factor sign-in)');
    if (!env.COOKIE_SECURE) insecure.push('COOKIE_SECURE (must be true behind HTTPS)');
    if (insecure.length) {
      console.error(`Refusing to start in production with development values for: ${insecure.join(', ')}`);
      process.exit(1);
    }
  }
  return env;
}

export const env = load();
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
