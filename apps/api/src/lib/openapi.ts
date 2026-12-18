import { z } from 'zod';
import { registry } from './route.js';

/** OpenAPI 3.1 document generated from the route registry and its Zod schemas. */
export function buildOpenApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  const toJson = (s: z.ZodType | undefined, io: 'input' | 'output' = 'input') => {
    if (!s) return undefined;
    try {
      return z.toJSONSchema(s, { io, unrepresentable: 'any' });
    } catch {
      return { type: 'object' };
    }
  };
  for (const r of registry) {
    const path = `/api/v1${r.path}`.replace(/:(\w+)/g, '{$1}');
    const o = r.options;
    const params: unknown[] = [];
    for (const m of path.matchAll(/\{(\w+)\}/g)) params.push({ name: m[1], in: 'path', required: true, schema: { type: 'string' } });
    const q = toJson(o.query) as { properties?: Record<string, unknown>; required?: string[] } | undefined;
    for (const [name, schema] of Object.entries(q?.properties ?? {})) params.push({ name, in: 'query', required: q?.required?.includes(name) ?? false, schema });
    const security =
      o.permission || o.dealer || o.phoneVerified || o.auth === 'required' ? [{ bearerAuth: [] }, { cookieAuth: [] }] : o.auth === 'optional' ? [{}, { bearerAuth: [] }] : [];
    const extras: string[] = [];
    if (o.permission) extras.push(`Requires permission \`${o.permission}\` (MFA for privileged roles).`);
    if (o.dealer) extras.push(`Dealer-scoped (send \`x-dealer-id\`)${typeof o.dealer === 'string' ? `; needs dealership permission \`${o.dealer}\`` : ''}.`);
    if (o.phoneVerified) extras.push('Requires a verified mobile number.');
    if (o.rateLimit) extras.push(`Rate limit: ${o.rateLimit.max} requests / ${o.rateLimit.windowSec}s.`);
    (paths[path] ??= {})[r.method] = {
      tags: [r.tag],
      summary: o.summary,
      description: [o.description, ...extras].filter(Boolean).join('\n\n') || undefined,
      parameters: params.length ? params : undefined,
      security,
      ...(o.upload
        ? { requestBody: { content: { 'multipart/form-data': { schema: { type: 'object', properties: { [o.upload.field]: { type: 'array', items: { type: 'string', format: 'binary' } } } } } } } }
        : o.body
          ? { requestBody: { required: true, content: { 'application/json': { schema: toJson(o.body) } } } }
          : {}),
      responses: {
        [String(o.status ?? 200)]: { description: 'Success' },
        400: { description: 'Validation error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        ...(security.length ? { 401: { description: 'Not signed in' }, 403: { description: 'Forbidden' } } : {}),
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'CarMarket API', version: '1.0.0', description: 'Automotive marketplace API. Money values are integers in paise (₹1 = 100 paise) unless a field is named in rupees.' },
    servers: [{ url: '/' }],
    components: {
      securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, cookieAuth: { type: 'apiKey', in: 'cookie', name: 'cm_at' } },
      schemas: { Error: { type: 'object', properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' }, details: {} } } } } },
    },
    paths,
  };
}
