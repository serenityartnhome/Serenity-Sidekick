// Run: node --test tests/game.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { questCount, ladder, milestones, monthOverview, missions, salesGoal, contentGoals } from '../site/js/plan/game.js';
import { plan } from '../site/js/plan/planStore.js';
import { questHome, playerCard } from '../site/js/views/gameViews.js';
import { todayPage } from '../site/js/views/homeViews.js';
import { SAMPLE_TASKS, SAMPLE_TEAM } from './fixtures/tasks.js';

const clean = (html) => html.replace(/<[^>]*>/g, ' ');
const bad = /\bundefined\b|\bNaN\b|\[object Object\]|Invalid Date/;
const task = (status, owner = 'Ben', due = '2026-12-01') => ({ id: `${status}-${owner}-${due}-${Math.random()}`, title: 'Sample', owner, due, status });
// Ten days of this month ($480, 200 visits, 4 orders a day) and all of last month ($400, 200 visits, 3 orders a day)
const dayRows = (month, days, total, orders) => Array.from({ length: days }, (_, i) => ({ date: `${month}-${String(i + 1).padStart(2, '0')}`, total, sessions: 200, orders }));
const DAILY = [...dayRows('2026-11', 30, 400, 3), ...dayRows('2026-12', 10, 480, 4)];
const realState = (orders = [], shopifyDaily = DAILY) => ({ data: { source: { shopify: 'connector' }, orders, shopifyDaily }, targets: { monthlyRevenueTarget: 10000 } });
const MODEL = {
  range: { since: '2026-11-11', until: '2026-12-10' },
  clarity: { mtdRevenue: 4800, mtdSpend: 1440, mtdMer: 0.3, monthStart: '2026-12-01' },
  goals: { breakEvenMer: 0.5, merCeiling: 0.35, targetMer: 0.25 },
};

test('quests: finished and open tasks are counted for one person', () => {
  assert.deepEqual(questCount([task('Done'), task('Done'), task('To do'), task('Doing'), task('Done', 'Ana')], 'Ben'), { done: 2, open: 2 });
  assert.deepEqual(questCount([], 'Ben'), { done: 0, open: 0 });
});

test('ladders: each step passed is one level, with progress to the next', () => {
  assert.deepEqual(ladder(0.5, [1, 2, 3, 4]), { level: 1, levels: 5, next: 1, pct: 50 });
  assert.deepEqual(ladder(3, [1, 2, 3, 4]), { level: 4, levels: 5, next: 4, pct: 0 });
  assert.deepEqual(ladder(9, [1, 2, 3, 4]), { level: 5, levels: 5, next: null, pct: 100 });
  // Lower is better (MER): 0.5 has passed nothing, 0.3 has passed 0.45 and is half way to 0.15
  assert.deepEqual(ladder(0.5, [0.45, 0.15], true), { level: 1, levels: 3, next: 0.45, pct: 90 });
  assert.deepEqual(ladder(0.3, [0.45, 0.15], true), { level: 2, levels: 3, next: 0.15, pct: 50 });
  assert.equal(ladder(0.1, [0.45, 0.15], true).level, 3);
});

test('milestones: levels come from real numbers only', () => {
  const M = MODEL;
  const [rpv, rev, mer] = milestones(M, realState());
  assert.deepEqual([rpv.level, rpv.levels, rpv.next, rpv.pct, rpv.name], [3, 5, 3, 40, 'Workable']);
  assert.deepEqual([rev.level, rev.levels, rev.next], [2, 6, 5000]);
  assert.deepEqual([mer.level, mer.levels, mer.next, mer.name], [3, 4, 0.25, 'Inside your profit range']);
  // Target reached is level 4
  assert.equal(milestones({ ...M, clarity: { ...M.clarity, mtdRevenue: 10000 } }, realState())[1].level, 4);
  // Equal steps merge: with the ceiling at the target there are 3 MER levels, and 0.2 is the top
  const merged = milestones({ ...M, clarity: { ...M.clarity, mtdMer: 0.2 }, goals: { breakEvenMer: 0.5, merCeiling: 0.25, targetMer: 0.25 } }, realState())[2];
  assert.deepEqual([merged.level, merged.levels, merged.name], [3, 3, 'On target']);
  // Nothing is guessed: demo data, no visits, no target, no spend and no sales all give no level
  assert.ok(milestones(M, { data: { source: { shopify: 'demo' } }, targets: { monthlyRevenueTarget: 10000 } }).every((m) => m.value === null && m.why));
  assert.equal(milestones(M, realState([], DAILY.map((d) => ({ ...d, sessions: 0 }))))[0].value, null);
  assert.equal(milestones(M, { data: { source: { shopify: 'csv' }, shopifyDaily: DAILY }, targets: {} })[1].value, null);
  assert.equal(milestones({ ...M, clarity: { mtdRevenue: 4800, mtdSpend: 0, mtdMer: 0 } }, realState())[2].value, null);
  assert.equal(milestones({ ...M, clarity: { mtdRevenue: 0, mtdSpend: 50, mtdMer: Infinity } }, realState())[2].value, null);
  assert.ok(milestones({}, {}).every((m) => m.value === null));
});

test('the month overview compares this month so far with the same days last month', () => {
  const o = monthOverview(MODEL, realState());
  assert.deepEqual([o.revenue, o.sessions, o.orders], [4800, 2000, 40]);
  assert.equal(o.rpv, 2.4);
  assert.equal(o.cr, 0.02);
  assert.ok(Math.abs(o.change.revenue - 0.2) < 1e-9 && Math.abs(o.change.rpv - 0.2) < 1e-9 && Math.abs(o.change.cr - 0.005) < 1e-9);
  // Last month only partly loaded: the figures stay, the changes are left out
  assert.equal(monthOverview(MODEL, realState([], DAILY.filter((d) => d.date >= '2026-11-15'))).change, null);
  // No real sales, or no daily rows: nothing at all
  assert.equal(monthOverview(MODEL, { data: { source: { shopify: 'demo' }, shopifyDaily: DAILY } }), null);
  assert.equal(monthOverview(MODEL, realState([], [])), null);
  assert.equal(monthOverview({}, {}), null);
});

test('urgent missions count customers we owe a reply, unsent orders and overdue tasks', () => {
  const day = '2026-12-10';
  const m = missions({
    day, who: 'Ben',
    inquiries: [
      { status: 'New', last_at: '2026-12-08T02:00:00Z' }, { status: 'Working on it', last_at: '2026-12-09T02:00:00Z' },
      { status: 'Waiting on customer', last_at: '2026-12-01T02:00:00Z' }, { status: 'Done', last_at: '2026-11-01T02:00:00Z' },
    ],
    orders: [
      { name: '#1', createdAt: '2026-12-07T01:00:00Z', ship: { status: 'UNFULFILLED' } },
      { name: '#2', createdAt: '2026-12-09T01:00:00Z', ship: { status: 'FULFILLED' } },
    ],
    tasks: [task('To do', 'Ben', '2026-12-01'), task('Done', 'Ben', '2026-12-01'), task('To do', 'Ana', '2026-12-01'), task('To do', 'Ben', '2026-12-20')],
  });
  assert.equal(m.waiting.count, 2);
  assert.equal(m.waiting.oldestDays, 2);
  assert.deepEqual(m.packing, { count: 1, oldestDays: 3 });
  assert.equal(m.overdue.count, 1);
  // No shipping status in the pull: packing is unknown, not "all sent"
  assert.equal(missions({ day, orders: [{ name: '#3', createdAt: '2026-12-09T01:00:00Z' }] }).packing, null);
});

test('the sales bar only shows for real sales data with a target', () => {
  const M = { clarity: { mtdRevenue: 4800, monthStart: '2026-12-01' } };
  assert.deepEqual(salesGoal(M, realState()), { revenue: 4800, target: 10000, pct: 48, reached: false, monthStart: '2026-12-01' });
  assert.equal(salesGoal({ clarity: { mtdRevenue: 12000 } }, realState()).pct, 100);
  assert.equal(salesGoal(M, { data: { source: { shopify: 'demo' } }, targets: { monthlyRevenueTarget: 10000 } }), null);
  assert.equal(salesGoal(M, { data: { source: { shopify: 'none' } }, targets: { monthlyRevenueTarget: 10000 } }), null);
  assert.equal(salesGoal(M, { data: { source: { shopify: 'csv' } }, targets: { monthlyRevenueTarget: 0 } }), null);
});

test('content targets: only formats with a target set', () => {
  const items = [{ format: 'Reel', status: 'Live', publish_on: '2026-12-03' }, { format: 'Reel', status: 'Drafting', due: '2026-12-09' }, { format: 'Reel', status: 'Live', publish_on: '2026-11-03' }];
  const goals = contentGoals(items, [{ month: '2026-12', format: 'Reel', target: 4 }, { month: '2026-12', format: 'Carousel', target: 0 }], '2026-12');
  assert.deepEqual(goals, [{ format: 'Reel', live: 1, target: 4, pct: 25 }]);
});

test('the game home renders from the plan with no stray values, and keeps the page working', () => {
  const was = { tasks: plan.tasks, me: plan.me, team: plan.team, inquiries: plan.inquiries, idea_wall: plan.idea_wall, items: plan.items, targets: plan.targets };
  plan.team = SAMPLE_TEAM.map((m) => ({ ...m }));
  plan.tasks = SAMPLE_TASKS.map((t, i) => ({ id: `t${i}`, ...t }));
  plan.inquiries = [{ id: 'q1', status: 'New', last_at: new Date().toISOString() }];
  plan.idea_wall = []; plan.items = []; plan.targets = [];
  plan.me = 'Ben';
  const M = MODEL;
  const orders = [{ name: '#1', createdAt: new Date().toISOString(), value: 80, ship: { status: 'UNFULFILLED' } }];
  for (const state of [realState(orders), { data: { source: { shopify: 'demo' } }, targets: {} }, {}]) {
    const html = questHome(M, state, {});
    assert.ok(!bad.test(clean(html)), clean(html).match(bad)?.[0]);
    assert.match(html, /Monthly overview/);
    assert.match(html, /Milestones/);
    assert.match(html, /data-pact="new" data-table="tasks"/, 'a quest can still be added');
    assert.match(html, /data-task="t\d+"/, 'quests can still be ticked off');
  }
  const real = questHome(M, realState(orders), {});
  assert.match(real, /role="progressbar"/);
  assert.match(real, /1 customer waiting for a reply/);
  assert.match(real, /1 order to pack/);
  assert.match(clean(real), /\$4,800 of \$10,000/);
  assert.doesNotMatch(questHome(M, { data: { source: { shopify: 'demo' } }, targets: { monthlyRevenueTarget: 10000 } }, {}), /\$4,800/, 'demo sales never show as progress');
  assert.match(clean(real), /\$2\.40/);
  assert.match(clean(real), /Level 3 of 5/);
  assert.match(clean(real), /\+20%/);
  assert.match(clean(real), /\+0\.5 pp/);
  assert.match(clean(real), /30\.0%/);
  assert.doesNotMatch(real, /\bXP\b/);
  assert.doesNotMatch(questHome(M, { data: { source: { shopify: 'demo' } }, targets: { monthlyRevenueTarget: 10000 } }, {}), /Level \d|\+20%/, 'demo numbers never earn a level');
  const count = questCount(plan.tasks, 'Ben');
  assert.match(playerCard('Ben'), new RegExp(`${count.done} finished`));
  assert.ok(!bad.test(clean(playerCard('Ben'))));
  // The normal Today page does not change
  const normal = todayPage(M, realState(orders), {});
  assert.doesNotMatch(normal, /XP|quest|g-home/i);
  Object.assign(plan, was);
});

test('game styles only apply once the viewer switches the game view on', () => {
  for (const file of ['game.css', 'game-paper.css', 'game-pastel.css', 'game-desktop.css']) {
    const css = readFileSync(new URL(`../site/css/${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = css.replace(/@media[^{]*\{/g, '').split('}').map((r) => r.split('{')[0].trim()).filter(Boolean).flatMap((s) => s.split(',').map((x) => x.trim()));
    for (const s of selectors) assert.ok(s.startsWith(':root[data-game'), `${file}: unscoped selector: ${s}`);
    // The app's layout variables (menu width, page padding) are not colours: the game styles must leave them alone
    assert.doesNotMatch(css, /--(side|pad|h|ease)\s*:/, `${file}: a layout variable is overridden`);
  }
  // Each look only speaks for itself, so switching style never mixes two looks
  for (const look of ['paper', 'pastel', 'desktop']) {
    const css = readFileSync(new URL(`../site/css/game-${look}.css`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(css, /:root\[data-game\]/, `game-${look}.css has a rule for every look`);
    assert.ok(!css.split('data-game="').slice(1).some((x) => !x.startsWith(look)), `game-${look}.css styles another look`);
  }
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  assert.match(html, /id="game"/);
  assert.equal((html.match(/data-skin="/g) || []).length, 4, 'four styles to pick from');
  assert.doesNotMatch(html, /data-game/, 'the normal view is the default');
});

test('game calendar: kinds can be switched off and a full day shows "+N more"; the normal calendar is unchanged', async () => {
  const { calendar } = await import('../site/js/views/calendarViews.js');
  const month = new Date().toISOString().slice(0, 7), on = `${month}-15`;
  plan.team = SAMPLE_TEAM.map((m) => ({ ...m })); plan.me = 'Ben';
  plan.tasks = Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, title: `Quest number ${i}`, owner: 'Ben', due: on, status: 'To do' }));
  plan.items = []; plan.idea_wall = []; plan.launches = [];
  plan.key_dates = [{ id: 'k1', name: 'Market day', on_date: `${month}-16`, notes: '' }];
  const ui = (extra) => ({ calView: 'month', teamMonth: month, folds: {}, ...extra });
  const normal = calendar({}, {}, ui({}));
  assert.doesNotMatch(normal, /g-kinds|cal-more/, 'the normal calendar has no game controls');
  assert.equal((normal.match(/class="cal-ev k-task/g) || []).length, 6, 'the normal calendar shows every task');
  const game = calendar({}, {}, ui({ game: true }));
  assert.equal((game.match(/class="cal-ev k-task/g) || []).length, 3, 'a full day shows three entries');
  assert.match(game, /\+3 more/, 'and says how many more there are');
  assert.match(game, /data-pact="cal-kind" data-v="task" aria-pressed="true"/);
  const noTasks = calendar({}, {}, ui({ game: true, calHide: ['task'] }));
  assert.doesNotMatch(noTasks, /class="cal-ev k-task/, 'tasks switched off are not drawn');
  assert.match(noTasks, /Market day/, 'other kinds stay');
  assert.match(noTasks, /data-v="task" aria-pressed="false"/);
});
