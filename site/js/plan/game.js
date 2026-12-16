// Game view: the same team data read as a game. Open tasks are quests, customers waiting and
// unsent orders are urgent missions, targets are progress bars, and the shop's own measures
// (revenue per visit, revenue this month, MER) sit on ladders of levels. Pure functions only (no page, no network), so tests/game.test.js can
// run them. Nothing here invents a number: every figure is counted from the records given.
import { tasksFor, taskDone, monthPlan, daysBetween, localDay } from './planner.js';
import { isOpen, byWaiting } from './inquiries.js';
import { addDays } from '../core/util.js';

// How many quests this person has finished and still has open (tasks with no owner count
// for everyone, the same way the to-do list shows them)
export function questCount(tasks, who) {
  const mine = tasksFor(tasks, who);
  const done = mine.filter(taskDone).length;
  return { done, open: mine.length - done };
}

// ---- Milestones: the shop's own measures, each on a ladder of levels ----
// A ladder is a list of steps to pass. Level 1 is "no step passed yet"; each step passed is
// one more level. `lower` ladders (MER) count a step as passed when the value is at or under it.
export function ladder(value, steps, lower = false) {
  const passed = (s) => (lower ? value <= s : value >= s);
  let level = 1;
  while (level <= steps.length && passed(steps[level - 1])) level += 1;
  const next = level <= steps.length ? steps[level - 1] : null;
  const from = level > 1 ? steps[level - 2] : lower ? null : 0;
  let pct = 100;
  if (next !== null) {
    pct = lower
      ? (from === null ? (value > 0 ? next / value : 0) : (from - value) / (from - next))
      : (value - from) / (next - from);
    pct = Math.max(0, Math.min(99, Math.round(pct * 100)));
  }
  return { level, levels: steps.length + 1, next, pct };
}

// Revenue per visit steps, in dollars, from the Liftoff course (lesson 8.1.1 Conversion Uplift
// and 9.2.4 Metrics That Matter): under $1 weak, $2 workable, $3 the benchmark, $4 excellent
export const RPV_STEPS = [1, 2, 3, 4];
export const RPV_NAMES = ['Finding the fit', 'Hard to profit', 'Workable', 'On the benchmark', 'Excellent'];
// Month revenue steps, as shares of the team's own monthly revenue target (level 4 = target hit)
export const REVENUE_SHARES = [0.25, 0.5, 1, 2, 4];
export const MER_NAMES = ['Ads cost more than they earn', 'Past break-even', 'Inside your profit range', 'On target'];

// This month so far against the same days of last month: revenue, revenue per visit and
// conversion rate, summed from the daily Shopify rows of the last pull. `prev` is null unless
// those rows reach back to the first day of last month, so a change is never shown on part
// of a month. Null without real sales.
const revOf = (d) => d.total || (d.net || 0) + (d.shipping || 0);
export function monthOverview(model, state) {
  const start = model?.clarity?.monthStart, until = model?.range?.until;
  const rows = state?.data?.shopifyDaily || [];
  if (!realSales(state) || !start || !until || !rows.length) return null;
  const span = (from, to) => {
    const list = rows.filter((d) => d.date >= from && d.date <= to);
    const revenue = list.reduce((n, d) => n + revOf(d), 0), orders = list.reduce((n, d) => n + (d.orders || 0), 0), sessions = list.reduce((n, d) => n + (d.sessions || 0), 0);
    return { revenue, orders, sessions, rpv: sessions ? revenue / sessions : null, cr: sessions ? orders / sessions : null };
  };
  const now = span(start, until);
  const [y, m] = start.split('-').map(Number);
  const prevStart = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}-01`;
  const lastOfPrev = addDays(start, -1);
  const prevUntil = [addDays(prevStart, Number(until.slice(8)) - 1), lastOfPrev].sort()[0];
  const covered = rows.some((d) => d.date <= prevStart);
  const prev = covered ? span(prevStart, prevUntil) : null;
  const rise = (a, b) => (b > 0 && a !== null ? (a - b) / b : null);
  return {
    ...now, monthStart: start, until,
    change: prev ? { revenue: rise(now.revenue, prev.revenue), rpv: rise(now.rpv, prev.rpv), cr: now.cr !== null && prev.cr !== null ? now.cr - prev.cr : null } : null,
  };
}

const realSales = (state) => { const src = state?.data?.source?.shopify; return !!src && src !== 'none' && src !== 'demo'; };

// The three shop measures with their level. Each is null-valued (with a `why`) when the real
// numbers behind it are not loaded, so nothing is ever guessed.
export function milestones(model, state) {
  const real = realSales(state), month = monthOverview(model, state);
  const out = [];
  const none = (key, title, why) => ({ key, title, value: null, why });

  if (!real) out.push(none('rpv', 'Revenue per visit', 'Needs real Shopify sales. Press Pull data.'));
  else if (!month?.sessions) out.push(none('rpv', 'Revenue per visit', 'No store visits in the data for this month yet.'));
  else {
    const l = ladder(month.rpv, RPV_STEPS);
    out.push({ key: 'rpv', title: 'Revenue per visit', value: month.rpv, name: RPV_NAMES[l.level - 1], ...l, visits: month.sessions });
  }

  const target = Number(state?.targets?.monthlyRevenueTarget) || 0;
  if (!real || !model?.clarity) out.push(none('revenue', 'Revenue this month', 'Needs real Shopify sales. Press Pull data.'));
  else if (!target) out.push(none('revenue', 'Revenue this month', 'Set a monthly revenue target on the Costs page to get levels.'));
  else {
    const revenue = model.clarity.mtdRevenue || 0;
    const l = ladder(revenue, REVENUE_SHARES.map((s) => Math.round(target * s)));
    out.push({ key: 'revenue', title: 'Revenue this month', value: revenue, target, name: l.level > 3 ? 'Target reached' : '', ...l });
  }

  const g = model?.goals, c = model?.clarity;
  if (!real || !c || !g) out.push(none('mer', 'MER this month', 'Needs real Shopify sales and ad spend. Press Pull data.'));
  else if (!c.mtdSpend) out.push(none('mer', 'MER this month', 'No ad spend recorded this month.'));
  else if (!c.mtdRevenue) out.push(none('mer', 'MER this month', 'Ad spend but no sales yet this month.'));
  else {
    // Break-even, then the top of the ideal profit range, then the target itself (steps that
    // are equal are merged, so a level always means a real change)
    const all = [[g.breakEvenMer, 1], [g.merCeiling, 2], [g.targetMer, 3]].filter(([v]) => v > 0)
      .reduce((kept, step) => (kept.length && step[0] >= kept[kept.length - 1][0] ? [...kept.slice(0, -1), step] : [...kept, step]), []);
    const l = ladder(c.mtdMer, all.map(([v]) => v), true);
    const nameAt = l.level === 1 ? 0 : all[l.level - 2][1];
    out.push({ key: 'mer', title: 'MER this month', value: c.mtdMer, name: MER_NAMES[nameAt], lower: true, ...l });
  }
  return out;
}

// What can't wait: customers we owe a reply, orders not sent yet, and this person's overdue tasks.
// `packing` is null when the last data pull carried no shipping status, so the page can say so.
const OUR_MOVE = ['New', 'Working on it'];
export function missions({ inquiries = [], orders = [], tasks = [], who = '', day }) {
  const waiting = inquiries.filter((r) => isOpen(r) && OUR_MOVE.includes(r.status)).sort(byWaiting);
  const known = orders.filter((o) => o.ship);
  const toPack = known.filter((o) => o.ship.status !== 'FULFILLED').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const overdue = tasksFor(tasks, who).filter((t) => !taskDone(t) && t.due && t.due < day);
  const since = (iso) => (iso ? Math.max(0, daysBetween(localDay(iso), day)) : null);
  return {
    waiting: { count: waiting.length, oldestDays: waiting.length ? since(waiting[0].last_at || waiting[0].created_at) : null },
    packing: known.length ? { count: toPack.length, oldestDays: toPack.length ? since(toPack[0].createdAt) : null } : null,
    overdue: { count: overdue.length },
  };
}

// Month-to-date revenue against the monthly revenue target. Null without real sales data
// or a target, so demo numbers never show up as progress.
export function salesGoal(model, state) {
  const target = Number(state?.targets?.monthlyRevenueTarget) || 0;
  if (!realSales(state) || !target || !model?.clarity) return null;
  const revenue = model.clarity.mtdRevenue || 0;
  return { revenue, target, pct: Math.min(100, Math.round((revenue / target) * 100)), reached: revenue >= target, monthStart: model.clarity.monthStart };
}

// This month's content targets that have a number set: pieces live against the target
export function contentGoals(items, targets, month) {
  return monthPlan(items || [], targets || [], month).rows.filter((r) => r.target > 0)
    .map((r) => ({ format: r.format, live: r.live, target: r.target, pct: Math.min(100, Math.round((r.live / r.target) * 100)) }));
}
