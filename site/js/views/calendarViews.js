// Calendar: the team to-do list, content due dates, idea reminders, key dates and launches,
// per person, by day, week or month. Everything on it is edited in place or in the edit sheet;
// tasks and ideas can also be dragged to another day.
import { esc, today, addDays } from '../core/util.js';
import { plan } from '../plan/planStore.js';
import { calendarEvents, monthGrid, weekOf, taskDone, gcalLink, tasksFor, ownedBy, ownersOf, taskStart } from '../plan/planner.js';
import { card, empty, addBtn, editBtn, head, chip, avatar, monthLabel, fmtDate } from '../plan/planUi.js';
import { remindButtons } from './wallViews.js';
import { keyDates } from './planViews.js';

const VIEWS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month']];
const DRAG = { task: 'tasks', idea: 'idea_wall' };   // what can be dragged to another day
const KIND_LABEL = { task: 'Task', content: 'Content', idea: 'Idea reminder', date: 'Key date', launch: 'Launch' };

const ownerPick = (t) => `<select class="status-pick" data-pfield="owner" data-table="tasks" data-id="${esc(t.id)}" aria-label="Owner">
  <option value="">Everyone</option>${plan.team.map((m) => `<option${m.name === t.owner ? ' selected' : ''}>${esc(m.name)}</option>`).join('')}${ownersOf(t).length > 1 ? `<option value="${esc(t.owner)}" selected>${esc(ownersOf(t).join(' and '))}</option>` : ''}</select>`;
const datePick = (t) => `<input type="date" class="date-pick" data-pfield="due" data-table="tasks" data-id="${esc(t.id)}" value="${esc(t.due || '')}" aria-label="${taskStart(t) !== t.due ? 'Last day' : 'Date'}">`;
const spanNote = (t) => (t.due && taskStart(t) !== t.due ? `<div class="small muted">${fmtDate(taskStart(t))} to ${fmtDate(t.due)}</div>` : '');
const toTask = (id, date = '') => `<button class="btn sm" data-pact="idea-to-task" data-id="${esc(id)}" data-v="${esc(date)}">Make it a task</button>`;

// One editable line: tick it off, rename it, move it, hand it to someone
function taskRow(t, day) {
  const done = taskDone(t), late = !done && t.due && t.due < day;
  return `<div class="t-row${done ? ' done' : ''}${late ? ' late' : ''}">
    <input type="checkbox" data-task="${esc(t.id)}"${done ? ' checked' : ''} aria-label="Done">
    <div class="t-main">${editBtn('tasks', t.id, t.title)}${spanNote(t)}${t.notes ? `<div class="small muted">${esc(t.notes)}</div>` : ''}</div>
    ${datePick(t)}${ownerPick(t)}
    ${t.due ? `<a class="gcal small" href="${esc(gcalLink({ ...t, date: taskStart(t), end: t.due, notes: t.notes || '' }))}" target="_blank" rel="noopener noreferrer" title="Add to Google Calendar">Google ↗</a>` : '<span></span>'}
  </div>`;
}

function otherRow(e, day) {
  const idea = e.kind === 'idea';
  return `<div class="t-row other${e.done ? ' done' : ''}">
    <span class="t-kind k-${e.kind}" title="${KIND_LABEL[e.kind]}"></span>
    <div class="t-main">${editBtn(e.table, e.id, e.title)}<div class="small muted">${chip(KIND_LABEL[e.kind])}${esc(e.notes)}</div>${idea ? `<div class="w-actions" style="margin-top:8px">${e.date <= day ? remindButtons(e) : ''}${toTask(e.id)}</div>` : ''}</div>
    ${idea ? `<input type="date" class="date-pick" data-pfield="remind_on" data-table="idea_wall" data-id="${esc(e.id)}" value="${esc(e.date)}" aria-label="Date">` : `<span class="small muted">${fmtDate(e.date)}</span>`}
    <span class="small">${e.owner ? `${avatar(e.owner)}` : '<span class="muted">Everyone</span>'}</span>
    <a class="gcal small" href="${esc(gcalLink(e))}" target="_blank" rel="noopener noreferrer" title="Add to Google Calendar">Google ↗</a>
  </div>`;
}

// One entry in a month or week cell. Tasks and ideas can be dragged to another day
const eventChip = (e) => `<div role="button" tabindex="0" class="cal-ev k-${e.kind}${e.done ? ' done' : ''}${e.pos ? ` span span-${e.pos}` : ''}" data-pact="edit" data-table="${e.table}" data-id="${esc(e.id)}"${DRAG[e.kind] ? ` draggable="true" data-drag="${DRAG[e.kind]}:${esc(e.id)}" data-dragday="${e.on || e.date}"` : ''} title="${esc(e.title)}${e.owner ? ` (${esc(e.owner)})` : ''}${e.end && e.end !== e.date ? `, ${shortDay(e.date)} to ${shortDay(e.end)}` : ''}">${esc(e.title)}</div>`;
const longDate = (d) => new Date(d + 'T00:00').toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDay = (d) => new Date(d + 'T00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });

export function calendar(M, state, ui) {
  const day = today();
  const view = ui.calView || 'month';
  const at = ui.calDay || day;                 // the day the week and day views are on
  const month = ui.teamMonth || day.slice(0, 7);
  const who = ui.calOwner ?? plan.me;          // '' = everyone
  // Game view lays the calendar out like Google Calendar: kinds can be switched off, and a full day shows "+N more"
  const game = !!ui.game, hidden = game ? ui.calHide || [] : [];
  const events = calendarEvents(plan, who).filter((e) => !hidden.includes(e.kind));
  const byDate = {};
  // A task over several days is on every one of its days; those go first so the bars line up
  for (const e of events) {
    if (!e.end || e.end <= e.date) { (byDate[e.date] = byDate[e.date] || []).push(e); continue; }
    for (let d = e.date; d <= e.end; d = addDays(d, 1)) (byDate[d] = byDate[d] || []).unshift({ ...e, on: d, pos: d === e.date ? 'first' : d === e.end ? 'last' : 'mid' });
  }
  const taskOf = (e) => plan.tasks.find((t) => t.id === e.id);
  const mine = tasksFor(plan.tasks, who);
  const open = mine.filter((t) => !taskDone(t));
  const wk = weekOf(day), shown = weekOf(at);
  const rows = (d) => (byDate[d] || []).map((e) => (e.kind === 'task' ? taskRow(taskOf(e), day) : otherRow(e, day))).join('');
  const dayBtn = (date, label) => `<button class="cal-num" data-pact="cal-day" data-v="${date}" title="Open ${fmtDate(date)}">${label}</button>`;
  const addOn = (date) => `<button class="cal-add" data-pact="new" data-table="tasks" data-defaults="${esc(JSON.stringify({ due: date, owner: who }))}" aria-label="Add a task on ${fmtDate(date)}">+</button>`;

  const MAX = 3;
  const dayChips = (date) => {
    const list = byDate[date] || [];
    if (!game || list.length <= MAX + 1) return list.map(eventChip).join('');
    return `${list.slice(0, MAX).map(eventChip).join('')}<button class="cal-more" data-pact="cal-day" data-v="${date}" aria-label="${list.length - MAX} more on ${fmtDate(date)}, open the day">+${list.length - MAX} more</button>`;
  };
  const cell = ({ date, inMonth }) => `<div class="cal-day${inMonth ? '' : ' out'}${date === day ? ' today' : ''}" data-dropfield="date" data-dropvalue="${date}">
      <div class="cal-top">${dayBtn(date, Number(date.slice(8)))}${addOn(date)}</div>
      ${dayChips(date)}
    </div>`;
  const weekCol = (n) => {
    const date = addDays(shown.start, n), list = byDate[date] || [];
    return `<div class="wk-day${date === day ? ' today' : ''}" data-dropfield="date" data-dropvalue="${date}">
      <div class="wk-head"><span class="small muted">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][n]}</span>${dayBtn(date, Number(date.slice(8)))}${addOn(date)}</div>
      ${list.map(eventChip).join('') || '<div class="wk-none small muted">Nothing</div>'}
    </div>`;
  };

  // Day by day: a task over several days is listed once, on its first day in this month
  const listOn = (e) => (e.end && e.date.slice(0, 7) < month && e.end.slice(0, 7) >= month ? `${month}-01` : e.date);
  const agendaOf = {};
  for (const e of events) { const d = listOn(e); if (d.slice(0, 7) === month) (agendaOf[d] = agendaOf[d] || []).push(e); }
  const days = Object.keys(agendaOf).sort();
  const agendaRows = (d) => agendaOf[d].map((e) => (e.kind === 'task' ? taskRow(taskOf(e), day) : otherRow(e, day))).join('');
  const agenda = days.map((d) => `<div class="t-day${d === day ? ' today' : ''}"><div class="t-date"><b>${Number(d.slice(8))}</b><span>${new Date(d + 'T00:00').toLocaleDateString('en-AU', { weekday: 'short' })}</span></div>
    <div class="t-list">${agendaRows(d)}</div></div>`).join('');
  const undated = mine.filter((t) => !t.due);
  const late = open.filter((t) => t.due && t.due < day);
  const looseIdeas = plan.idea_wall.filter((i) => !i.remind_on && !['Done', 'Archived'].includes(i.status) && ownedBy(i, who));

  const people = [['', 'Everyone'], ...plan.team.map((m) => [m.name, m.name])];
  const seg = (label, list, on, act) => `<div class="seg" role="tablist" aria-label="${label}">${list.map(([v, l]) => `<button role="tab" aria-selected="${v === on}" class="${v === on ? 'on' : ''}" data-pact="${act}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
  const unit = view === 'month' ? 'month' : view;
  const title = view === 'month' ? monthLabel(month) : view === 'week' ? `${shortDay(shown.start)} to ${shortDay(shown.end)}` : longDate(at);
  const onToday = view === 'month' ? month === day.slice(0, 7) : view === 'week' ? shown.start === wk.start : at === day;
  const gNav = `<div class="cal-nav"><button class="btn" data-pact="cal-shift" data-v="0"${onToday ? ' aria-current="date"' : ''}>Today</button><button class="btn" data-pact="cal-shift" data-v="-1" aria-label="Previous ${unit}">‹</button><button class="btn" data-pact="cal-shift" data-v="1" aria-label="Next ${unit}">›</button><b class="serif cal-month">${title}</b></div>`;
  const kinds = `<div class="g-kinds" role="group" aria-label="Show on the calendar">${Object.entries(KIND_LABEL).map(([k, l]) => `<button class="g-kind k-${k}" data-pact="cal-kind" data-v="${k}" aria-pressed="${!hidden.includes(k)}"><i></i>${l}</button>`).join('')}</div>`;
  const nav = `<div class="cal-nav"><button class="btn" data-pact="cal-shift" data-v="-1" aria-label="Previous ${unit}">‹</button><b class="serif cal-month">${title}</b><button class="btn" data-pact="cal-shift" data-v="1" aria-label="Next ${unit}">›</button>${onToday ? '' : '<button class="btn" data-pact="cal-shift" data-v="0">Today</button>'}</div>`;
  const stat = (label, n, cls = '') => `<div class="kpi"><div class="label">${label}</div><div class="value ${cls}">${n}</div></div>`;
  const legend = game ? '<div class="small muted" style="margin:12px 0 0">Crossed out = done. Drag a task or an idea to another day to move it. A bar across days is a task over several days</div>' : `<div class="legend small" style="margin:12px 0 0">${Object.entries(KIND_LABEL).map(([k, l]) => `<span><i class="k-${k}"></i>${l}</span>`).join('')}<span class="muted">Crossed out = done. Drag a task or an idea to another day to move it. A shaded bar is a task over several days</span></div>`;
  const wds = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const main = view === 'month'
    ? `<section class="card cal-card"><div class="cal team-cal">${wds.map((d) => `<div class="cal-wd">${d}</div>`).join('')}${monthGrid(month).flat().map(cell).join('')}</div>${legend}</section>`
    : view === 'week'
      ? `<section class="card cal-card"><div class="wk-grid team-cal">${wds.map((_, n) => weekCol(n)).join('')}</div>${legend}</section>`
      : card(at === day ? 'Today' : fmtDate(at), rows(at) ? `<div class="t-list">${rows(at)}</div>` : empty('Nothing on this day'),
        `<span class="day-add">${addBtn('tasks', 'Add task', { owner: who, due: at }, '')}${addBtn('idea_wall', 'Add idea', { owner: who, remind_on: at }, '')}</span>`);

  return `${head('Production', who ? `${esc(who)}'s calendar` : 'Team calendar', 'Tasks, content due dates, idea reminders, key dates and launches',
    `${addBtn('tasks', 'Add task', { owner: who, due: view === 'month' ? day : at })}<button class="btn" data-pact="export-ics" title="Download a calendar file for Google, Apple or Proton Calendar">Export .ics</button>`)}
    ${game ? `<div class="cal-bar g-cal">${gNav}${seg('Whose calendar', people, who, 'cal-owner')}${seg('Calendar view', VIEWS, view, 'cal-view')}</div>${kinds}`
      : `<div class="cal-bar">${seg('Whose calendar', people, who, 'cal-owner')}${nav}${seg('Calendar view', VIEWS, view, 'cal-view')}</div>`}
    <div class="kpis">${stat('Open tasks', open.length)}${stat('Due this week', open.filter((t) => t.due && t.due >= wk.start && t.due <= wk.end).length)}${stat('Overdue', late.length, late.length ? 'c-bad' : '')}${stat('Done', mine.length - open.length, 'c-good')}</div>
    ${main}
    ${late.length ? card(`${late.length} overdue`, `<div class="t-list">${late.map((t) => taskRow(t, day)).join('')}</div>`, 'move the date or tick it off', 'warn-card') : ''}
    ${view === 'month' ? card(`${monthLabel(month)}, day by day`, agenda || empty('Nothing on the calendar this month', addBtn('tasks', 'Add task', { owner: who, due: `${month}-01` }))) : ''}
    ${keyDates(day)}
    ${undated.length ? card('Tasks with no date', `<div class="t-list">${undated.map((t) => taskRow(t, day)).join('')}</div>`, 'pick a date to put it on the calendar') : ''}
    ${looseIdeas.length ? card('Ideas with no date', `<div class="t-list">${looseIdeas.map((i) => `<div class="t-row idea-row" draggable="true" data-drag="idea_wall:${esc(i.id)}">
        <span class="t-kind k-idea" title="Idea"></span>
        <div class="t-main">${editBtn('idea_wall', i.id, i.title)}<div class="small muted">${esc(i.status)}</div></div>
        <input type="date" class="date-pick" data-pfield="remind_on" data-table="idea_wall" data-id="${esc(i.id)}" value="" aria-label="Date for ${esc(i.title)}">
        <span class="small">${i.owner ? avatar(i.owner) : '<span class="muted">Everyone</span>'}</span>${toTask(i.id, view === 'month' ? day : at)}</div>`).join('')}</div>`,
      '<button class="linkish" data-tab="wall">Idea wall</button>') : ''}
    ${card('Team', `<div class="t-list">${plan.team.map((m) => `<div class="mini-row"><span style="display:flex;gap:10px;align-items:center">${avatar(m.name)}${editBtn('team', m.email, m.name)}</span><span class="small muted">${(() => { const l = tasksFor(plan.tasks, m.name), d = l.filter(taskDone).length; return `${l.length - d} open · ${d} done`; })()}</span></div>`).join('')}</div><div style="margin-top:12px">${addBtn('team', 'Add person', {}, '')}</div>`, 'rename, add or remove people')}
    <p class="small muted cal-help"><b>Sync with Google Calendar:</b> press Export .ics, then in Google Calendar open Settings → Import &amp; export → Import and choose a calendar (one per person works well). Importing a newer export updates the same events. "Google ↗" on a line adds just that one. A calendar that updates by itself needs the dashboard online, which comes with the team database.</p>`;
}
