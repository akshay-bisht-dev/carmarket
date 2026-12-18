/**
 * Writes the OpenAPI 3.1 document to docs/api/openapi.json.
 * The spec is generated from the same route registry and Zod schemas that validate requests,
 * so it cannot drift from the implementation.
 *   npm run docs:openapi -w @carmarket/api
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import '../src/modules/index.js';
import { buildOpenApi } from '../src/lib/openapi.js';

const out = resolve(dirname(fileURLToPath(import.meta.url)), '../../../docs/api/openapi.json');
const spec = buildOpenApi() as { paths: Record<string, Record<string, unknown>> };
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(spec, null, 2) + '\n');
const ops = Object.values(spec.paths).reduce((n, p) => n + Object.keys(p).length, 0);
console.log(`Wrote ${out} (${Object.keys(spec.paths).length} paths, ${ops} operations)`);
process.exit(0);
