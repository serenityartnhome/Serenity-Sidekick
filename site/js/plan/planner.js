// Planning rules: pure functions over the planning records (no DOM, no fetch), so they
// run under Node in tests/. Records use the same snake_case columns as supabase/schema.sql.
import { addDays, ymd } from '../core/util.js';

// ---------------------------------------------------------------- vocabularies
export const CHANNELS = ['Social', 'Ad', 'Blog', 'Email'];
export const PLATFORMS = ['Instagram', 'TikTok', 'Blog', 'Meta Ads', 'Website', 'Klaviyo'];
// Where research and own posts come from
export const SOCIAL_PLATFORMS = ['Instagram', 'TikTok'];
// Content format → channel. The monthly plan counts pieces per format.
export const FORMATS = { Reel: 'Social', Carousel: 'Social', 'Static post': 'Social', Story: 'Social', 'Ad creative': 'Ad', 'Blog post': 'Blog', Email: 'Email', SMS: 'Email' };
export const STATUSES = ['Idea', 'Drafting', 'Review', 'Approved', 'Scheduled', 'Live'];
export const STAGE_GROUPS = { Planning: ['Idea'], Making: ['Drafting'], Review: ['Review', 'Approved'], Publishing: ['Scheduled', 'Live'] };
export const PILLARS = ['Educational', 'Entertainment', 'Inspirational', 'Promotional'];
export const LAUNCH_STATUSES = ['Planning', 'In progress', 'Launched'];
export const DATE_TYPES = ['Asian festival', 'Western holiday', 'Sale', 'Launch'];
export const IDEA_STATUSES = ['Draft', 'Ready for check', 'In review', 'Approved', 'In production'];
// Idea wall: any idea at all, not just content. Reminders bring an idea back on a date.
export const WALL_STATUSES = ['New', 'Exploring', 'Done', 'Archived'];
// Statuses the wall used before; an idea saved with one shows under its new name
export const WALL_STATUS_WAS = { Doing: 'Exploring', Parked: 'Archived' };
export const WALL_CATEGORIES = ['Product', 'Marketing', 'Store', 'Customer', 'Content', 'Operations', 'Other'];
export const WALL_REPEATS = ['Once', 'Weekly', 'Fortnightly', 'Monthly'];
export const STRATEGY_STATUSES = ['Not started', 'Drafting', 'In review', 'Approved'];
// Team to-do list (the Calendar screen)
export const TASK_STATUSES = ['To do', 'Doing', 'Done'];
export const TASK_AREAS = ['BFCM', 'Customers', 'Content', 'Website', 'Product', 'Dashboard', 'Other'];

// The five workflows from the Serenity mind map, plus the work that runs underneath them.
// Tasks and ideas belong to one; the menu, Today and each workflow page are built on them.
export const WORKFLOWS = [
  { key: 'ads', name: 'Financials', was: 'Daily ads loop', tab: 'wf-ads' },   // renamed; `was` keeps saved records and the mind map matching
  { key: 'creative', name: 'New ad creative', tab: 'wf-creative' },
  { key: 'content', name: 'Organic content', tab: 'wf-content' },
  { key: 'product', name: 'New product', tab: 'wf-product' },
  { key: 'email', name: 'Email', tab: 'wf-email' },
  { key: 'base', name: 'Running the business', tab: 'today' },
];
const WF_RULES = [
  ['email', /\b(email|emails|sms|klaviyo|newsletter|magazine|flow|win-back|welcome)\b/],
  ['creative', /\b(ads?|creative|ugc|hooks?|static|photo ads)\b/],
  ['ads', /\b(meta|mer|budget|scale|refresh|campaigns?|roas)\b/],
  ['product', /\b(product|products|listing|listings|collections?|gift box|packaging|inserts?|pricing|price|bundle|stock|website|checkout|faqs?|loyalty|packing|bazi|quiz|gifts?)\b/],
  ['content', /\b(instagram|tiktok|posts?|reels?|blogs?|content|influencers?|unboxing|facebook groups?|videos?)\b/],
];
// A record's workflow: the one picked for it, or a best guess from its words
export function workflowOf(rec) {
  const set = rec.workflow && WORKFLOWS.find((w) => [w.name, w.was, w.key].includes(rec.workflow));
  if (set) return set.key;
  const text = `${rec.title || ''} ${rec.area || rec.category || ''}`.toLowerCase();
  if (/dashboard/.test(text)) return 'base';
  return WF_RULES.find(([, re]) => re.test(text))?.[0] || 'base';
}
export const workflowByKey = (key) => WORKFLOWS.find((w) => w.key === key) || WORKFLOWS[WORKFLOWS.length - 1];
export const DRAFT_KINDS = ['Email', 'SMS'];
export const DRAFT_STATUSES = ['Draft', 'Ready', 'In Klaviyo'];
// One SMS segment; longer messages are billed as several
export const SMS_SEGMENT = 160;

// Research kinds, in the order Research home reports them
export const KINDS = {
  outlier: { label: 'Outliers', one: 'outlier', tab: 'outliers' },
  trend: { label: 'Trends', one: 'trend', tab: 'trends' },
  question: { label: 'Questions', one: 'question', tab: 'questions' },
  search: { label: 'Search', one: 'search insight', tab: 'research' },
  competitor: { label: 'Competitors', one: 'competitor', tab: 'audit' },
  post: { label: 'Own posts', one: 'past post', tab: 'hooks' },
};
export const OUTLIER_FORMATS = ['POV', 'vlog', 'storytelling', 'voiceover', 'ASMR', 'unboxing', 'other'];
export const OUTLIER_TAGS = ['Serenity-specific', 'cross-industry', 'competitor'];
export const TREND_TYPES = ['sound', 'format', 'meme', 'news'];
export const TREND_STATES = ['Watch', 'Use now', 'Expired'];
export const QUESTION_SOURCES = ['own post', 'DM', 'competitor post', 'product review', 'email reply'];
export const QUESTION_SENTIMENTS = ['Curious', 'Needs clarity', 'Concerned'];
export const QUESTION_STATUSES = ['New', 'Idea created', 'Answered'];
export const HOOK_RESULTS = ['Winner', 'Tested', 'Underperformed'];

// Content and campaigns for a date or launch should start 4 weeks before it
export const PLAN_AHEAD_DAYS = 28;
// Research older than this with no idea linked is stale: turn it into an idea or archive it
export const STALE_DAYS = 30;
// 1/10 outlier: at least 100K views from an account under 50K followers
export const ONE_IN_TEN = { minViews: 100000, maxFollowers: 50000 };
// Days in one status before a piece is flagged amber / red
export const AGE_WARN = 2, AGE_BAD = 4;

// Default per-format checklist, ticked on the Production detail panel
export const CHECKLISTS = {
  Social: ['Brief and hook agreed', 'Caption written (max 5 hashtags, no em dashes)', 'Cover / first frame checked on mobile'],
  Ad: ['Hook in the first 2 seconds', 'Ad named with the naming convention', 'Landing page and UTM checked'],
  Blog: ['Outline and keywords agreed', 'Draft proofread', 'SEO title, meta and images added'],
  Email: ['Subject line and preview text', 'Links and discount code tested', 'Test send checked on mobile'],
};

// Scheduled or live work is finished as far as deadlines go
export const DONE = new Set(['Scheduled', 'Live']);
export const isDone = (item) => DONE.has(item.status);
export const planBy = (date) => (date ? addDays(date, -PLAN_AHEAD_DAYS) : null);
export const stageGroup = (status) => Object.keys(STAGE_GROUPS).find((g) => STAGE_GROUPS[g].includes(status)) || 'Planning';
export const monthOf = (date) => (date ? date.slice(0, 7) : null);

export function daysBetween(from, to) {
  const [y1, m1, d1] = from.split('-').map(Number), [y2, m2, d2] = to.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

// The local calendar date of a date or a timestamp. Timestamps are saved in UTC, so
// slicing the first 10 characters would move anything before 10 am in Brisbane a day back.
export const localDay = (s) => (!s ? '' : s.length > 10 && s[10] === 'T' ? ymd(new Date(s)) : s.slice(0, 10));

// Whole days since an ISO timestamp (created_at, status_since)
export const ageDays = (iso, day) => (iso ? Math.max(0, daysBetween(localDay(iso), day)) : 0);

// Monday to Sunday containing `day`
export function weekOf(day) {
  const [y, m, d] = day.split('-').map(Number);
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7;   // Monday = 0
  const start = addDays(day, -dow);
  return { start, end: addDays(start, 6) };
}

const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.title.localeCompare(b.title);

// ---------------------------------------------------------------- production
// This week buckets for one person (owner = null for everyone). Late = past due, not scheduled.
export function weekBuckets(items, day, owner = null) {
  const wk = weekOf(day), next = { start: addDays(wk.start, 7), end: addDays(wk.end, 7) };
  const mine = owner ? items.filter((i) => i.owner === owner) : items;
  const open = mine.filter((i) => !isDone(i));
  return {
    week: wk,
    nextWeek: next,
    sentBack: open.filter((i) => i.review_note && i.status === 'Drafting').sort(byDue),
    late: open.filter((i) => i.due && i.due < day && !(i.review_note && i.status === 'Drafting')).sort(byDue),
    thisWeek: open.filter((i) => i.due && i.due >= day && i.due <= wk.end && !(i.review_note && i.status === 'Drafting')).sort(byDue),
    nextWeekItems: open.filter((i) => i.due && i.due >= next.start && i.due <= next.end).sort(byDue),
    undated: open.filter((i) => !i.due).sort(byDue),
    active: open.length,
    doneThisWeek: mine.filter((i) => isDone(i) && (i.publish_on || i.due || '') >= wk.start && (i.publish_on || i.due || '') <= wk.end).length,
  };
}

// Review queue: oldest in Review first
export function reviewQueue(items, day) {
  return items.filter((i) => i.status === 'Review').map((i) => ({ ...i, age: ageDays(i.status_since, day) })).sort((a, b) => b.age - a.age);
}

export function ageTone(days) {
  return days >= AGE_BAD ? 'bad' : days >= AGE_WARN ? 'warn' : 'good';
}

// Monthly plan: per format, live vs in progress vs target. A piece counts in the month
// it publishes (publish date, else due date).
export function monthPlan(items, targets, month) {
  const inMonth = items.filter((i) => monthOf(i.publish_on || i.due) === month);
  const formats = Object.keys(FORMATS);
  const rows = formats.map((f) => {
    const list = inMonth.filter((i) => i.format === f);
    const target = targets.find((t) => t.month === month && t.format === f)?.target || 0;
    return { format: f, channel: FORMATS[f], target, live: list.filter((i) => i.status === 'Live').length, scheduled: list.filter((i) => i.status === 'Scheduled').length, inProgress: list.filter((i) => !isDone(i)).length };
  });
  const channels = CHANNELS.map((ch) => {
    const r = rows.filter((x) => x.channel === ch);
    const sum = (k) => r.reduce((n, x) => n + x[k], 0);
    return { channel: ch, rows: r, target: sum('target'), live: sum('live'), scheduled: sum('scheduled'), inProgress: sum('inProgress') };
  });
  const unformatted = inMonth.filter((i) => !i.format).length;
  return { month, rows, channels, unformatted };
}

// ---------------------------------------------------------------- launches and dates
// Per launch: pieces per channel, how many are ready, and its plan-by date
export function launchSummary(launch, items, day) {
  const pieces = items.filter((i) => i.launch_id === launch.id);
  const channels = CHANNELS.map((ch) => {
    const list = pieces.filter((i) => i.channel === ch).sort(byDue);
    return { channel: ch, items: list, ready: list.filter(isDone).length };
  });
  return {
    launch, pieces, channels,
    ready: pieces.filter(isDone).length,
    late: pieces.filter((i) => !isDone(i) && i.due && i.due < day).length,
    missing: channels.filter((c) => !c.items.length).map((c) => c.channel),
    planBy: planBy(launch.launch_on),
    planByPassed: !!launch.launch_on && day > planBy(launch.launch_on) && launch.status === 'Planning',
    daysLeft: launch.launch_on ? daysBetween(day, launch.launch_on) : null,
  };
}

// Launches still to come, soonest first; launched or undated ones go last
export function sortLaunches(launches) {
  const rank = (l) => (l.status === 'Launched' ? 2 : l.launch_on ? 0 : 1);
  return [...launches].sort((a, b) => rank(a) - rank(b) || (a.launch_on || '').localeCompare(b.launch_on || ''));
}

export function nextLaunch(launches, day) {
  return sortLaunches(launches).find((l) => l.status !== 'Launched' && l.launch_on && l.launch_on >= day) || null;
}

// Key dates from today on, with their plan-by state
export function upcomingDates(dates, day, horizonDays = 365) {
  const until = addDays(day, horizonDays);
  return dates
    .filter((d) => d.on_date >= day && d.on_date <= until)
    .sort((a, b) => a.on_date.localeCompare(b.on_date))
    .map((d) => {
      const pb = planBy(d.on_date);
      return { ...d, planBy: pb, daysLeft: daysBetween(day, d.on_date), planNow: day >= pb };
    });
}

// Ads the Refresh System says to replace, as suggested content pieces
export function refreshSuggestions(model) {
  if (!model) return [];
  const out = [];
  for (const r of model.refresh || []) {
    if (r.needTopUp) out.push({ key: `refresh:${r.id}`, title: `New ad for "${r.name}"`, why: `${r.reason} Add ${r.add} new ad${r.add > 1 ? 's' : ''}.`, count: r.add });
  }
  for (const a of (model.ads || []).filter((a) => a.marvel?.key === 'villain' && a.active)) {
    out.push({ key: `villain:${a.id}`, title: `Replace "${a.name}"`, why: 'Villain in Marvel Math: turn it off and brief a replacement.', count: 1 });
  }
  return out;
}

// ---------------------------------------------------------------- research
export const rdata = (r) => r.data || {};

export function outlierScore(r) {
  const d = rdata(r);
  return d.followers > 0 ? d.views / d.followers : 0;
}
export function isOneInTen(r) {
  const d = rdata(r);
  return d.views >= ONE_IN_TEN.minViews && d.followers > 0 && d.followers < ONE_IN_TEN.maxFollowers;
}

export const linkedIdeas = (ideas, researchId) => ideas.filter((i) => i.source_id === researchId);

// Research older than 30 days with nothing made from it
export function staleResearch(research, ideas, day) {
  return research.filter((r) => !r.archived && ageDays(r.created_at, day) > STALE_DAYS && !linkedIdeas(ideas, r.id).length)
    .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
}

// Ideas made from each kind of research (one count per idea, against its source)
export function ideasByKind(ideas, research) {
  const kindOf = Object.fromEntries(research.map((r) => [r.id, r.kind]));
  const counts = Object.fromEntries(Object.keys(KINDS).map((k) => [k, 0]));
  let unsourced = 0;
  for (const i of ideas) {
    const k = kindOf[i.source_id];
    if (k) counts[k]++; else unsourced++;
  }
  return { counts, unsourced };
}

// Trend use-by countdown; past the date means expired whatever the saved state
export function trendState(r, day) {
  const d = rdata(r);
  const daysLeft = d.use_by ? daysBetween(day, d.use_by) : null;
  return { daysLeft, state: daysLeft != null && daysLeft < 0 ? 'Expired' : d.state || 'Watch' };
}

// Research hours logged this week per person against their weekly cap
export function researchHours(research, team, day) {
  const wk = weekOf(day);
  return team.map((t) => {
    const hours = research.filter((r) => r.owner === t.name && localDay(r.created_at) >= wk.start && localDay(r.created_at) <= wk.end)
      .reduce((n, r) => n + (Number(rdata(r).hours) || 0), 0);
    return { name: t.name, hours, cap: Number(t.research_cap) || 0 };
  });
}

// Hook Bank rows: own posts ranked by 3-second hold in the chosen window ('48h' or '7d')
export function hookRows(research, win) {
  return research.filter((r) => r.kind === 'post' && !r.archived)
    .map((r) => ({ r, m: rdata(r)[win] || {} }))
    .sort((a, b) => (Number(b.m.hold) || -1) - (Number(a.m.hold) || -1));
}

// Account audit: own posts in the last `days`, top and bottom 3 by views, views per format
export function auditSummary(research, day, days = 90) {
  const since = addDays(day, -days);
  const hasViews = (v) => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v));
  const posts = research.filter((r) => r.kind === 'post' && !r.archived && (rdata(r).posted_on || '') >= since && hasViews(rdata(r).views))
    .sort((a, b) => Number(rdata(b).views) - Number(rdata(a).views));
  const top = posts.slice(0, 3);
  const bottom = posts.length > 3 ? posts.slice(-Math.min(3, posts.length - 3)).reverse() : [];
  const byFormat = {};
  for (const p of posts) {
    const f = rdata(p).format || 'Other';
    (byFormat[f] = byFormat[f] || { format: f, posts: 0, views: 0 }).posts++;
    byFormat[f].views += Number(rdata(p).views) || 0;
  }
  const formats = Object.values(byFormat).map((f) => ({ ...f, avg: f.views / f.posts })).sort((a, b) => b.avg - a.avg);
  const hooks = posts.filter((p) => rdata(p).result === 'Winner').slice(0, 3);
  return { posts, top, bottom, formats, hooks };
}

// Brainstorm month: ideas per pillar and per format against the month's targets
export function brainstormMonth(ideas, targets, month) {
  const list = ideas.filter((i) => i.month === month);
  const mix = Object.keys(FORMATS).map((f) => ({ format: f, count: list.filter((i) => i.format === f).length, target: targets.find((t) => t.month === month && t.format === f)?.target || 0 }))
    .filter((m) => m.target || m.count);
  return { list, mix, total: list.length, target: mix.reduce((n, m) => n + m.target, 0) };
}

// ---------------------------------------------------------------- blank records for the add forms
export function blankRecord(table, defaults = {}) {
  const base = {
    items: { title: '', channel: 'Social', format: 'Reel', platform: 'Instagram', status: 'Idea', owner: '', due: null, publish_on: null, launch_id: null, idea_id: null, pillar: null, link: '', notes: '', review_note: '', checklist: [], comments: [], history: [] },
    launches: { name: '', product: '', launch_on: null, status: 'Planning', notes: '' },
    ideas: { title: '', pillar: 'Educational', format: 'Reel', month: null, source_id: null, status: 'Draft', owner: '', item_id: null, notes: '' },
    research: { kind: 'outlier', title: '', link: '', pillar: null, owner: '', notes: '', archived: false, data: {} },
    key_dates: { on_date: null, name: '', type: 'Asian festival', notes: '' },
    strategy: { title: '', body: '', owner: '', status: 'Not started', position: 99 },
    targets: { month: null, format: 'Reel', target: 0 },
    tasks: { title: '', owner: '', due: null, start_on: null, status: 'To do', area: 'Other', workflow: null, notes: '' },
    idea_wall: { title: '', category: 'Other', workflow: null, status: 'New', owner: '', notes: '', link: '', pinned: false, remind_on: null, remind_repeat: 'Once' },
    drafts: { kind: 'Email', title: '', brief: '', subject: '', preview: '', body: '', audience: '', owner: '', status: 'Draft', pushed_note: '' },
    inquiries: { title: '', customer: '', contact: '', order_name: '', kind: 'Question', source: 'Email', status: 'New', owner: '', next_step: '', notes: '', link: '', last_message: '', last_from: 'Customer', last_at: null, history: [] },
  }[table];
  return { ...structuredClone(base), ...defaults };
}

// ---------------------------------------------------------------- idea wall
const wallClosed = (i) => i.status === 'Done' || i.status === 'Archived';
// Ideas whose reminder date has come, for one person (their own plus everyone's) or the team
export const wallDue = (wall, who, day) => (wall || [])
  .filter((i) => i.remind_on && i.remind_on <= day && !wallClosed(i) && ownedBy(i, who))
  .sort((a, b) => a.remind_on.localeCompare(b.remind_on));

// After "Revisited": the next date for a repeating reminder, or none
export function nextReminder(rec, day) {
  const step = { Weekly: 7, Fortnightly: 14 }[rec.remind_repeat];
  if (step) { let d = rec.remind_on || day; while (d <= day) d = addDays(d, step); return d; }
  if (rec.remind_repeat === 'Monthly') {
    // Same day next month, or the month's last day when it is shorter (31 Jan → 28 Feb)
    const addMonth = (d) => { const [y, m, dd] = d.split('-').map(Number); return ymd(new Date(y, m, Math.min(dd, new Date(y, m + 1, 0).getDate()))); };
    let d = rec.remind_on || day;
    while (d <= day) d = addMonth(d);
    return d;
  }
  return null;
}

// The wall in display order: pinned first, then reminders due, then newest
export function wallOrder(wall, day) {
  const due = (i) => (i.remind_on && i.remind_on <= day && !wallClosed(i) ? 1 : 0);
  return [...(wall || [])].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || due(b) - due(a)
    || Number(wallClosed(a)) - Number(wallClosed(b)) || (b.created_at || '').localeCompare(a.created_at || ''));
}

// ---------------------------------------------------------------- calendar
export const taskDone = (t) => t.status === 'Done';

// A task or idea can belong to several people: `owner` holds their names, comma-separated
// ("Alex, Sam"). No names = everyone.
export const ownersOf = (rec) => String(rec?.owner || '').split(',').map((n) => n.trim()).filter(Boolean);
export const ownedBy = (rec, who) => { const o = ownersOf(rec); return !who || !o.length || o.includes(who); };

// Everything with a date, as one list. Tasks and content pieces belong to a person;
// key dates, launches and tasks with no owner are shared and show on every calendar.
// One person's tasks: their own plus the ones for everyone (no owner). '' = the whole team.
// Every counter (player card, calendar, team list, .ics export) uses this, so they agree.
export const tasksFor = (tasks, who) => (tasks || []).filter((t) => ownedBy(t, who));

// A task can run over several days: start_on is its first day, due its last. One-day tasks have no start_on
export const taskStart = (t) => (t.start_on && t.due && t.start_on < t.due ? t.start_on : t.due);
// Keep the pair valid after any edit: no first day without a later last day
export function tidyTask(t) { return t.start_on && !(t.due && t.start_on < t.due) ? { ...t, start_on: null } : t; }
// Move a task to another day, keeping its length. `from` is the day of the task that was picked up
export function moveTask(t, to, from = t.due) {
  if (!t.start_on || !t.due || !from) return tidyTask({ ...t, due: to });
  const by = daysBetween(from, to);
  return { ...t, start_on: addDays(t.start_on, by), due: addDays(t.due, by) };
}

export function calendarEvents(p, owner = '') {
  const ev = [];
  for (const t of p.tasks || []) if (t.due) ev.push({ key: `task-${t.id}`, table: 'tasks', id: t.id, kind: 'task', date: taskStart(t), end: t.due, title: t.title, owner: t.owner || '', done: taskDone(t), notes: t.notes || '', area: t.area || '' });
  for (const i of p.items || []) {
    const date = i.publish_on || i.due;
    if (date) ev.push({ key: `item-${i.id}`, table: 'items', id: i.id, kind: 'content', date, title: i.title, owner: i.owner || '', done: isDone(i), notes: [i.format, i.platform].filter(Boolean).join(' · ') });
  }
  for (const i of p.idea_wall || []) if (i.remind_on && !wallClosed(i)) ev.push({ key: `idea-${i.id}`, table: 'idea_wall', id: i.id, kind: 'idea', date: i.remind_on, title: `Idea: ${i.title}`, owner: i.owner || '', done: false, notes: i.notes || '' });
  for (const d of p.key_dates || []) ev.push({ key: `date-${d.id}`, table: 'key_dates', id: d.id, kind: 'date', date: d.on_date, title: d.name, owner: '', done: false, notes: d.notes || '', shared: true });
  for (const l of p.launches || []) if (l.launch_on) ev.push({ key: `launch-${l.id}`, table: 'launches', id: l.id, kind: 'launch', date: l.launch_on, title: l.name, owner: '', done: l.status === 'Launched', notes: l.product || '', shared: true });
  return ev.filter((e) => e.shared || ownedBy(e, owner))
    .sort((a, b) => a.date.localeCompare(b.date) || Number(a.done) - Number(b.done) || a.title.localeCompare(b.title));
}

// Weeks (Monday first) covering a month: [[{ date, inMonth }, ×7], …]
export function monthGrid(month) {
  const { start } = weekOf(`${month}-01`);
  const [y, m] = month.split('-').map(Number);
  const last = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
  const weeks = [];
  for (let d = start; d <= last; d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, n) => ({ date: addDays(d, n), inMonth: addDays(d, n).slice(0, 7) === month })));
  return weeks;
}
export const shiftMonth = (month, by) => { const [y, m] = month.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + by, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };

const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const icsDate = (d) => d.replace(/-/g, '');
// Lines longer than 75 bytes (UTF-8 octets) must be folded, never inside a character
const utf8Len = (ch) => new TextEncoder().encode(ch).length;
function icsFold(line) {
  const out = [];
  let cur = '', size = 0;
  for (const ch of line) {
    const n = utf8Len(ch);
    if (size + n > 75) { out.push(cur); cur = ' '; size = 1; }
    cur += ch; size += n;
  }
  out.push(cur);
  return out.join('\r\n');
}

// An .ics calendar file (all-day events). Each event keeps a stable UID, so importing a
// newer export updates the same events in Google, Apple or Proton Calendar.
export function toICS(events, name, stampIso) {
  const stamp = stampIso.replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Serenity Art & Home//Dashboard//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${icsText(name)}`];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.key}@serenity-dashboard`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${icsDate(e.date)}`, `DTEND;VALUE=DATE:${icsDate(addDays(e.end || e.date, 1))}`,
      `SUMMARY:${icsText(`${e.done ? '✓ ' : ''}${e.title}${e.owner ? ` (${e.owner})` : ''}`)}`);
    if (e.notes) lines.push(`DESCRIPTION:${icsText(e.notes)}`);
    lines.push(`CATEGORIES:${icsText(e.kind)}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(icsFold).join('\r\n') + '\r\n';
}

// "Add to Google Calendar" link for one event
export function gcalLink(e) {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: `${e.title}${e.owner ? ` (${e.owner})` : ''}`, dates: `${icsDate(e.date)}/${icsDate(addDays(e.end || e.date, 1))}`, details: e.notes || '' });
  return `https://calendar.google.com/calendar/render?${q}`;
}
