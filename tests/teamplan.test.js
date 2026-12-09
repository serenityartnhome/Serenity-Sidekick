// Run: node --test tests/teamplan.test.js
// The saved team plan (site/data/team-plan.json) is uploaded to Supabase on the first
// sign-in. These checks read supabase/schema.sql and make sure every row would be accepted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { TABLES, importRows } from '../site/js/plan/planStore.js';

const sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
const FILE = new URL('../site/data/team-plan.json', import.meta.url);

// { table: { column: { type, notNull, hasDefault, allowed } } } from the create and alter statements
function schema() {
  const out = {};
  for (const [, table, body] of sql.matchAll(/create table if not exists public\.(\w+) \(\n([\s\S]*?)\n\);/g)) {
    out[table] = {};
    for (const line of body.split('\n')) {
      const m = line.match(/^\s+(\w+) (text|uuid|date|timestamptz|numeric|int|boolean|jsonb)\b(.*)$/);
      if (!m) continue;
      const allowed = m[3].match(/in \(([^)]*)\)/)?.[1].split(',').map((v) => v.trim().replace(/^'|'$/g, ''));
      out[table][m[1]] = { type: m[2], notNull: /not null|primary key/.test(m[3]), hasDefault: /default/.test(m[3]), allowed };
    }
  }
  for (const [, table, col, type] of sql.matchAll(/alter table public\.(\w+) add column if not exists (\w+) (\w+)/g)) out[table][col] = { type };
  for (const [, table, col] of sql.matchAll(/alter table public\.(\w+) alter column (\w+) drop not null/g)) out[table][col].notNull = false;
  return out;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

test('the schema has every table the dashboard uses, plus the shared pulls', () => {
  const s = schema();
  for (const t of [...TABLES, 'pulls']) assert.ok(s[t], `schema.sql has no table ${t}`);
  for (const list of sql.matchAll(/foreach t in array array\[([^\]]*)\]/g)) assert.ok(list[1].includes("'pulls'"), 'pulls needs the trigger, the team-only rule and live updates');
  assert.equal(s.team.research_cap.notNull, false, 'a person can have no research hours');
});

test('every row of the saved team plan fits the Supabase tables', { skip: !existsSync(FILE) && 'no team plan in the repo' }, () => {
  const file = JSON.parse(readFileSync(FILE, 'utf8'));
  const s = schema();
  assert.ok(!('me' in file), 'who is signed in stays out of the tracked file');
  for (const t of TABLES.filter((x) => x !== 'team')) {
    const seen = new Set();
    for (const row of importRows(file.tables[t] || [])) {
      const at = `${t} "${row.title || row.name || row.id}"`;
      assert.match(String(row.id), UUID, `${at}: id is not a uuid`);
      assert.ok(!seen.has(row.id), `${at}: id used twice`);
      seen.add(row.id);
      for (const [col, value] of Object.entries(row)) {
        const def = s[t][col];
        assert.ok(def, `${at}: no column ${col} in schema.sql`);
        if (def.allowed) assert.ok(def.allowed.includes(value), `${at}: ${col} "${value}" is not allowed`);
        if (def.type === 'date') assert.match(value, DATE, `${at}: ${col} is not a date`);
        if (def.type === 'uuid') assert.match(value, UUID, `${at}: ${col} is not a uuid`);
        if (def.type === 'boolean') assert.equal(typeof value, 'boolean', `${at}: ${col}`);
        if (def.type === 'int' || def.type === 'numeric') assert.ok(Number.isFinite(Number(value)), `${at}: ${col} is not a number`);
      }
      for (const [col, def] of Object.entries(s[t])) if (def.notNull && !def.hasDefault) assert.ok(col in row, `${at}: ${col} is required`);
    }
  }
  const pairs = (file.tables.targets || []).map((r) => `${r.month} ${r.format}`);
  assert.equal(new Set(pairs).size, pairs.length, 'targets: one row per month and format');
});
