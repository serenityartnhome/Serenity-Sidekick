// Idea wall: every idea the team has, about anything (products, marketing, the store,
// customers). Each idea can carry a reminder that brings it back on a date.
import { esc, safeUrl, today } from '../core/util.js';
import { plan } from '../plan/planStore.js';
import { WALL_STATUSES, wallDue, wallOrder, daysBetween } from '../plan/planner.js';
import { card, empty, addBtn, head, avatar, fmtDate, relDays } from '../plan/planUi.js';

// Each idea's place on the calendar: its date (pick or change it here) and a way to open that day
const remindLine = (i, day) => {
  if (i.status === 'Done' || i.status === 'Archived') return '';
  const late = i.remind_on && i.remind_on <= day;
  const repeat = i.remind_on && i.remind_repeat && i.remind_repeat !== 'Once' ? `, then ${i.remind_repeat.toLowerCase()}` : '';
  return `<div class="w-remind${late ? ' due' : ''}">
    <label><span>${!i.remind_on ? 'Put on the calendar' : late ? `Due ${esc(relDays(daysBetween(day, i.remind_on)))}${esc(repeat)}` : `On the calendar${esc(repeat)}`}</span>
      <input type="date" class="date-pick" data-pfield="remind_on" data-table="idea_wall" data-id="${esc(i.id)}" value="${esc(i.remind_on || '')}" aria-label="Calendar date for ${esc(i.title)}"></label>
    ${i.remind_on ? `<button class="linkish" data-pact="cal-go" data-v="${esc(i.remind_on)}">Open day</button>` : ''}
  </div>`;
};

// The buttons a reminder needs, used on the wall and on This week
export const remindButtons = (i) => `<button class="btn" data-pact="wall-revisit" data-id="${esc(i.id)}" title="Mark it looked at; a repeating reminder moves to its next date">Revisited</button>
  <button class="btn" data-pact="wall-snooze" data-id="${esc(i.id)}">Snooze a week</button>`;

function note(i, day) {
  const due = i.remind_on && i.remind_on <= day && !['Done', 'Archived'].includes(i.status);
  return `<article class="w-note${i.pinned ? ' pinned' : ''}${due ? ' due' : ''}${i.status === 'Done' ? ' done' : ''}${i.status === 'Archived' ? ' archived' : ''}">
    <div class="w-top"><span class="tag">${esc(i.category || 'Other')}</span>
      <button class="w-pin" data-pact="wall-pin" data-id="${esc(i.id)}" aria-pressed="${!!i.pinned}" title="${i.pinned ? 'Unpin' : 'Pin to the top'}">${i.pinned ? 'Pinned' : 'Pin'}</button></div>
    <button class="w-title" data-pact="edit" data-table="idea_wall" data-id="${esc(i.id)}">${esc(i.title)}</button>
    ${i.notes ? `<p class="w-notes">${esc(i.notes)}</p>` : ''}
    ${safeUrl(i.link) ? `<a class="small" href="${esc(safeUrl(i.link))}" target="_blank" rel="noopener noreferrer">Open link ↗</a>` : ''}
    ${remindLine(i, day)}
    <div class="w-foot">${avatar(i.owner)}<select class="status-pick" data-pfield="status" data-table="idea_wall" data-id="${esc(i.id)}" aria-label="Status">${WALL_STATUSES.map((s) => `<option${s === i.status ? ' selected' : ''}>${s}</option>`).join('')}</select></div>
    ${due ? `<div class="w-actions">${remindButtons(i)}</div>` : ''}
  </article>`;
}

export function ideaWall(M, state, ui) {
  const day = today();
  const f = ui.wallFilter || 'Open';
  const filters = ['Open', ...WALL_STATUSES];   // Open = New and Exploring together
  const all = wallOrder(plan.idea_wall, day);
  const shown = all.filter((i) => (f === 'Open' ? !['Done', 'Archived'].includes(i.status) : i.status === f));
  const due = wallDue(plan.idea_wall, '', day);
  const count = (s) => all.filter((i) => i.status === s).length;
  const seg = `<div class="seg w-filter" role="tablist" aria-label="Show">${filters.map((x) => `<button role="tab" aria-selected="${x === f}" class="${x === f ? 'on' : ''}" data-pact="wall-filter" data-v="${x}">${x}${WALL_STATUSES.includes(x) ? ` <span class="muted">${count(x)}</span>` : ''}</button>`).join('')}</div>`;
  return `${head('Today', 'Idea wall', 'Things to do that have no date or person yet. Give one a date and it goes on the calendar',
    `${addBtn('idea_wall', 'Add idea', { owner: plan.me })}<button class="btn" data-tab="calendar">Calendar</button>`)}
    ${due.length ? `<div class="banner">${due.length === 1 ? '1 idea is due for a look today. It is at the top of the wall' : `${due.length} ideas are due for a look today. They are at the top of the wall`}</div>` : ''}
    ${seg}
    ${shown.length ? `<div class="w-grid">${shown.map((i) => note(i, day)).join('')}</div>`
      : empty(f === 'Open' ? 'No open ideas yet' : 'Nothing here', addBtn('idea_wall', 'Add idea', { owner: plan.me }))}`;
}

// The reminders card on This week
export function wallReminders(who, day) {
  const due = wallDue(plan.idea_wall, who, day);
  if (!due.length) return '';
  return card(`${due.length} idea${due.length === 1 ? '' : 's'} to revisit`, `<div class="t-list">${due.map((i) => `<div class="mini-row w-row">
      <div><button class="linkish" data-pact="edit" data-table="idea_wall" data-id="${esc(i.id)}">${esc(i.title)}</button>
        <div class="small muted">${esc(i.category || '')} · due ${fmtDate(i.remind_on)}${i.owner ? ` · ${esc(i.owner)}` : ''}</div></div>
      <div class="w-actions">${remindButtons(i)}</div></div>`).join('')}</div>`, '<button class="linkish" data-tab="wall">Open the idea wall</button>');
}
