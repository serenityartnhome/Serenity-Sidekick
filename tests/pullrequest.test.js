// Run: node --test tests/pullrequest.test.js
// Pull data from the hosted copy: a request in Supabase that a computer with Claude Code takes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shouldClaim, alreadyAnswered, pullView, fromLocalPull } from '../site/js/plan/pullRequest.js';

const T = Date.parse('2026-12-14T10:00:00+10:00');
const at = (min) => new Date(T + min * 60e3).toISOString();

test('a waiting request is taken for a day, then forgotten', () => {
  const req = { status: 'waiting', requestedBy: 'Sam', requestedAt: at(0) };
  assert.equal(shouldClaim(req, T + 5 * 60e3), true);
  assert.equal(shouldClaim(req, T + 25 * 36e5), false);
  assert.equal(pullView(req, T + 25 * 36e5), null);
  for (const status of ['running', 'done', 'failed', 'cancelled']) assert.equal(shouldClaim({ ...req, status }, T), false);
  assert.equal(shouldClaim(null, T), false);
});

test('numbers newer than the request answer it', () => {
  const req = { status: 'waiting', requestedAt: at(0) };
  assert.equal(alreadyAnswered(req, at(3)), true);
  assert.equal(alreadyAnswered(req, at(-3)), false);
  assert.equal(alreadyAnswered(req, null), false);
  assert.equal(alreadyAnswered({ ...req, status: 'running' }, at(3)), false);
});

test('waiting: spinner first, then "no computer is on"', () => {
  const req = { status: 'waiting', requestedBy: 'Sam', requestedAt: at(0) };
  const soon = pullView(req, T + 20e3);
  assert.deepEqual([soon.running, soon.waiting, soon.late, soon.by], [true, true, false, 'Sam']);
  assert.equal(pullView(req, T + 5 * 60e3).late, true);
});

test('running shows the step, and a pull that went quiet is reported as stopped', () => {
  const req = { status: 'running', by: 'Kim', startedAt: at(0), step: 'Meta: ads get ad entities', calls: 7 };
  const v = pullView(req, T + 4 * 60e3);
  assert.deepEqual([v.running, v.step, v.calls, v.by, v.shared], [true, 'Meta: ads get ad entities', 7, 'Kim', true]);
  const stopped = pullView(req, T + 50 * 60e3);
  assert.deepEqual([stopped.running, stopped.ok], [false, false]);
  assert.equal(pullView(req, T + 3 * 36e5), null);
});

test('a finished pull stays on screen for a while, a cancelled one never shows', () => {
  const done = { status: 'done', by: 'Kim', startedAt: at(0), finishedAt: at(8), message: 'MER 3.1' };
  assert.deepEqual([pullView(done, T + 10 * 60e3).ok, pullView(done, T + 10 * 60e3).message], [true, 'MER 3.1']);
  assert.equal(pullView(done, T + 60 * 60e3), null);
  assert.equal(pullView({ ...done, status: 'failed' }, T + 10 * 60e3).ok, false);
  assert.equal(pullView({ status: 'cancelled', requestedAt: at(0) }, T), null);
  assert.equal(pullView(null, T), null);
});

test("a computer's own pull is reported in the same shape, keeping who asked", () => {
  const asked = { status: 'running', requestedBy: 'Sam', requestedAt: at(-1), by: 'Kim' };
  const running = fromLocalPull({ running: true, startedAt: at(0), step: 'Shopify: graphql query', calls: 3 }, 'Kim', asked);
  assert.deepEqual(running, { requestedBy: 'Sam', requestedAt: at(-1), status: 'running', by: 'Kim', startedAt: at(0), step: 'Shopify: graphql query', calls: 3 });
  const done = fromLocalPull({ running: false, ok: true, startedAt: at(0), finishedAt: at(6), message: 'ok' }, 'Kim', running);
  assert.equal(done.status, 'done');
  assert.equal(done.requestedBy, 'Sam');
  assert.equal(pullView(done, T + 7 * 60e3).ok, true);
  // a pull nobody asked for carries no requester, and an old finished request isn't inherited
  assert.equal(fromLocalPull({ running: true, startedAt: at(0) }, 'Kim', done).requestedBy, undefined);
  assert.equal(fromLocalPull({ running: false, ok: false, startedAt: at(0), finishedAt: at(1) }, 'Kim', null).status, 'failed');
});

test('the database accepts a request row', () => {
  const sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  assert.match(sql.split('public.pulls (')[1].split(');')[0], /'request'/);
  assert.match(sql, /add constraint pulls_key_check check \(key in \('connector', 'store', 'request'\)\)/);
});
