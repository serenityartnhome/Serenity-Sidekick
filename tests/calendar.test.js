// Run: node --test tests/calendar.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarEvents, monthGrid, shiftMonth, toICS, gcalLink, taskDone, blankRecord, PLATFORMS } from '../site/js/plan/planner.js';
import { plan } from '../site/js/plan/planStore.js';
import { calendar } from '../site/js/views/calendarViews.js';
import { taskBoard } from '../site/js/views/boardViews.js';
import { drafter, channels, ask, askContext, embedUrl, smsInfo } from '../site/js/views/draftViews.js';
import { editor, login } from '../site/js/plan/planUi.js';
import { expandSocial } from '../site/js/sources/connector.js';
import { SEED_DATES } from '../site/js/plan/planSeed.js';
import { SAMPLE_TASKS, SAMPLE_TEAM } from './fixtures/tasks.js';
import { computeAll } from '../site/js/core/engine.js';
import { buildDemo } from '../site/js/core/demo.js';
import { DEFAULT_COSTS, DEFAULT_TARGETS, DEFAULT_SETTINGS, DEFAULT_NAMING } from '../site/js/core/config.js';

const clean = (html) => html.replace(/<[^>]*>/g, ' ');
const bad = /\bundefined\b|\bNaN\b|\[object Object\]|Invalid Date/;
const seedPlan = () => {
  for (const t of ['items', 'launches', 'ideas', 'research', 'key_dates', 'strategy', 'targets', 'drafts']) plan[t] = [];
  plan.team = SAMPLE_TEAM.map((m) => ({ ...m }));
  plan.tasks = SAMPLE_TASKS.map((t, i) => ({ id: `t${i}`, ...t }));
  plan.key_dates = SEED_DATES.map((d, i) => ({ id: `k${i}`, ...d }));
  plan.me = 'Ben';
};

test('the code holds no to-do list or ideas: the real ones live in Supabase', async () => {
  const seed = await import('../site/js/plan/planSeed.js');
  for (const k of ['SEED_TASKS', 'SEED_TASKS_V2', 'SEED_TASKS_V3', 'SEED_TASKS_V4', 'SEED_WALL']) assert.deepEqual(seed[k], [], k);
  const done = SAMPLE_TASKS.filter((t) => t.area === 'Sale');
  assert.ok(done.length === 4 && done.every((t) => t.due === '2026-11-17' && taskDone(t)));
});

test('calendar events are split by person; shared dates and unowned tasks show for everyone', () => {
  seedPlan();
  const all = calendarEvents(plan), ben = calendarEvents(plan, 'Ben'), cleo = calendarEvents(plan, 'Cleo');
  assert.ok(all.length > ben.length && ben.length > cleo.length);
  assert.ok(ben.every((e) => e.shared || !e.owner || e.owner === 'Ben'));
  assert.ok(cleo.some((e) => e.title === 'FAQs') && !ben.some((e) => e.title === 'FAQs'));
  assert.ok(cleo.some((e) => e.title.startsWith('Sale') && e.done), 'unowned tasks show on every calendar');
  assert.ok(cleo.some((e) => e.kind === 'date' && e.title === 'Christmas'));
  assert.deepEqual(all.map((e) => e.date), all.map((e) => e.date).sort());
});

test('month grid starts on Monday and covers the month', () => {
  const weeks = monthGrid('2026-11');
  assert.equal(weeks[0][0].date, '2026-10-26');
  assert.equal(weeks.at(-1)[6].date, '2026-12-06');
  assert.equal(weeks.flat().filter((d) => d.inMonth).length, 30);
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
});

test('.ics export: all-day events, stable ids, escaped text, folded lines, done marked', () => {
  seedPlan();
  const ics = toICS(calendarEvents(plan, 'Ana'), 'Serenity: Ana', '2026-11-26T05:00:00.000Z');
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, ics.match(/END:VEVENT/g).length);
  assert.match(ics, /UID:task-t\d+@serenity-dashboard/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261117\r\nDTEND;VALUE=DATE:20261118/);
  assert.match(ics, /SUMMARY:✓ Sale plan/);
  assert.match(ics, /DTSTAMP:20261126T050000Z/);
  assert.match(ics.replace(/\r\n /g, ''), /tier one\\, tier two\\, tier three\\; free shipping/);
  assert.ok(ics.split('\r\n').every((l) => l.length <= 75), 'no line over 75 characters');
  assert.ok(!ics.includes('FAQs'), "Cleo's task is not in Ana's file");
  const one = toICS([{ key: 'x', date: '2026-12-31', title: 'A, b; c', owner: '', done: false, notes: 'line 1\nline 2', kind: 'task' }], 'n', '2026-11-26T05:00:00.000Z');
  assert.ok(one.includes('SUMMARY:A\\, b\\; c'));
  assert.match(one, /DESCRIPTION:line 1\\nline 2/);
  assert.match(one, /DTEND;VALUE=DATE:20270101/);
});

test('Google Calendar link carries the title, an all-day date range and the notes', () => {
  const url = new URL(gcalLink({ title: 'FAQs', owner: 'Cleo', date: '2026-12-07', notes: 'For the site' }));
  assert.equal(url.searchParams.get('text'), 'FAQs (Cleo)');
  assert.equal(url.searchParams.get('dates'), '20261207/20261208');
  assert.equal(url.searchParams.get('details'), 'For the site');
});

test('platforms are the linked channels only', () => {
  assert.deepEqual(PLATFORMS, ['Instagram', 'TikTok', 'Blog', 'Meta Ads', 'Website', 'Klaviyo']);
});

test('SMS counter and post embeds', () => {
  assert.deepEqual(smsInfo(''), { chars: 0, parts: 0 });
  assert.deepEqual(smsInfo('a'.repeat(160)), { chars: 160, parts: 1 });
  assert.deepEqual(smsInfo('a'.repeat(161)), { chars: 161, parts: 2 });
  assert.equal(embedUrl('https://www.instagram.com/reel/DcfRNkCzICw/'), 'https://www.instagram.com/p/DcfRNkCzICw/embed/');
  assert.equal(embedUrl('https://www.tiktok.com/@shop/video/7301234567890123456?x=1'), 'https://www.tiktok.com/embed/v2/7301234567890123456');
  assert.equal(embedUrl('https://example.com/post'), '');
});

test('snapshot Instagram and blog sections expand; missing sections are null', () => {
  const s = expandSocial({ instagram: { username: 'shop', profile: 'https://www.instagram.com/shop/', posts: [['https://www.instagram.com/p/abc/', 'IMAGE', 'FEED', '2026-11-25T20:53:08-08:00', 4, 1, 'Hello', 'https://cdn/x.jpg']] },
    blog: { url: 'https://shop/blogs/news', articles: [['Title', 'https://shop/blogs/news/title', '2024-12-23', null, '']] } });
  assert.deepEqual(s.instagram.posts[0], { permalink: 'https://www.instagram.com/p/abc/', type: 'IMAGE', product: 'FEED', timestamp: '2026-11-25T20:53:08-08:00', likes: 4, comments: 1, caption: 'Hello', mediaUrl: 'https://cdn/x.jpg' });
  assert.equal(s.blog.articles[0].date, '2024-12-23');
  assert.deepEqual(expandSocial({}), { instagram: null, blog: null });
});

test('calendar, drafter, channels, ask and login render cleanly, empty and filled', () => {
  const state = { costs: structuredClone(DEFAULT_COSTS), targets: structuredClone(DEFAULT_TARGETS), settings: structuredClone(DEFAULT_SETTINGS), naming: structuredClone(DEFAULT_NAMING), history: null, experiments: [] };
  const data = buildDemo(30);
  const M = computeAll(data, state);
  state.data = data;
  seedPlan();
  const social = expandSocial({ instagram: { username: 'shop', profile: 'https://www.instagram.com/shop/', posts: [['https://www.instagram.com/p/abc/', 'VIDEO', 'REELS', '2026-11-25T20:53:08-08:00', 4, 1, 'Hello', 'https://cdn/x.mp4'], ['https://www.instagram.com/p/abd/', 'IMAGE', 'FEED', '2026-11-20T20:53:08-08:00', null, null, '', '']] },
    blog: { url: 'https://shop/blogs/news', articles: [['Title', 'https://shop/blogs/news/title', '2024-12-23', null, '']] } });
  const check = (name, html) => assert.ok(!bad.test(clean(html)), `${name}: ${(clean(html).match(/.{50}(undefined|NaN|object Object|Invalid Date).{10}/) || [])[0]}`);

  for (const who of ['', 'Ana', 'Ben', 'Cleo']) for (const month of [null, '2026-11', '2026-12', '2027-02']) check(`calendar ${who} ${month}`, calendar(M, state, { calOwner: who, teamMonth: month }));
  const nov = calendar(M, state, { calOwner: '', teamMonth: '2026-11' });
  assert.match(nov, /class="cal-ev k-task done"[^>]*>Sale/);
  assert.match(nov, /class="t-row done/);
  assert.match(nov, /calendar\.google\.com/);
  plan.tasks.push({ id: 'u1', ...blankRecord('tasks', { title: 'No date yet' }) });
  assert.match(calendar(M, state, { calOwner: '' }), /No date yet/);
  // Day and week views, the idea wall link, and the task board
  plan.idea_wall.push({ id: 'w1', ...blankRecord('idea_wall', { title: 'Dated idea', remind_on: '2026-12-09' }) }, { id: 'w2', ...blankRecord('idea_wall', { title: 'Loose idea' }) });
  for (const who of ['', 'Ben']) for (const calView of ['day', 'week']) for (const calDay of [null, '2026-12-09', '2027-01-01']) check(`calendar ${calView} ${who} ${calDay}`, calendar(M, state, { calOwner: who, calView, calDay }));
  const wkHtml = calendar(M, state, { calOwner: '', calView: 'week', calDay: '2026-12-09' });
  assert.match(wkHtml, /data-dropfield="date" data-dropvalue="2026-12-07"/);            // the week starts on Monday
  assert.match(wkHtml, /draggable="true" data-drag="idea_wall:w1"[^>]*>Idea: Dated idea/);
  assert.match(wkHtml, /Ideas with no date[\s\S]*Loose idea/);
  const dayHtml = calendar(M, state, { calOwner: '', calView: 'day', calDay: '2026-12-09' });
  assert.match(dayHtml, /Wednesday 9 December 2026/); assert.match(dayHtml, /data-pfield="remind_on"[^>]*value="2026-12-09"/);
  assert.match(calendar(M, state, { calOwner: '', calView: 'day', calDay: '2031-03-03' }), /Nothing on this day/);
  plan.tasks.push({ id: 'k1', ...blankRecord('tasks', { title: 'In progress <b>', status: 'Doing', owner: 'Ben' }) });
  for (const who of ['', 'Ana', 'Ben']) for (const boardFlow of ['', 'ads', 'product']) for (const boardScope of ['today', 'all']) check(`board ${who} ${boardFlow} ${boardScope}`, taskBoard(M, state, { boardOwner: who, boardFlow, boardScope }));
  // Today (the default) leaves out a task due later; All shows it
  plan.tasks.push({ id: 'f1', ...blankRecord('tasks', { title: 'Far future task', owner: 'Ben', due: '2099-01-01' }) });
  assert.ok(!taskBoard(M, state, { boardOwner: 'Ben' }).includes('Far future task')); assert.ok(taskBoard(M, state, { boardOwner: 'Ben', boardScope: 'all' }).includes('Far future task'));
  const board = taskBoard(M, state, { boardOwner: 'Ben' });
  assert.match(board, /data-dropvalue="Doing"[\s\S]*data-drag="tasks:k1"[\s\S]*In progress &lt;b&gt;[\s\S]*data-dropvalue="Done"/);   // the card sits in the Doing column
  assert.ok(!taskBoard(M, state, { boardOwner: 'Ana', boardScope: 'all' }).includes('tasks:k1'));
  plan.idea_wall.length = 0;
  check('task editor', editor({ edit: { table: 'tasks', id: 't0' } }) + editor({ edit: { table: 'tasks', id: null, defaults: { due: '2026-12-01', owner: 'Ben' } } }));

  check('drafter empty', drafter(M, state, {}));
  plan.drafts = [{ id: 'd1', ...blankRecord('drafts', { kind: 'SMS', title: 'BOGO', body: 'x'.repeat(170), updated_at: '2026-11-26T01:00:00Z' }) }, { id: 'd2', ...blankRecord('drafts', { title: 'Welcome', subject: 'Hi', pushed_note: 'Saved', status: 'In Klaviyo' }) }];
  for (const id of ['d1', 'd2']) for (const busy of ['', 'writing', 'pushing']) check(`drafter ${id}`, drafter(M, state, { draftId: id, draftBusy: busy, draftError: busy ? '' : 'Oops' }));
  assert.match(drafter(M, state, { draftId: 'd1' }), /170 characters · 2 messages/);

  check('channels empty', channels(M, state, {}));
  const full = channels(M, state, { social, embed: { src: 'https://www.instagram.com/p/abc/embed/', link: 'https://www.instagram.com/p/abc/' } });
  check('channels full', full);
  assert.match(full, /<video class="post-img"/);
  assert.match(full, /@shop/);
  check('ask', ask(M, state, {}) + ask(M, state, { askOpen: true }) + ask(M, state, { askOpen: true, ask: { q: 'Why?', text: 'Because.' } }) + ask(M, state, { askOpen: true, ask: { q: 'Why?', busy: true } }));
  assert.ok(!ask(M, state, {}).includes('ask-panel')); assert.match(ask(M, state, { askOpen: true, ask: { text: 'Because.' } }), /ask-panel[\s\S]*Because\./);
  const ctx = askContext(M, state);
  assert.ok(!bad.test(ctx), ctx.match(/.*(undefined|NaN).*/)?.[0]);
  assert.match(ctx, /Shopify revenue \$[\d,]+/);

  plan.mode = 'local';
  const page = login({});
  for (const name of ['Ana', 'Ben', 'Cleo']) assert.match(page, new RegExp(`data-v="${name}"`));
});

test('.ics lines fold at 75 bytes without splitting a character', () => {
  const ics = toICS([{ key: 'x', date: '2026-12-01', title: '春节准备：玉手链和朱砂项链的广告文案 🧧 加上邮件和短信的草稿', notes: '🧧'.repeat(40) }], 'Team', '2026-12-01T00:00:00Z');
  for (const line of ics.split('\r\n')) assert.ok(new TextEncoder().encode(line).length <= 75, line);
  assert.ok(!ics.includes('�'));
  const unfolded = ics.replace(/\r\n /g, '');
  assert.match(unfolded, /SUMMARY:春节准备：玉手链和朱砂项链的广告文案 🧧 加上邮件和短信的草稿/);
});

test('map page renders with and without its private content', async () => {
  const { workflowMap } = await import('../site/js/views/mapViews.js');
  assert.match(workflowMap(null, { costs: {} }, {}), /No map yet/);
  const map = { updated: '2026-12-04', goal: 'A$1M', milestones: [['Jan', 'A$3,000 a day']], underneath: 'x',
    workflows: [{ name: 'Daily <ads>', when: 'w', goal: 'g', next: 'n', services: 's', tab: 'overview', steps: [['a', 'b'], ['c', 'd', true]] }],
    stages: [{ name: 'Sale', what: 'w', steps: [['a', 'b']], live: 'sale', note: null }, { name: 'Buy', what: 'w', steps: [], live: null, note: 'needed' }],
    stack: { Store: [['Shopify', 'store']] }, skills: { Words: [['copy', 'voice']] } };
  const M = { days: 30, totals: { total: 1000, orders: 4, sessions: 400, spend: 300, impressions: 10000, linkClicks: 100 }, costs: { profitBeforeOverheads: 200 }, unit: { breakEvenMER: 0.4 } };
  const st = { costs: { shippingPerOrder: 9, packagingPerOrder: 2 }, email: null };
  assert.match(workflowMap(M, st, { map }), /Daily &lt;ads&gt;/);
  assert.match(workflowMap(M, st, { map, mapTab: 'stock' }), /\$1,000 from 4 orders/);
  assert.match(workflowMap(M, st, { map, mapTab: 'stack' }), /Shopify/);
});

test('every task counter agrees for each person', async () => {
  const { tasksFor } = await import('../site/js/plan/planner.js');
  const tasks = [{ id: 'a', title: 'Shared', due: '2026-12-01' }, { id: 'b', title: 'C1', owner: 'Ana', due: '2026-12-02' },
    { id: 'c', title: 'J1', owner: 'Ben', due: '2026-12-03', status: 'Done' }, { id: 'd', title: 'V1', owner: 'Cleo' }];
  const p = { tasks, items: [], key_dates: [], launches: [] };
  const expect = { '': 4, Ana: 2, Ben: 2, Cleo: 2 };
  for (const [who, n] of Object.entries(expect)) {
    assert.equal(tasksFor(tasks, who).length, n, who);
    const dated = tasksFor(tasks, who).filter((t) => t.due).length;
    assert.equal(calendarEvents(p, who).filter((e) => e.kind === 'task').length, dated, who);
    assert.equal((toICS(calendarEvents(p, who), who, '2026-12-01T00:00:00Z').match(/BEGIN:VEVENT/g) || []).length, dated, who);
  }
  assert.ok(!tasksFor(tasks, 'Ana').some((t) => t.owner === 'Ben'));
  // A shared task belongs to each person named on it, and to nobody else
  const shared = [{ id: 's', title: 'Both', owner: 'Ana, Ben', due: '2026-12-03' }];
  for (const [who, n] of [['Ana', 1], ['Ben', 1], ['Cleo', 0], ['', 1]]) {
    assert.equal(tasksFor(shared, who).length, n, `shared ${who}`);
    assert.equal(calendarEvents({ tasks: shared, items: [], key_dates: [], launches: [] }, who).length, n, `shared calendar ${who}`);
  }   // nobody sees another person's own tasks
});

test('idea wall: reminders come due, repeat, and reach the calendar', async () => {
  const { wallDue, nextReminder, wallOrder } = await import('../site/js/plan/planner.js');
  const { ideaWall, wallReminders } = await import('../site/js/views/wallViews.js');
  const wall = [
    { id: 'g', title: 'Golden ticket', status: 'New', owner: '', pinned: true, remind_on: '2026-12-07', remind_repeat: 'Weekly', created_at: '2026-12-04T00:00:00Z' },
    { id: 'a', title: 'Gift <wrap>', status: 'Exploring', owner: 'Ana', remind_on: '2026-12-03', remind_repeat: 'Once', created_at: '2026-12-02T00:00:00Z' },
    { id: 'b', title: 'Old', status: 'Done', owner: 'Ben', remind_on: '2026-12-01', created_at: '2026-11-01T00:00:00Z' },
  ];
  assert.deepEqual(wallDue(wall, 'Ana', '2026-12-04').map((i) => i.id), ['a']);
  assert.deepEqual(wallDue(wall, 'Ben', '2026-12-04').map((i) => i.id), []);           // done ideas don't nag
  assert.deepEqual(wallDue(wall, 'Ben', '2026-12-07').map((i) => i.id), ['g']);        // no owner = everyone
  assert.equal(nextReminder(wall[0], '2026-12-07'), '2026-12-14');
  assert.equal(nextReminder(wall[1], '2026-12-04'), null);
  assert.equal(wallOrder(wall, '2026-12-04')[0].id, 'g');                               // pinned first
  const ev = calendarEvents({ tasks: [], items: [], key_dates: [], launches: [], idea_wall: wall }, 'Ana');
  assert.deepEqual(ev.filter((e) => e.kind === 'idea').map((e) => e.id), ['a', 'g']);
  plan.idea_wall = wall;
  const html = ideaWall(null, {}, {});
  assert.match(html, /Golden ticket/); assert.match(html, /Gift &lt;wrap&gt;/); assert.ok(!html.includes('>Old<'));
  assert.match(wallReminders('Ana', '2026-12-04'), /1 idea to revisit/);
  plan.idea_wall = [];
});

test('workflows: tasks sort into the mind-map lanes and the pages render', async () => {
  const { workflowOf, WORKFLOWS } = await import('../site/js/plan/planner.js');
  const { todayPage, workflowPage } = await import('../site/js/views/homeViews.js');
  assert.equal(workflowOf({ title: 'Post-purchase email' }), 'email');
  assert.equal(workflowOf({ title: 'BFCM ads: 10 videos and 5 static' }), 'creative');
  assert.equal(workflowOf({ title: 'Restructure collections' }), 'product');
  assert.equal(workflowOf({ title: 'x', workflow: 'Daily ads loop' }), 'ads'); assert.equal(workflowOf({ title: 'x', workflow: 'Financials' }), 'ads');   // the old name still files under Financials
  assert.equal(workflowOf({ title: 'Anything', workflow: 'Organic content' }), 'content');    // a picked workflow wins
  assert.equal(workflowOf({ title: 'Dashboard: review library' }), 'base');
  assert.deepEqual([{ title: 'x', workflow: 'New product' }, { title: 'x', workflow: 'Email' }].map((t) => workflowOf(t)), ['product', 'email']);
  plan.me = 'Ana';
  plan.tasks = [{ id: '1', title: 'Fix <listing> descriptions', workflow: 'New product', status: 'To do' }, { id: '2', title: 'Ben only', owner: 'Ben', workflow: 'Email', status: 'To do' }];
  plan.idea_wall = [{ id: 'i', title: 'Redo checkout', workflow: 'New product', status: 'New' }];
  const simple = todayPage(null, { costs: {} }, {});                                           // Simple: the next few tasks, no stat tiles
  assert.match(simple, /Do next/); assert.match(simple, /Fix &lt;listing&gt; descriptions/); assert.ok(!simple.includes('Ben only')); assert.ok(!simple.includes('class="kpis"'));
  const page = workflowPage('product', null, { costs: {} }, {});
  assert.match(page, /Fix &lt;listing&gt; descriptions/); assert.match(page, /Redo checkout/);
  assert.match(workflowPage('email', null, { email: null }, {}), /Ben only/);                 // workflow pages show the whole team
  plan.tasks = []; plan.idea_wall = []; plan.me = '';
});

test('a task can run over several days and an idea can become a task', async () => {
  const { taskStart, tidyTask, moveTask, calendarEvents, toICS } = await import('../site/js/plan/planner.js');
  const t = { id: 't', title: 'Shoot week', owner: 'Ana', start_on: '2026-12-08', due: '2026-12-10', status: 'To do' };
  assert.equal(taskStart(t), '2026-12-08'); assert.equal(taskStart({ due: '2026-12-10' }), '2026-12-10');
  assert.equal(tidyTask({ ...t, due: '2026-12-08' }).start_on, null);                          // last day not after the first: one-day task
  assert.equal(tidyTask({ ...t, due: null }).start_on, null);
  assert.deepEqual([moveTask(t, '2026-12-12', '2026-12-09').start_on, moveTask(t, '2026-12-12', '2026-12-09').due], ['2026-12-11', '2026-12-13']);   // moved by 3 days, same length
  assert.equal(moveTask({ id: 'x', due: '2026-12-10' }, '2026-12-12').due, '2026-12-12');
  const ev = calendarEvents({ tasks: [t] }, '')[0];
  assert.deepEqual([ev.date, ev.end], ['2026-12-08', '2026-12-10']);
  assert.match(toICS([ev], 'x', '2026-12-07T00:00:00Z'), /DTSTART;VALUE=DATE:20261208\r\nDTEND;VALUE=DATE:20261211/);
  plan.me = 'Ana'; plan.team = [{ name: 'Ana', email: 'c@local' }]; plan.tasks = [t]; plan.idea_wall = [{ id: 'i', title: 'Loose idea', status: 'New', owner: '' }];
  const month = calendar(null, {}, { calView: 'month', teamMonth: '2026-12' });
  assert.equal((month.match(/span span-(first|mid|last)/g) || []).join(), 'span span-first,span span-mid,span span-last');
  assert.equal((month.match(/data-pact="idea-to-task"/g) || []).length, 1);
  assert.match(calendar(null, {}, { calView: 'day', calDay: '2026-12-09' }), /Shoot week/);     // a middle day shows it too
  plan.tasks = []; plan.idea_wall = []; plan.team = []; plan.me = '';
});

test('packing and tracking: orders to pack, orders sent, tracking links', async () => {
  const { orders } = await import('../site/js/views/orderViews.js');
  const { fromConnector } = await import('../site/js/sources/connector.js');
  const o = (name, at, ship) => ({ name, createdAt: at, value: 100, isNew: true, ship });
  assert.match(orders(null, { data: { orders: [] }, costs: {} }), /No orders loaded yet/);
  assert.match(orders(null, { data: { orders: [o('#1', '2026-12-01T00:00:00Z', null)] }, costs: {} }), /arrive with the next data pull/);   // old pulls have no status
  const html = orders(null, { costs: { shippingPerOrder: 10 }, data: { orders: [
    o('#1', '2026-12-01T00:00:00Z', { status: 'UNFULFILLED', at: null, company: '', number: '', url: '' }),
    o('#2', '2026-12-02T00:00:00Z', { status: 'FULFILLED', at: '2026-12-03T00:00:00Z', company: 'Australia Post', number: 'AP123', url: 'https://auspost.com.au/track/AP123' }),
    o('#3', '2026-12-02T00:00:00Z', { status: 'FULFILLED', at: '2026-12-03T00:00:00Z', company: 'X', number: 'N1', url: 'javascript:alert(1)' }),
  ] } });
  assert.ok(html.indexOf('#1') < html.indexOf('#2'));                                             // to pack comes first
  assert.match(html, /href="https:\/\/auspost\.com\.au\/track\/AP123"/); assert.ok(!html.includes('javascript:'));
  const src = fromConnector({ pulledAt: '2026-12-07T00:00:00+10:00', today: '2026-12-07', shopify: { sales: [], sessions: [], orders: [['#9', '2026-12-01T00:00:00Z', 50, 1, 0, 1, null, null, ['FULFILLED', '2026-12-02T00:00:00Z', 'Australia Post', 'AP9', 'https://x.test/9']], ['#8', '2026-12-01T00:00:00Z', 50, 1, 0, 1, null, null]] }, meta: {} });
  const got = src.dataset.orders;
  assert.equal(got.find((r) => r.name === '#9').ship.number, 'AP9'); assert.equal(got.find((r) => r.name === '#8').ship, null);
});
