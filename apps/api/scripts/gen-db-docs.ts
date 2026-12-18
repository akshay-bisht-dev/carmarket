/**
 * Generates docs/database/erd.md (Mermaid ER diagrams per domain) and docs/database/data-dictionary.md
 * from prisma/schema.prisma plus the hand-written SQL in prisma/migrations.
 *   npm run docs:db -w @carmarket/api
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const schemaPath = resolve(here, '../prisma/schema.prisma');
const migDir = resolve(here, '../prisma/migrations');
const outDir = resolve(here, '../../../docs/database');
const src = readFileSync(schemaPath, 'utf8').split('\n');

interface Field { name: string; type: string; optional: boolean; list: boolean; column: string; attrs: string; note: string; relation: boolean; pk: boolean; unique: boolean; fk?: string[] }
interface Model { name: string; table: string; schema: string; section: string; note: string; fields: Field[]; indexes: string[] }
interface Enum { name: string; values: string[]; section: string }

const models: Model[] = [];
const enums: Enum[] = [];
const modelNames = new Set(src.filter((l) => /^model /.test(l)).map((l) => l.split(/\s+/)[1]));
const enumNames = new Set(src.filter((l) => /^enum /.test(l)).map((l) => l.split(/\s+/)[1]));
const snake = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

let section = 'General';
let pending: string[] = [];
for (let i = 0; i < src.length; i++) {
  const line = src[i];
  const sec = line.match(/^\/\/ ─+ (.+?) ─+/);
  if (sec) { section = sec[1].trim(); pending = []; continue; }
  if (/^\/\/\s?/.test(line)) { pending.push(line.replace(/^\/\/\s?/, '')); continue; }
  if (line.trim() === '') { pending = []; continue; }
  const head = line.match(/^(model|enum) (\w+) \{/);
  if (!head) continue;
  const body: string[] = [];
  for (i++; i < src.length && !/^\}/.test(src[i]); i++) body.push(src[i]);
  if (head[1] === 'enum') {
    enums.push({ name: head[2], section, values: body.map((l) => l.trim()).filter((l) => l && !l.startsWith('@@') && !l.startsWith('//')) });
    pending = [];
    continue;
  }
  const m: Model = { name: head[2], table: snake(head[2]), schema: 'marketplace', section, note: pending.join(' '), fields: [], indexes: [] };
  pending = [];
  let fieldNote: string[] = [];
  for (const raw of body) {
    const l = raw.trim();
    if (!l) continue;
    if (l.startsWith('//')) { fieldNote.push(l.replace(/^\/\/\s?/, '')); continue; }
    if (l.startsWith('@@')) {
      const map = l.match(/@@map\("([^"]+)"\)/); if (map) m.table = map[1];
      const sch = l.match(/@@schema\("([^"]+)"\)/); if (sch) m.schema = sch[1];
      const idx = l.match(/@@(unique|index|id)\(\[([^\]]+)\]/); if (idx) m.indexes.push(`${idx[1]} (${idx[2].trim()})`);
      continue;
    }
    const [code, ...cm] = l.split(/\s\/\/\s?/);
    const f = code.match(/^(\w+)\s+(\w+)(\[\])?(\?)?\s*(.*)$/);
    if (!f) continue;
    const [, name, type, list, opt, attrs] = f;
    const relation = modelNames.has(type);
    const col = attrs.match(/@map\("([^"]+)"\)/)?.[1] ?? name;
    const fk = attrs.match(/fields:\s*\[([^\]]+)\]/)?.[1].split(',').map((s) => s.trim());
    m.fields.push({ name, type, list: !!list, optional: !!opt, column: col, attrs: attrs.trim(), note: [...fieldNote, ...cm].join(' ').trim(), relation, pk: /@id\b/.test(attrs), unique: /@unique\b/.test(attrs), fk });
    fieldNote = [];
  }
  models.push(m);
}

// FK targets: scalar field -> model it references
const fkTarget = (m: Model, scalar: string) => m.fields.find((f) => f.relation && f.fk?.includes(scalar))?.type;

// Hand-written SQL rules from migrations
const sqlRules: Array<{ table: string; rule: string }> = [];
for (const dir of readdirSync(migDir).filter((d) => /^\d/.test(d)).sort()) {
  const sql = readFileSync(join(migDir, dir, 'migration.sql'), 'utf8');
  for (const m of sql.matchAll(/CREATE UNIQUE INDEX "(\w+)"\s+ON "\w+"\."(\w+)" \(([^)]+)\)\s+WHERE ([^;]+);/g)) sqlRules.push({ table: m[2], rule: `Partial unique index \`${m[1]}\` on ${m[3]} where ${m[4].trim()}` });
  for (const m of sql.matchAll(/CREATE TRIGGER "(\w+)"\s+BEFORE UPDATE OR DELETE ON "\w+"\."(\w+)"/g)) sqlRules.push({ table: m[2], rule: `Trigger \`${m[1]}\`: rows are append-only (UPDATE and DELETE raise an error)` });
  for (const m of sql.matchAll(/"\w+"\."(\w+)"\s+ADD CONSTRAINT "(\w+)"\s+CHECK \(([\s\S]*?)\);/g)) sqlRules.push({ table: m[1], rule: `Check \`${m[2]}\`: ${m[3].replace(/\s+/g, ' ').trim()}` });
  for (const m of sql.matchAll(/ADD CONSTRAINT "(\w+)" CHECK \(([^)]+\))\)?/g)) {
    const before = sql.slice(0, m.index); const t = [...before.matchAll(/ALTER TABLE "\w+"\."(\w+)"/g)].pop()?.[1];
    if (t && !sqlRules.some((r) => r.rule.includes(m[1]))) sqlRules.push({ table: t, rule: `Check \`${m[1]}\`: ${m[2].trim()}` });
  }
  for (const m of sql.matchAll(/ALTER TABLE "\w+"\."(\w+)" ADD COLUMN "(\w+)" tsvector/g)) sqlRules.push({ table: m[1], rule: `Generated \`${m[2]}\` tsvector column with GIN index for full-text search` });
}

// ── ERD: one Mermaid diagram per section so each stays readable ──
const sections = [...new Set(models.map((m) => m.section))];
const mType = (f: Field) => (enumNames.has(f.type) ? 'enum' : f.type === 'BigInt' ? 'bigint' : f.type.toLowerCase());
let erd = `# Entity-relationship diagrams\n\nGenerated from \`apps/api/prisma/schema.prisma\` by \`npm run docs:db -w @carmarket/api\`. Do not edit by hand.\n\n${models.length} tables in two PostgreSQL schemas (\`marketplace\`, \`cms\`). Each domain is drawn separately; relationships to tables in another domain are shown with that table as a bare box. Primary keys are UUIDs; money columns are BIGINT paise.\n\n`;
for (const s of sections) {
  const ms = models.filter((m) => m.section === s);
  const names = new Set(ms.map((m) => m.name));
  const lines: string[] = ['erDiagram'];
  const seen = new Set<string>();
  for (const m of ms) {
    lines.push(`  ${m.name} {`);
    for (const f of m.fields.filter((x) => !x.relation)) {
      const key = f.pk ? ' PK' : fkTarget(m, f.name) ? ' FK' : f.unique ? ' UK' : '';
      lines.push(`    ${mType(f)} ${f.name}${key}`);
    }
    lines.push('  }');
  }
  for (const m of ms) for (const f of m.fields.filter((x) => x.relation && x.fk)) {
    const k = `${f.type}-${m.name}-${f.name}`;
    if (seen.has(k)) continue; seen.add(k);
    const back = models.find((x) => x.name === f.type)?.fields.find((x) => x.type === m.name && x.relation && !x.fk);
    const many = back ? back.list : true;
    const left = f.optional ? '|o' : '||';
    lines.push(`  ${f.type} ${left}--${many ? 'o{' : 'o|'} ${m.name} : "${f.name}"`);
    if (!names.has(f.type)) names.add(f.type);
  }
  erd += `## ${s}\n\n\`\`\`mermaid\n${lines.join('\n')}\n\`\`\`\n\n`;
}

// ── Data dictionary ──
let dd = `# Data dictionary\n\nGenerated from \`apps/api/prisma/schema.prisma\` and \`apps/api/prisma/migrations\` by \`npm run docs:db -w @carmarket/api\`. Do not edit by hand.\n\nConventions: UUID primary keys (\`gen_random_uuid\` via Prisma \`uuid()\`), snake_case tables and columns, timestamps in UTC (\`timestamptz\`), money as BIGINT **paise** (₹1 = 100 paise), and private data (registration numbers, VINs, MFA secrets) encrypted with AES-256-GCM before storage.\n\n## Contents\n\n`;
for (const s of sections) dd += `- **${s}**: ${models.filter((m) => m.section === s).map((m) => `[${m.table}](#${m.table})`).join(', ')}\n`;
dd += `- [Enumerations](#enumerations)\n\n`;
for (const s of sections) {
  dd += `## ${s}\n\n`;
  for (const m of models.filter((x) => x.section === s)) {
    dd += `### ${m.table}\n\n\`${m.schema}.${m.table}\` (Prisma model \`${m.name}\`)${m.note ? ` — ${m.note}` : ''}\n\n| Column | Type | Null | Key / default | Description |\n|---|---|---|---|---|\n`;
    for (const f of m.fields.filter((x) => !x.relation)) {
      const db = f.attrs.match(/@db\.(\w+(\([^)]*\))?)/)?.[1];
      const t = `${enumNames.has(f.type) ? `enum ${f.type}` : db ? `${f.type} (${db})` : f.type}${f.list ? '[]' : ''}`;
      const keys = [f.pk && 'PK', f.unique && 'unique', fkTarget(m, f.name) && `FK → ${models.find((x) => x.name === fkTarget(m, f.name))?.table}`, f.attrs.match(/@default\(([^)]*\)?)\)/)?.[1] && `default ${f.attrs.match(/@default\(([^)]*\)?)\)/)![1]}`, /@updatedAt/.test(f.attrs) && 'auto-updated'].filter(Boolean).join(', ');
      dd += `| \`${f.column}\` | ${t} | ${f.optional ? 'yes' : 'no'} | ${keys || ''} | ${f.note.replace(/\|/g, '\\|')} |\n`;
    }
    const rules = sqlRules.filter((r) => r.table === m.table).map((r) => r.rule);
    if (m.indexes.length || rules.length) dd += `\n${m.indexes.map((x) => `- ${x.startsWith('unique') ? 'Unique' : x.startsWith('id') ? 'Composite primary key' : 'Index'}: ${x.replace(/^\w+ /, '')}`).join('\n')}${m.indexes.length && rules.length ? '\n' : ''}${rules.map((r) => `- ${r}`).join('\n')}\n`;
    const rels = m.fields.filter((f) => f.relation && !f.fk).map((f) => `\`${models.find((x) => x.name === f.type)?.table}\`${f.list ? ' (many)' : ''}`);
    if (rels.length) dd += `\nReferenced by: ${[...new Set(rels)].join(', ')}\n`;
    dd += '\n';
  }
}
dd += `## Enumerations\n\n| Enum | Values |\n|---|---|\n${enums.map((e) => `| \`${e.name}\` | ${e.values.map((v) => `\`${v}\``).join(', ')} |`).join('\n')}\n`;

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'erd.md'), erd);
writeFileSync(join(outDir, 'data-dictionary.md'), dd);
console.log(`Wrote ${models.length} tables, ${enums.length} enums, ${sqlRules.length} SQL rules to ${outDir}`);
