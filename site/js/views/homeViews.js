// Home (Today) and the five workflow pages. The dashboard is organised the way the
// business runs: every task and idea belongs to a workflow from the Serenity mind map,
// Today leads with the next three things to do (the rest is folded), and each workflow page shows its steps, its
// tasks, its ideas and its numbers together.
import { esc, today, money, pct, merPct } from '../core/util.js';
import { plan } from '../plan/planStore.js';
import { WORKFLOWS, workflowOf, workflowByKey, tasksFor, taskDone, isDone } from '../plan/planner.js';
import { card, addBtn, editBtn, head, avatar, fmtDate } from '../plan/planUi.js';
import { wallReminders } from './wallViews.js';

const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999');

export function miniTask(t, day, showOwner = false) {
  const done = taskDone(t), late = !done && t.due && t.due < day;
  return `<div class="mini-task${done ? ' done' : ''}${late ? ' late' : ''}">
    <input type="checkbox" data-task="${esc(t.id)}"${done ? ' checked' : ''} aria-label="Done: ${esc(t.title)}">
    ${editBtn('tasks', t.id, t.title)}
    <span class="meta">${showOwner && t.owner ? `${esc(t.owner.replace(/, /g, ' and '))} · ` : ''}${t.due ? `${late ? 'Late, ' : ''}${fmtDate(t.due)}` : 'No date'}</span>
  </div>`;
}

const mapFlow = (ui, w) => ui.map?.workflows?.find((x) => x.name === w.name || x.name === w.was) || null;

// Every open task, grouped by workflow, folded away under the short list
export function lanesFold(open, day, title = 'All open tasks by workflow') {
  const lane = (w) => {
    const list = open.filter((t) => workflowOf(t) === w.key).sort(byDue);
    if (!list.length) return '';
    return `<section class="lane">
      <div class="lane-head"><h3><button data-tab="${w.tab}">${esc(w.name)}</button></h3><span class="small muted">${list.length} open</span></div>
      ${list.slice(0, 4).map((t) => miniTask(t, day)).join('')}
      ${list.length > 4 ? `<button class="linkish lane-more" data-tab="${w.tab}">${list.length - 4} more</button>` : ''}
    </section>`;
  };
  return `<details class="card fold" data-fold="lanes"><summary><h3>${title}</h3><span class="small muted">${open.length}</span></summary><div class="wf-lanes">${WORKFLOWS.map(lane).join('')}</div></details>`;
}

const FOCUS = 3;   // Today leads with a short list; the rest is one click away

export function todayPage(M, state, ui) {
  const day = today(), who = plan.me;
  const open = tasksFor(plan.tasks, who).filter((t) => !taskDone(t));
  const late = open.filter((t) => t.due && t.due < day);
  // What to do next: overdue first, then whatever is due soonest; undated tasks only if nothing has a date
  const dated = open.filter((t) => t.due).sort(byDue);
  const next = (dated.length ? dated : open).slice(0, FOCUS);
  const title = new Date(day + 'T00:00').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });
  const sub = !open.length ? 'Nothing open' : `${open.length} open task${open.length === 1 ? '' : 's'}${late.length ? `, ${late.length} overdue` : ''}`;

  const rest = open.length - next.length;

  return `<div class="today-col">
    ${head('Home', title, `${esc(who || 'The team')}: ${sub}`, addBtn('tasks', 'Add task', { owner: who, due: day }))}
      ${card('Do next', next.map((t) => miniTask(t, day)).join('') || '<div class="small muted">Nothing to do. Add a task or pick an idea from the wall</div>',
        rest > 0 ? `<button class="linkish" data-pact="board-all">${rest} more on the task board</button>` : '')}
      ${wallReminders(who, day)}
      <button class="card today-link" data-tab="wf-ads"><span><b>Financials summary</b><span class="small muted">Revenue, ad spend, MER and today's call</span></span><span aria-hidden="true">›</span></button>
      ${rest > 0 ? lanesFold(open, day) : ''}
    </div>`;
}

// The numbers that matter to each workflow, from the latest data pull
function numbersFor(key, M, state, ui) {
  const t = M?.totals, k = (label, value, sub = '') => `<div class="kpi"><div class="label">${label}</div><div class="value">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
  const per = M ? `last ${M.days} days` : '';
  if (key === 'ads' && t?.spend) return [k('Meta spend', money(t.spend), per), k('MER', pct(M.clarity.mer), 'spend ÷ revenue'), k('3-day MER', merPct(M.clarity.mer3), `limit ${pct(M.clarity.bench)}`), k('Call', esc(M.clarity.verdict.label))];
  if (key === 'creative' && M?.ads) {
    const live = M.ads.filter((a) => a.range?.spend > 0), n = (m) => live.filter((a) => a.marvel?.key === m || a.marvel === m).length;
    return [k('Ads with spend', live.length, per), k('Heroes', n('hero'), 'scale towards these'), k('Villains', n('villain'), 'turn off')];
  }
  if (key === 'content') {
    const active = plan.items.filter((i) => !isDone(i));
    return [k('Pieces in production', active.length), k('Waiting for review', plan.items.filter((i) => i.status === 'Review').length), k('Instagram posts pulled', ui.social?.instagram?.posts?.length ?? '—')];
  }
  if (key === 'product' && t?.orders) return [k('Orders', t.orders, per), k('Average order', money(t.total / t.orders)), k('Conversion rate', t.sessions ? pct(t.orders / t.sessions, 2) : '—', 'orders ÷ visits')];
  if (key === 'email') {
    const flows = state.email?.flows || [];
    return [k('Klaviyo flows live', flows.length ? `${flows.filter((f) => /live/i.test(f.status || '')).length} of ${flows.length}` : '—'), k('Campaigns sent', state.email?.campaigns?.length ?? '—', 'last 12 months'), k('Drafts in the drafter', plan.drafts.length)];
  }
  return [];
}

export function workflowPage(key, M, state, ui) {
  const day = today(), w = workflowByKey(key), flow = mapFlow(ui, w);
  const tasks = plan.tasks.filter((t) => workflowOf(t) === key);
  const open = tasks.filter((t) => !taskDone(t)).sort(byDue), done = tasks.filter(taskDone);
  const ideas = plan.idea_wall.filter((i) => workflowOf(i) === key && i.status !== 'Done');
  const nums = numbersFor(key, M, state, ui);
  const steps = flow ? `<section class="card">
      <header><h3>How it runs</h3><div class="small muted">${esc(flow.when)}</div></header>
      <ol class="wf-steps">${flow.steps.map(([a, b, lands]) => `<li class="${lands ? 'lands' : ''}"><b>${esc(a)}</b><span>${esc(b)}</span></li>`).join('')}</ol>
      <div class="wf-foot">${flow.does ? `<div><span class="eyebrow">Claude does</span>${esc(flow.does)}</div>` : ''}<div><span class="eyebrow">Goal</span>${esc(flow.goal)}</div><div><span class="eyebrow">Coming next</span>${esc(flow.next)}</div><div><span class="eyebrow">Services</span>${esc(flow.services)}</div></div>
    </section>` : '';
  return `${head('', w.name, esc(flow?.when || 'Tasks, ideas and numbers for this workflow'), addBtn('tasks', 'Add task', { workflow: w.name, owner: plan.me }))}
    ${nums.length ? `<div class="kpis${nums.length === 3 ? ' k3' : ''}">${nums.join('')}</div>` : ''}
    ${steps}
    <div class="grid g2">
      ${card('To do', `${open.map((t) => miniTask(t, day, true)).join('') || '<div class="small muted">Nothing open in this workflow</div>'}
        ${done.length ? `<details style="margin-top:12px"><summary class="small muted">${done.length} done</summary>${done.map((t) => miniTask(t, day, true)).join('')}</details>` : ''}`, `${open.length} open`)}
      ${card('Ideas', ideas.map((i) => `<div class="mini-row"><span>${editBtn('idea_wall', i.id, i.title)}<div class="small muted">${esc(i.status)}${i.remind_on ? ` · reminder ${fmtDate(i.remind_on)}` : ''}</div></span>${avatar(i.owner)}</div>`).join('')
        || '<div class="small muted">No ideas for this workflow yet</div>', '<button class="linkish" data-tab="wall">Idea wall</button>')}
    </div>`;
}
