// Run: node --test tests/planner.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  weekOf, weekBuckets, launchSummary, nextLaunch, upcomingDates, refreshSuggestions, planBy, daysBetween,
  outlierScore, isOneInTen, staleResearch, ideasByKind, trendState, researchHours, hookRows, auditSummary,
  brainstormMonth, monthPlan, reviewQueue, ageTone,
} from '../site/js/plan/planner.js';
import { plan } from '../site/js/plan/planStore.js';
import * as planViews from '../site/js/views/planViews.js';
import * as researchViews from '../site/js/views/researchViews.js';
import { editor } from '../site/js/plan/planUi.js';
import { SAMPLE_TEAM } from './fixtures/tasks.js';
import { SEED_DATES, SEED_STRATEGY, DEFAULT_TARGETS, exampleData } from '../site/js/plan/planSeed.js';
import { computeAll } from '../site/js/core/engine.js';
import { buildDemo } from '../site/js/core/demo.js';
import { DEFAULT_COSTS, DEFAULT_TARGETS as PERF_TARGETS, DEFAULT_SETTINGS, DEFAULT_NAMING } from '../site/js/core/config.js';
import { today } from '../site/js/core/util.js';

const item = (o) => ({ id: o.title, channel: 'Social', status: 'Idea', due: null, launch_id: null, ...o });
const freshModel = () => computeAll(buildDemo(30), { costs: structuredClone(DEFAULT_COSTS), targets: structuredClone(PERF_TARGETS), settings: structuredClone(DEFAULT_SETTINGS), naming: structuredClone(DEFAULT_NAMING), history: null, experiments: [] });
let n = 0;
const newId = () => `id-${++n}`;

test('week runs Monday to Sunday', () => {
  assert.deepEqual(weekOf('2026-10-28'), { start: '2026-10-26', end: '2026-11-01' });
  assert.deepEqual(weekOf('2026-11-01'), { start: '2026-10-26', end: '2026-11-01' });
});

test('my queue: sent back, late, this week, next week; scheduled work is never late', () => {
  const items = [
    item({ title: 'late post', due: '2026-10-20', owner: 'A' }),
    item({ title: 'late but scheduled', due: '2026-10-20', status: 'Scheduled', owner: 'A' }),
    item({ title: 'sent back', due: '2026-10-20', status: 'Drafting', review_note: 'Tighten the hook', owner: 'A' }),
    item({ title: 'due friday', due: '2026-10-30', status: 'Drafting', owner: 'A' }),
    item({ title: 'next tuesday', due: '2026-11-03', owner: 'A' }),
    item({ title: 'someone else', due: '2026-10-29', owner: 'B' }),
  ];
  const b = weekBuckets(items, '2026-10-28', 'A');
  assert.deepEqual(b.sentBack.map((i) => i.title), ['sent back']);
  assert.deepEqual(b.late.map((i) => i.title), ['late post']);
  assert.deepEqual(b.thisWeek.map((i) => i.title), ['due friday']);
  assert.deepEqual(b.nextWeekItems.map((i) => i.title), ['next tuesday']);
  assert.equal(weekBuckets(items, '2026-10-28').thisWeek.length, 2);
});

test('review queue is oldest first, with amber/red age bands', () => {
  const q = reviewQueue([
    item({ title: 'new', status: 'Review', status_since: '2026-10-28T01:00:00Z' }),
    item({ title: 'old', status: 'Review', status_since: '2026-10-23T01:00:00Z' }),
    item({ title: 'not in review', status: 'Drafting' }),
  ], '2026-10-28');
  assert.deepEqual(q.map((i) => [i.title, i.age]), [['old', 5], ['new', 0]]);
  assert.deepEqual([ageTone(0), ageTone(2), ageTone(4)], ['good', 'warn', 'bad']);
});

test('monthly plan counts pieces in their publish month against format targets', () => {
  const targets = [{ month: '2026-11', format: 'Reel', target: 4 }];
  const mp = monthPlan([
    item({ title: 'a', format: 'Reel', status: 'Live', publish_on: '2026-11-02' }),
    item({ title: 'b', format: 'Reel', status: 'Scheduled', due: '2026-11-10' }),
    item({ title: 'c', format: 'Reel', status: 'Drafting', due: '2026-11-20' }),
    item({ title: 'd', format: 'Reel', status: 'Live', publish_on: '2026-10-30' }),
    item({ title: 'e', status: 'Idea', due: '2026-11-05' }),
  ], targets, '2026-11');
  const reel = mp.rows.find((r) => r.format === 'Reel');
  assert.deepEqual([reel.live, reel.scheduled, reel.inProgress, reel.target], [1, 1, 1, 4]);
  assert.equal(mp.unformatted, 1);
});

test('launch summary and next launch', () => {
  const l = { id: 'L1', launch_on: '2026-11-20', status: 'Planning' };
  const s = launchSummary(l, [item({ title: 'reel', launch_id: 'L1', status: 'Scheduled' }), item({ title: 'ad', channel: 'Ad', launch_id: 'L1', due: '2026-10-27' })], '2026-10-28');
  assert.deepEqual([s.ready, s.late, s.planBy, s.planByPassed, s.daysLeft], [1, 1, '2026-10-23', true, 23]);
  assert.deepEqual(s.missing, ['Blog', 'Email']);
  assert.equal(nextLaunch([{ id: 'a', launch_on: '2026-12-01', status: 'Planning' }, { id: 'b', launch_on: '2026-11-05', status: 'Launched' }], '2026-10-28').id, 'a');
});

test('key dates: plan now inside the 28-day window', () => {
  const up = upcomingDates(SEED_DATES, '2026-10-28');
  assert.equal(up.find((d) => d.name === 'Diwali').planNow, true);
  assert.equal(up.find((d) => d.name.startsWith('Lunar New Year')).planNow, false);
  assert.equal(planBy('2027-02-06'), '2027-01-09');
  assert.equal(daysBetween('2026-10-28', '2026-11-08'), 11);
});

test('outlier score and the 1/10 rule', () => {
  const r = (views, followers) => ({ data: { views, followers } });
  assert.equal(outlierScore(r(400000, 8000)), 50);
  assert.equal(isOneInTen(r(100000, 49999)), true);
  assert.equal(isOneInTen(r(99999, 1000)), false);
  assert.equal(isOneInTen(r(200000, 50000)), false);
  assert.equal(outlierScore(r(1000, 0)), 0);
});

test('research rules: stale, ideas by kind, trend expiry, hours', () => {
  const day = '2026-10-28';
  const research = [
    { id: 'r1', kind: 'outlier', created_at: '2026-09-01T00:00:00Z', owner: 'A', data: {} },
    { id: 'r2', kind: 'outlier', created_at: '2026-09-01T00:00:00Z', owner: 'A', data: {} },
    { id: 'r3', kind: 'trend', created_at: '2026-10-27T00:00:00Z', owner: 'A', data: { use_by: '2026-10-27', state: 'Use now', hours: 1.5 } },
    { id: 'r4', kind: 'question', created_at: '2026-09-01T00:00:00Z', archived: true, data: {} },
  ];
  const ideas = [{ id: 'i1', source_id: 'r2' }, { id: 'i2', source_id: null }];
  assert.deepEqual(staleResearch(research, ideas, day).map((r) => r.id), ['r1']);
  const k = ideasByKind(ideas, research);
  assert.equal(k.counts.outlier, 1);
  assert.equal(k.unsourced, 1);
  assert.deepEqual(trendState(research[2], day), { daysLeft: -1, state: 'Expired' });
  assert.deepEqual(researchHours(research, [{ name: 'A', research_cap: 3 }], day), [{ name: 'A', hours: 1.5, cap: 3 }]);
});

test('hook bank ranks own posts by 3-second hold; audit finds top and bottom posts', () => {
  const ex = exampleData('2026-10-28', newId);
  const rows = hookRows(ex.research, '7d');
  assert.equal(rows[0].r.title, 'Stop wearing your Pixiu like this');
  assert.equal(rows.at(-1).r.title, 'Today we are making a Pixiu bracelet');
  const a = auditSummary(ex.research, '2026-10-28');
  assert.equal(a.top[0].title, 'Stop wearing your Pixiu like this');
  assert.equal(a.bottom[0].title, 'Today we are making a Pixiu bracelet');
  assert.ok(a.formats.length >= 2);
});

test('brainstorm month counts ideas per format against targets', () => {
  const targets = Object.entries(DEFAULT_TARGETS).map(([format, target]) => ({ month: '2026-11', format, target }));
  const bm = brainstormMonth([{ month: '2026-11', format: 'Reel' }, { month: '2026-11', format: 'Reel' }, { month: '2026-12', format: 'Reel' }], targets, '2026-11');
  assert.equal(bm.total, 2);
  assert.equal(bm.target, Object.values(DEFAULT_TARGETS).reduce((a, b) => a + b, 0));
  assert.equal(bm.mix.find((m) => m.format === 'Reel').count, 2);
});

test('ad refresh suggestions come from the Refresh System and Marvel villains', () => {
  const M = freshModel();
  const expected = M.refresh.filter((r) => r.needTopUp).length + M.ads.filter((a) => a.marvel.key === 'villain' && a.active).length;
  assert.equal(refreshSuggestions(M).length, expected);
});

test('every planning screen and edit sheet renders without undefined/NaN, empty and with examples', () => {
  const M = freshModel();
  const day = today();
  const ui = { planFilter: {}, rFilter: {}, prodTab: 'All', detailTab: 'comments', hookWindow: '7d' };
  const screens = { ...planViews, ...researchViews };
  const names = ['research', 'outliers', 'trends', 'questions', 'hooks', 'audit', 'brainstorm', 'strategy', 'week', 'production', 'review', 'monthly', 'launches'];
  for (const withExamples of [false, true]) {
    for (const t of ['items', 'launches', 'ideas', 'research', 'key_dates', 'strategy', 'targets']) plan[t] = [];
    plan.team = SAMPLE_TEAM.map((m) => ({ ...m }));
    plan.me = 'Ben';
    plan.key_dates = SEED_DATES.map((d, i) => ({ id: `k${i}`, ...d }));
    plan.strategy = SEED_STRATEGY.map((s, i) => ({ id: `s${i}`, ...s }));
    if (withExamples) {
      const ex = exampleData(day, newId);
      for (const t of ['research', 'launches', 'ideas', 'items']) plan[t] = ex[t];
      plan.items[0].comments = [{ by: 'Ana', at: '2026-10-28T01:00:00Z', text: 'Looks good' }];
      plan.items[0].history = [{ by: 'Ana', at: '2026-10-28T01:00:00Z', text: 'Created' }];
    }
    for (const t of names) {
      for (const tab of t === 'production' ? ['All', 'Planning', 'Making', 'Review', 'Publishing'] : ['All']) {
        for (const win of t === 'hooks' ? ['48h', '7d'] : ['7d']) {
          const text = screens[t](M, {}, { ...ui, prodTab: tab, hookWindow: win, detailTab: withExamples ? 'history' : 'comments' }).replace(/<[^>]*>/g, ' ');
          assert.ok(!/\bundefined\b|\bNaN\b|\[object Object\]|Invalid Date/.test(text), `${t}/${tab}/${win} (${withExamples ? 'examples' : 'empty'}): ${(text.match(/.{40}(undefined|NaN|object Object|Invalid Date).{10}/) || [])[0]}`);
        }
      }
    }
  }
  // Edit sheet for every table and every research kind, new and existing
  const cases = [['items', plan.items[0].id], ['launches', plan.launches[0].id], ['ideas', plan.ideas[0].id], ['key_dates', 'k0'], ['strategy', 's0']]
    .concat(['outlier', 'trend', 'question', 'search', 'competitor', 'post'].map((k) => ['research', plan.research.find((r) => r.kind === k).id]));
  for (const [table, id] of cases) {
    const rec = plan[table].find((r) => r.id === id);
    for (const edit of [{ table, id: null, defaults: table === 'research' ? { kind: rec.kind } : {} }, { table, id }]) {
      const html = editor({ edit });
      assert.match(html, /class="sheet"/, `${table} editor`);
      assert.ok(!/\bundefined\b|\bNaN\b|\[object Object\]/.test(html.replace(/<[^>]*>/g, ' ')), `${table} editor text`);
    }
  }
});
