// Game view of Home: the same tasks, inquiries, orders and targets as the normal pages,
// shown as quests, urgent missions, shop milestones with levels and progress bars. Every button here is one the
// normal view already has (tick a task, open it, add one, jump to a page).
import { esc, today, money, pct, merPct } from '../core/util.js';
import { plan } from '../plan/planStore.js';
import { tasksFor, taskDone } from '../plan/planner.js';
import { card, addBtn } from '../plan/planUi.js';
import { wallReminders } from './wallViews.js';
import { miniTask, lanesFold } from './homeViews.js';
import { questCount, missions, milestones, monthOverview, salesGoal, contentGoals } from '../plan/game.js';

const QUESTS = 5;
const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');
export const art = (name, cls = '') => `<img class="g-art ${cls}" data-art="${name}" src="img/game/${name}.png" alt="" loading="lazy" decoding="async">`;
const titled = (pic, title) => `${art(pic, 'g-ico')}${title}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const days = (n) => (n === null ? '' : n === 0 ? 'today' : n === 1 ? '1 day' : `${n} days`);
export const bar = (pct, label, tone = '') => `<div class="g-bar ${tone}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${esc(label)}"><i style="width:${pct}%"></i></div>`;

// One shop measure on its ladder: the level reached, a bar to the next level and what it asks for
const pips = (level, levels) => `<span class="g-pips" aria-hidden="true">${Array.from({ length: levels }, (_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('')}</span>`;
const showAs = (key) => (key === 'mer' ? merPct : key === 'rpv' ? (v) => money(v, 2) : (v) => money(v));
function milestone(m) {
  if (m.value === null) return `<div class="g-mile off"><b>${esc(m.title)}</b><span class="small muted">${esc(m.why)}</span></div>`;
  const show = showAs(m.key);
  const next = m.next === null ? 'Top level reached' : `Level ${m.level + 1} at ${show(m.next)}${m.key === 'mer' ? ' or lower' : ''}`;
  return `<div class="g-mile">
      <div class="g-row"><b>${esc(m.title)}</b><span>Level ${m.level} of ${m.levels}</span></div>
      <div class="g-mile-bar">${bar(m.pct, `${m.title}: level ${m.level} of ${m.levels}. ${next}`, 'green')}${m.key === 'revenue' ? art(m.next === null ? 'trophy' : 'gift') : ''}</div>
      <div class="g-row small"><span>${show(m.value)}${m.next === null ? '' : ` / ${show(m.next)}`}</span><span>${m.name ? esc(m.name) : next}</span></div>
    </div>`;
}

// A change against the same days last month. Shown only when last month is in the data.
function delta(v, kind = 'pct', lowerIsBetter = false) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  const flat = Math.abs(v) < 0.0005, up = v > 0, good = flat ? null : up !== lowerIsBetter;
  const text = kind === 'pp' ? `${Math.abs(v * 100).toFixed(1)} pp` : `${Math.abs(v * 100).toFixed(0)}%`;
  return `<span class="g-delta ${good === null ? '' : good ? 'up' : 'down'}"><span aria-hidden="true">${flat ? '•' : up ? '▲' : '▼'}</span> ${flat ? '' : up ? '+' : '−'}${text}</span>`;
}

// The month so far: revenue, revenue per visit, conversion and MER, each with its level where it has one
function overview(month, miles) {
  if (!month) return '<div class="small muted">No sales numbers loaded yet. Press Pull data and this fills in.</div>';
  const lv = (key) => { const m = miles.find((x) => x.key === key); return m && m.value !== null ? `<span class="g-lv">${pips(m.level, m.levels)}Level ${m.level}</span>` : ''; };
  const row = (pic, label, value, level, change) => `<div class="g-stat">${art(pic)}<div><span class="g-stat-label">${label}</span><b class="g-stat-value">${value}</b>${level}</div>${change}</div>`;
  const c = month.change, mer = miles.find((x) => x.key === 'mer');
  return `${row('coins', 'Revenue', money(month.revenue), lv('revenue'), delta(c?.revenue))}
    ${row('bag', 'Revenue per visit', month.rpv === null ? '—' : money(month.rpv, 2), lv('rpv'), delta(c?.rpv))}
    ${row('customers', 'Conversion', month.cr === null ? '—' : pct(month.cr, 1), '', delta(c?.cr, 'pp'))}
    ${mer && mer.value !== null ? row('megaphone', 'MER, lower is better', merPct(mer.value), lv('mer'), '') : ''}
    <div class="small muted">${c ? 'Changes are against the same days last month.' : 'Last month is not in this data pull, so no changes are shown.'}</div>`;
}

function greeting(hour) {
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

export function questHome(M, state, ui) {
  const day = today(), who = plan.me;
  const open = tasksFor(plan.tasks, who).filter((t) => !taskDone(t));
  const dated = open.filter((t) => t.due).sort(byDue);
  const next = (dated.length ? dated : open).slice(0, QUESTS);
  const rest = open.length - next.length;
  const m = missions({ inquiries: plan.inquiries, orders: state.data?.orders || [], tasks: plan.tasks, who, day });
  const date = new Date(day + 'T00:00').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });

  const month = monthOverview(M, state), miles = milestones(M, state);
  const mission = (tab, pic, title, sub) => `<button class="g-mission" data-tab="${tab}">${art(pic)}<span><b>${title}</b><span class="small">${sub}</span></span><span aria-hidden="true">›</span></button>`;
  const urgent = [
    m.waiting.count ? mission('inquiries', 'letter', `${plural(m.waiting.count, 'customer')} waiting for a reply`, `Longest wait: ${days(m.waiting.oldestDays)}`) : '',
    m.packing?.count ? mission('orders', 'parcel', `${plural(m.packing.count, 'order')} to pack`, `Oldest ordered ${m.packing.oldestDays === 0 ? 'today' : `${days(m.packing.oldestDays)} ago`}`) : '',
    m.overdue.count ? mission('board', 'hourglass', `${plural(m.overdue.count, 'quest')} overdue`, 'Open the quest board') : '',
  ].filter(Boolean);
  const clear = `<div class="small muted">Nothing urgent. No customers are waiting${m.packing ? ' and every order has been sent' : ''}.${m.packing ? '' : ' Packing status arrives with the next data pull.'}</div>`;

  const goal = salesGoal(M, state);
  const content = contentGoals(plan.items, plan.targets, day.slice(0, 7));
  const sales = goal
    ? `<div class="g-goal">${art(goal.reached ? 'gift' : 'coins')}<div>
        <div class="g-row"><b>Sales this month</b><span>${goal.pct}%</span></div>
        ${bar(goal.pct, `Sales this month: ${money(goal.revenue)} of ${money(goal.target)}`, 'gold')}
        <div class="g-row small"><span>${money(goal.revenue)} of ${money(goal.target)}</span><span>${goal.reached ? 'Target reached' : `${money(goal.target - goal.revenue)} to go`}</span></div>
      </div></div>`
    : '<div class="small muted">No sales numbers loaded yet. Press Pull data and the sales bar fills in.</div>';
  const pieces = content.map((c) => `<div class="g-goal slim"><div>
      <div class="g-row"><b>${esc(c.format)}</b><span>${c.live} of ${c.target} live</span></div>
      ${bar(c.pct, `${c.format}: ${c.live} of ${c.target} live this month`)}
    </div></div>`).join('');

  return `<div class="g-home">
    <div class="g-top">
      <div><h2 class="week-title">${greeting(new Date().getHours())}${who ? `, ${esc(who)}` : ''}</h2>
        <div class="small muted">${date} · ${open.length ? plural(open.length, 'open quest') : 'no open quests'}</div></div>
      <div class="head-act">${addBtn('tasks', 'Add quest', { owner: who, due: day })}</div>
    </div>
    <div class="g-stage">
      <div class="g-scene" role="img" aria-label="A pixel art shop under cherry blossom, with a cat asleep on the step"></div>
      <div class="g-stack">
        ${card(titled('chart', 'Monthly overview'), overview(month, miles), '', 'g-overview')}
        ${card(titled('flag', 'Milestones'), `<div class="g-miles">${miles.map(milestone).join('')}</div>`, '<button class="linkish" data-tab="wf-ads">See the numbers</button>', 'g-milestones')}
      </div>
    </div>
    ${card(titled('lantern', 'Urgent missions'), urgent.length ? `<div class="g-missions">${urgent.join('')}</div>` : clear, urgent.length ? 'do these first' : '', `g-urgent${urgent.length ? ' hot' : ''}`)}
    <div class="grid g2 g-main">
      ${card(titled('checklist', "Today's quests"), next.map((t) => miniTask(t, day)).join('') || '<div class="small muted">No open quests. Add one, or pick an idea from the wall</div>',
        rest > 0 ? `<button class="linkish" data-pact="board-all">${rest} more on the quest board</button>` : '<button class="linkish" data-pact="board-all">Quest board</button>', 'g-quests')}
      ${card(titled('star', 'Targets'), `${sales}${pieces}`, '<button class="linkish" data-tab="costs">Change the sales target</button>', 'g-goals')}
    </div>
    ${wallReminders(who, day)}
    <button class="card today-link" data-tab="wf-ads"><span><b>Financials summary</b><span class="small muted">Revenue, ad spend, MER and today's call</span></span><span aria-hidden="true">›</span></button>
    ${rest > 0 ? lanesFold(open, day, 'All open quests by workflow') : ''}
  </div>`;
}

// The player card at the top of the menu, in game view
export function playerCard(who) {
  const s = questCount(plan.tasks, who);
  return `<div class="pl-top"><span class="pl-av">${esc(who[0].toUpperCase())}</span><div><b>${esc(who)}</b><small>${plural(s.open, 'open quest')} · ${s.done} finished</small></div></div>`;
}

// The minimise button on each window's title bar (pastel and desktop looks). A folded window keeps
// only its title bar; which ones are folded is remembered per page in this browser.
const MIN_KEY = 'serenity-min';
const minned = () => { try { return new Set(JSON.parse(localStorage.getItem(MIN_KEY) || '[]')); } catch { return new Set(); } };
const minKey = (card, tab) => `${tab}:${(card.querySelector(':scope > header h3')?.textContent || '').trim()}`;
export function windowButtons(root, tab) {
  const look = document.documentElement.dataset.game;
  if (look !== 'pastel' && look !== 'desktop') return;
  const closedSet = minned();
  for (const head of root.querySelectorAll('.card > header')) {
    const card = head.parentElement;
    if (card.parentElement.closest('.card')) continue;
    const closed = closedSet.has(minKey(card, tab));
    card.classList.toggle('g-closed', closed);
    const b = document.createElement('button');
    b.className = 'g-min'; b.type = 'button'; b.dataset.min = '';
    b.setAttribute('aria-expanded', String(!closed));
    b.setAttribute('aria-label', 'Minimise or open this window');
    head.append(b);
  }
}
export function toggleWindow(button, tab) {
  const card = button.closest('.card'), key = minKey(card, tab), set = minned(), closed = !set.has(key);
  if (closed) set.add(key); else set.delete(key);
  card.classList.toggle('g-closed', closed);
  button.setAttribute('aria-expanded', String(!closed));
  try { localStorage.setItem(MIN_KEY, JSON.stringify([...set])); } catch { /* ignore */ }
}
