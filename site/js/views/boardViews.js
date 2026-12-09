// Task board: tasks as cards in To do, Doing or Done. It opens on today's work (due today or
// overdue, in progress, finished today); All shows every task. Drag a card to another column,
// or change its status on the card (the same thing, for keyboard and touch).
import { esc, today } from '../core/util.js';
import { plan } from '../plan/planStore.js';
import { TASK_STATUSES, WORKFLOWS, workflowOf, workflowByKey, tasksFor, taskDone, localDay, taskStart } from '../plan/planner.js';
import { addBtn, head, avatar, fmtDate } from '../plan/planUi.js';

const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || a.title.localeCompare(b.title);
const DONE_SHOWN = 6;
const HINT = { 'To do': 'Nothing waiting', Doing: 'Drag a task here when you start it', Done: 'Nothing finished yet' };
const HINT_TODAY = { 'To do': 'Nothing due today', Doing: 'Drag a task here when you start it', Done: 'Nothing finished today' };
// Today's work: in progress, due today or overdue, or finished today (changed today since it was added)
const isToday = (t, day) => (taskDone(t) ? t.due === day || (t.updated_at !== t.created_at && localDay(t.updated_at) === day) : t.status === 'Doing' || (t.due && taskStart(t) <= day));

function taskCard(t, day) {
  const done = taskDone(t), late = !done && t.due && t.due < day;
  return `<article class="kb-card${done ? ' done' : ''}" draggable="true" data-drag="tasks:${esc(t.id)}">
    <div role="button" tabindex="0" class="kb-title" data-pact="edit" data-table="tasks" data-id="${esc(t.id)}">${esc(t.title)}</div>
    <div class="kb-meta"><span>${esc(workflowByKey(workflowOf(t)).name)}</span><span class="${late ? 'late' : ''}">${t.due ? `${late ? 'Late, ' : ''}${fmtDate(t.due)}` : 'No date'}</span></div>
    <div class="kb-foot">${avatar(t.owner)}<select class="status-pick" data-pfield="status" data-table="tasks" data-id="${esc(t.id)}" aria-label="Status of ${esc(t.title)}">${TASK_STATUSES.map((s) => `<option${s === (t.status || 'To do') ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
  </article>`;
}

export function taskBoard(M, state, ui) {
  const day = today();
  const who = ui.boardOwner ?? plan.me;        // '' = everyone
  const flow = ui.boardFlow || '';
  const scope = ui.boardScope === 'all' ? 'all' : 'today';
  const mine = tasksFor(plan.tasks, who).filter((t) => !flow || workflowOf(t) === flow);
  const list = scope === 'all' ? mine : mine.filter((t) => isToday(t, day));
  const later = mine.filter((t) => !taskDone(t)).length - list.filter((t) => !taskDone(t)).length;
  const scopeTabs = `<div class="seg" role="tablist" aria-label="Which tasks">${[['today', 'Today'], ['all', 'All']].map(([v, l]) => `<button role="tab" aria-selected="${v === scope}" class="${v === scope ? 'on' : ''}" data-pact="board-scope" data-v="${v}">${l}</button>`).join('')}</div>`;
  const people = [['', 'Everyone'], ...plan.team.map((m) => [m.name, m.name])];
  const tabs = `<div class="seg" role="tablist" aria-label="Whose tasks">${people.map(([v, l]) => `<button role="tab" aria-selected="${v === who}" class="${v === who ? 'on' : ''}" data-pact="board-owner" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
  const pick = `<select class="status-pick kb-flow" data-ui="boardFlow" aria-label="Workflow"><option value="">All workflows</option>${WORKFLOWS.map((w) => `<option value="${w.key}"${w.key === flow ? ' selected' : ''}>${esc(w.name)}</option>`).join('')}</select>`;

  const column = (status) => {
    const cards = list.filter((t) => (TASK_STATUSES.includes(t.status) ? t.status : 'To do') === status).sort(byDue);
    const fold = status === 'Done' && cards.length > DONE_SHOWN;
    const first = fold ? cards.slice(0, DONE_SHOWN) : cards;
    return `<section class="kb-col" data-dropfield="status" data-dropvalue="${status}" aria-label="${status}">
      <header><h3>${status}</h3><span class="small muted">${cards.length}</span>${status === 'To do' ? `<button class="cal-add kb-add" data-pact="new" data-table="tasks" data-defaults="${esc(JSON.stringify({ owner: who, status, due: scope === 'today' ? day : null, workflow: flow ? workflowByKey(flow).name : null }))}" aria-label="Add a task">+</button>` : ''}</header>
      ${first.map((t) => taskCard(t, day)).join('') || `<div class="kb-none small muted">${(scope === 'today' ? HINT_TODAY : HINT)[status]}</div>`}
      ${fold ? `<details><summary class="small muted">${cards.length - DONE_SHOWN} more done</summary>${cards.slice(DONE_SHOWN).map((t) => taskCard(t, day)).join('')}</details>` : ''}
    </section>`;
  };

  const open = list.filter((t) => !taskDone(t)).length;
  const sub = scope === 'today' ? `${esc(who || 'The team')}: ${open} for today${later > 0 ? `, ${later} more later` : ''}` : `${esc(who || 'The team')}: ${open} open`;
  return `${head('Home', 'Task board', `${sub}. Drag a card to another column, or change its status on the card`,
    addBtn('tasks', 'Add task', { owner: who, due: scope === 'today' ? day : null, workflow: flow ? workflowByKey(flow).name : null }))}
    <div class="cal-bar">${tabs}<span class="day-add">${scopeTabs}${pick}</span></div>
    <div class="kb">${TASK_STATUSES.map(column).join('')}</div>`;
}
