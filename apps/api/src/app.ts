import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { pinoHttp } from 'pino-http';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { env, isProd } from './config/env.js';
import { logger } from './lib/logger.js';
import { AppError } from './lib/errors.js';
import { prisma } from './lib/prisma.js';
import { redis } from './lib/redis.js';
import { publicStorageDir } from './lib/storage.js';
import { buildOpenApi } from './lib/openapi.js';
import { routers } from './modules/index.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    const id = (req.get('x-request-id') ?? randomUUID()).slice(0, 64);
    res.setHeader('x-request-id', id);
    (req as Request & { id: string }).id = id;
    next();
  });
  app.use(pinoHttp({ logger, genReqId: (req) => (req as Request & { id: string }).id, autoLogging: { ignore: (req) => req.url === '/health' } }));
  app.use(
    helmet({
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], imgSrc: ["'self'", 'data:'], styleSrc: ["'unsafe-inline'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      hsts: isProd,
    }),
  );
  const origins = env.CORS_ORIGINS.split(',').map((s) => s.trim());
  app.use(cors({ origin: (o, cb) => cb(null, !o || origins.includes(o)), credentials: true, exposedHeaders: ['x-request-id'] }));
  app.use(cookieParser());
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        if ((req as Request).originalUrl?.startsWith('/api/v1/webhooks')) (req as unknown as { rawBody: Buffer }).rawBody = Buffer.from(buf);
      },
    }),
  );

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/ready', async (_req, res) => {
    const checks = { database: false, redis: false };
    await prisma.$queryRaw`SELECT 1`.then(() => (checks.database = true)).catch(() => undefined);
    await redis().ping().then(() => (checks.redis = true)).catch(() => undefined);
    res.status(checks.database ? 200 : 503).json({ status: checks.database ? 'ready' : 'degraded', checks });
  });

  app.use('/media', express.static(publicStorageDir(), { maxAge: '30d', immutable: true, fallthrough: false, dotfiles: 'deny' }));

  const api = express.Router();
  for (const r of routers) api.use(r.prefix, r.router);
  app.use('/api/v1', api);

  const spec = buildOpenApi();
  app.get('/api/docs/openapi.json', (_req, res) => res.json(spec));
  app.get('/api/docs', (_req, res) => {
    const rows = Object.entries(spec.paths)
      .flatMap(([p, ops]) => Object.entries(ops).map(([m, o]) => ({ p, m, o: o as { summary: string; tags: string[] } })))
      .map((x) => `<tr><td>${x.o.tags[0]}</td><td><b>${x.m.toUpperCase()}</b></td><td><code>${x.p}</code></td><td>${x.o.summary}</td></tr>`)
      .join('');
    res.type('html').send(`<!doctype html><meta charset="utf-8"><title>CarMarket API</title><style>body{font:14px system-ui;margin:24px}td{padding:4px 8px;border-bottom:1px solid #eee}</style><h1>CarMarket API v1</h1><p>Machine-readable spec: <a href="/api/docs/openapi.json">openapi.json</a> (import into Swagger UI, Postman or Insomnia).</p><table>${rows}</table>`);
  });

  app.use((_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } }));

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const requestId = (req as Request & { id?: string }).id;
    if (err instanceof AppError) return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    if (err instanceof multer.MulterError) return res.status(400).json({ error: { code: 'UPLOAD_ERROR', message: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : err.message } });
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === 'P2002') return res.status(409).json({ error: { code: 'CONFLICT', message: 'A record with these details already exists' } });
      if (err.code === 'P2025') return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Record not found' } });
      if (err.code === 'P2003') return res.status(400).json({ error: { code: 'BAD_REFERENCE', message: 'A referenced record does not exist' } });
    }
    if ((err as { type?: string }).type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'BAD_JSON', message: 'Malformed JSON body' } });
    logger.error({ err, requestId }, 'unhandled error');
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong', requestId } });
  });
  return app;
}
