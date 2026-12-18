import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z, type ZodType } from 'zod';
import { env } from '../config/env.js';
import { hasPermission, resolveAuth, type AuthUser } from './auth.js';
import { resolveDealerCtx, type DealerCtx } from './dealerAccess.js';
import { AppError, badRequest, forbidden, unauthorized } from './errors.js';
import { hitRateLimit } from './rateLimit.js';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface RouteOptions<B extends ZodType, Q extends ZodType, P extends ZodType> {
  summary: string;
  description?: string;
  /** none: public; optional: user resolved if present; required: must be signed in */
  auth?: 'none' | 'optional' | 'required';
  /** Platform permission (admin RBAC). Implies auth: required and, for privileged users, MFA. */
  permission?: string;
  /** Dealer-scoped route: resolves x-dealer-id membership and checks this dealership permission. */
  dealer?: string | true;
  /** Require a verified mobile number (business rule 8). */
  phoneVerified?: boolean;
  body?: B;
  query?: Q;
  params?: P;
  status?: number;
  rateLimit?: { max: number; windowSec: number; key?: 'ip' | 'user' };
  upload?: { field: string; maxCount?: number; maxSizeMb?: number; accept?: RegExp };
}

export interface Ctx<B, Q, P> {
  req: Request;
  res: Response;
  body: B;
  query: Q;
  params: P;
  user: AuthUser | null;
  /** Non-null when auth is required. */
  me: AuthUser;
  dealer: DealerCtx;
  files: Express.Multer.File[];
  meta: { ip: string | undefined; userAgent: string | undefined };
}

export interface RegisteredRoute {
  method: Method;
  path: string;
  tag: string;
  options: RouteOptions<ZodType, ZodType, ZodType>;
}

export const registry: RegisteredRoute[] = [];

const memoryUpload = (o: NonNullable<RouteOptions<ZodType, ZodType, ZodType>['upload']>) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: (o.maxSizeMb ?? 10) * 1024 * 1024, files: o.maxCount ?? 1 },
    fileFilter: (_req, file, cb) => {
      if (o.accept && !o.accept.test(file.mimetype)) return cb(badRequest(`Unsupported file type: ${file.mimetype}`));
      cb(null, true);
    },
  }).array(o.field, o.maxCount ?? 1);

function parse<T extends ZodType>(schema: T | undefined, data: unknown, where: string) {
  if (!schema) return data;
  const r = schema.safeParse(data);
  if (!r.success) {
    throw new AppError(400, 'VALIDATION_ERROR', `Invalid ${where}`, r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  }
  return r.data;
}

export function moduleRouter(prefix: string, tag: string) {
  const router = Router();

  function add(method: Method) {
    return function <B extends ZodType = ZodType<unknown>, Q extends ZodType = ZodType<unknown>, P extends ZodType = ZodType<unknown>>(
      path: string,
      options: RouteOptions<B, Q, P>,
      handler: (ctx: Ctx<z.infer<B>, z.infer<Q>, z.infer<P>>) => Promise<unknown> | unknown,
    ) {
      registry.push({ method, path: `${prefix}${path}`, tag, options: options as unknown as RouteOptions<ZodType, ZodType, ZodType> });
      const authMode = options.permission || options.dealer || options.phoneVerified ? 'required' : (options.auth ?? 'none');

      const chain: Array<(req: Request, res: Response, next: NextFunction) => unknown> = [];
      if (options.upload) chain.push(memoryUpload(options.upload as never));

      chain.push(async (req, res) => {
        const user = authMode === 'none' ? null : await resolveAuth(req);
        if (authMode === 'required' && !user) throw unauthorized();

        if (options.rateLimit) {
          const who = options.rateLimit.key === 'user' && user ? `u:${user.id}` : `ip:${req.ip}`;
          await hitRateLimit(`${method}:${prefix}${path}:${who}`, options.rateLimit.max, options.rateLimit.windowSec);
        }

        if (options.permission) {
          if (!hasPermission(user, options.permission)) throw forbidden();
          // MFA for privileged users (admins, finance, moderators…)
          if (user!.privileged && env.MFA_ENFORCED) {
            if (!user!.mfaEnabled) throw forbidden('Set up two-factor authentication to continue', 'MFA_SETUP_REQUIRED');
            if (!user!.mfaVerified) throw forbidden('Two-factor verification required', 'MFA_REQUIRED');
          }
        }
        if (options.phoneVerified && !user!.phoneVerified) {
          throw forbidden('Please verify your mobile number first', 'PHONE_NOT_VERIFIED');
        }

        let dealer: DealerCtx | undefined;
        if (options.dealer) {
          const dealerId = (req.get('x-dealer-id') ?? (req.query.dealerId as string | undefined)) || undefined;
          dealer = await resolveDealerCtx(user!.id, dealerId, options.dealer === true ? undefined : options.dealer);
        }

        const ctx: Ctx<z.infer<B>, z.infer<Q>, z.infer<P>> = {
          req,
          res,
          user,
          me: user as AuthUser,
          dealer: dealer as DealerCtx,
          params: parse(options.params, req.params, 'path parameters') as z.infer<P>,
          query: parse(options.query, req.query, 'query') as z.infer<Q>,
          body: parse(options.body, req.body ?? {}, 'request body') as z.infer<B>,
          files: (req.files as Express.Multer.File[] | undefined) ?? [],
          meta: { ip: req.ip, userAgent: req.get('user-agent') },
        };
        const result = await handler(ctx);
        if (res.headersSent) return;
        if (result === undefined) return void res.status(options.status ?? 204).end();
        res.status(options.status ?? 200).json(result);
      });

      router[method](path, ...chain);
    };
  }

  return { router, prefix, get: add('get'), post: add('post'), put: add('put'), patch: add('patch'), delete: add('delete') };
}

export type ModuleRouter = ReturnType<typeof moduleRouter>;

// ── Common schemas ─────────────────────────────────────────────
export const zId = z.uuid();
export const idParams = z.object({ id: z.uuid() });
export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export const paginate = (q: { page: number; pageSize: number }) => ({ skip: (q.page - 1) * q.pageSize, take: q.pageSize });
export const paged = <T>(items: T[], total: number, q: { page: number; pageSize: number }) => ({
  items,
  total,
  page: q.page,
  pageSize: q.pageSize,
  totalPages: Math.ceil(total / q.pageSize),
});
/** Rupee amount from a client, stored as paise. */
export const zRupees = z.coerce.number().positive().max(1_000_000_000);
export const zBool = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean());
export const zCsv = z.preprocess(
  (v) => (typeof v === 'string' ? v.split(',').filter(Boolean) : Array.isArray(v) ? v : undefined),
  z.array(z.string()).optional(),
);
