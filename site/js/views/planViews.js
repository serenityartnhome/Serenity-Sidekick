// Production screens: This week (my queue), Production, Review queue, Monthly plan,
// Launches and Key dates. (model, state, ui) -> HTML string, like views.js.
import { esc, safeUrl, today, addDays } from '../core/util.js';
import { plan } from '../plan/planStore.js';
import {
  CHANNELS, FORMATS, STATUSES, STAGE_GROUPS, LAUNCH_STATUSES, CHECKLISTS, PLAN_AHEAD_DAYS,
  weekBuckets, reviewQueue, ageDays, ageTone, monthPlan, launchSummary, sortLaunches, nextLaunch, upcomingDates,
  refreshSuggestions, isDone, stageGroup, daysBetween, localDay,
} from '../plan/planner.js';
import { wallReminders } from './wallViews.js';
import {
  card, empty, addBtn, editBtn, head, badge, chip, avatar, CHANNEL_ICON, fmtDate, shortDate, monthLabel, relDays,
  launchName, quickSelect, setupBanner, exampleBanner, sourceChip,
} from '../plan/planUi.js';

const banners = () => exampleBanner();
const ideaSource = (i) => plan.ideas.find((x) => x.id === i.idea_id)?.source_id;
const ageBadge = (i, day) => {
  const d = ageDays(i.status_since, day);
  return `<span class="badge ${ageTone(d)}" title="Days in ${esc(i.status)}">${d}d</span>`;
};

function itemRow(i, day, { note = false } = {}) {
  const late = !isDone(i) && i.due && i.due < day;
  const launch = launchName(i.launch_id);
  return `<div class="p-row${late ? ' late' : ''}">
    <span class="ch" title="${esc(i.channel)}">${CHANNEL_ICON[i.channel] || '•'}</span>
    <div class="p-main"><button class="linkish" data-pact="open-item" data-id="${esc(i.id)}">${esc(i.title)}</button>
      <div class="small muted">${esc(i.format || i.channel)}${i.platform ? ` · ${esc(i.platform)}` : ''}${launch ? ` · ${chip(launch)}` : ''}</div>
      ${note && i.review_note ? `<div class="review-note"><b>Changes requested:</b> ${esc(i.review_note)}</div>` : ''}</div>
    <div class="p-owner">${avatar(i.owner)}</div>
    <div class="p-due small ${late ? 'c-bad' : 'muted'}">${i.due ? `${fmtDate(i.due)}${late ? ` · ${relDays(daysBetween(day, i.due))}` : ''}` : 'No date'}</div>
    <div>${quickSelect('items', i, 'status', STATUSES, 'Status')}</div>
  </div>`;
}
const itemList = (list, day, none, opts) => (list.length ? `<div class="p-list">${list.map((i) => itemRow(i, day, opts)).join('')}</div>` : `<div class="small muted p-none">${none}</div>`);

// ============================================================ THIS WEEK (my queue)
export function week(M, state, ui) {
  const day = today();
  const who = ui.weekOwner ?? plan.me;          // '' = everyone
  const b = weekBuckets(plan.items, day, who || null);
  const all = weekBuckets(plan.items, day);
  const nl = nextLaunch(plan.launches, day);
  const refresh = refreshSuggestions(M).filter((s) => !plan.items.some((i) => i.notes?.includes(`[${s.key}]`)));
  const inReview = plan.items.filter((i) => i.status === 'Review').length;
  const dates = upcomingDates(plan.key_dates, day, 42).filter((d) => d.planNow);

  const picker = `<select data-pact-change="week-owner" aria-label="Whose queue">
    <option value=""${who ? '' : ' selected'}>Everyone</option>${plan.team.map((t) => `<option${t.name === who ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select>`;

  const stats = `<div class="kpis">
    <div class="kpi"><div class="label">Active pieces</div><div class="value">${b.active}</div><div class="sub">${who ? `owned by ${esc(who)}` : 'whole team'}</div></div>
    <div class="kpi"><div class="label">Due this week</div><div class="value">${b.thisWeek.length}</div><div class="sub">to ${shortDate(b.week.end)}</div></div>
    <div class="kpi"><div class="label">Sent back</div><div class="value ${b.sentBack.length ? 'c-warn' : ''}">${b.sentBack.length}</div><div class="sub">feedback to action</div></div>
    <div class="kpi"><div class="label">Late</div><div class="value ${b.late.length ? 'c-bad' : ''}">${b.late.length}</div><div class="sub">past due, not scheduled</div></div></div>`;

  const launchCard = nl ? (() => {
    const s = launchSummary(nl, plan.items, day);
    return `<section class="card launch-strip"><div><div class="eyebrow">Next launch</div>
      <div class="ls-name serif">${esc(nl.name)}</div><div class="small muted">${fmtDate(nl.launch_on, false)}</div></div>
      <div class="ls-count"><b>${s.daysLeft}</b><span class="small muted">days to go</span></div>
      <div class="ls-count"><b>${s.ready}/${s.pieces.length}</b><span class="small muted">ready</span></div>
      <div class="small">${s.missing.length ? `<span class="c-warn">No ${s.missing.join(', ').toLowerCase()} yet</span>` : '<span class="c-good">Every channel covered</span>'}</div>
      <button class="btn" data-tab="launches">Open launch</button></section>`;
  })() : '';

  const side = `<div class="side-col">
    ${launchCard}
    <section class="card"><div class="eyebrow">This week</div><h3 class="serif" style="font-size:22px;margin:4px 0 8px">Keep the work moving.</h3>
      <div class="kv"><span>Team active pieces</span><b>${all.active}</b></div>
      <div class="kv"><span>Waiting for review</span><b>${inReview}</b></div>
      <div class="kv"><span>Scheduled</span><b>${plan.items.filter((i) => i.status === 'Scheduled').length}</b></div>
      <button class="btn" style="width:100%;margin-top:10px" data-tab="review">Open review queue →</button></section>
    ${refresh.length ? card('Ads needing a refresh', `<div class="p-list">${refresh.map((s) => `<div class="mini-row"><div><b>${esc(s.title)}</b><div class="small muted">${esc(s.why)}</div></div>
      <button class="btn" data-pact="plan-refresh" data-key="${esc(s.key)}" data-title="${esc(s.title)}">Plan ad</button></div>`).join('')}</div>`, 'from the Ads tab') : ''}
    ${dates.length ? card('Key dates coming up', dates.map((d) => `<div class="kv"><span>${esc(d.name)}<div class="small muted">${fmtDate(d.on_date)} · ${relDays(d.daysLeft)}</div></span></div>`).join(''), `inside the ${PLAN_AHEAD_DAYS}-day window`) : ''}
  </div>`;

  const mainCol = plan.items.length ? `
    ${b.sentBack.length ? card('Sent back with notes', itemList(b.sentBack, day, '', { note: true }), 'changes requested in review', 'warn-card') : ''}
    ${b.late.length ? card('<span class="c-bad">Late</span>', itemList(b.late, day, '')) : ''}
    ${card('Due this week', itemList(b.thisWeek, day, 'Nothing due this week.'), `${shortDate(b.week.start)} – ${shortDate(b.week.end)}`)}
    ${card('Coming next week', itemList(b.nextWeekItems, day, 'Nothing due next week yet.'), `${shortDate(b.nextWeek.start)} – ${shortDate(b.nextWeek.end)}`)}
    ${b.undated.length ? card('No due date', itemList(b.undated, day, ''), 'give these a date') : ''}`
    : card('Start here', empty('Nothing planned yet. Add the first post, ad, blog or email, or load the example records from Research home to see how it works.',
      `${addBtn('items', '+ Add first piece', { due: day, owner: plan.me })} <button class="btn" data-tab="research">Research home</button>`));

  return `${setupBanner()}${banners()}${head('Production', 'A little focus. A lot of good work.', `${who ? `${esc(who)}'s queue` : "The team's queue"} for ${shortDate(b.week.start)} – ${shortDate(b.week.end)}.`,
    `${picker}${addBtn('items', '+ Add piece', { due: day, owner: who || plan.me })}`)}${stats}
    <div class="two-col"><div class="grid">${wallReminders(who, day)}${mainCol}</div>${side}</div>`;
}

// ============================================================ PRODUCTION (list + selected piece)
function filterBar(ui) {
  const f = ui.planFilter;
  const owners = [...new Set(plan.team.map((t) => t.name).concat(plan.items.map((i) => i.owner)).filter(Boolean))];
  const sel = (k, label, opts) => `<select data-pfilter="${k}" aria-label="${label}"><option value="">${label}: all</option>${opts.map(([v, t]) => `<option value="${esc(v)}"${f[k] === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const pairs = (a) => a.map((x) => [x, x]);
  return `<div class="filters">${sel('channel', 'Channel', pairs(CHANNELS))}${sel('format', 'Format', pairs(Object.keys(FORMATS)))}${sel('owner', 'Owner', pairs(owners))}${sel('launch', 'Launch', plan.launches.map((l) => [l.id, l.name]))}
    <label class="toggle"><input type="checkbox" data-pfilter="showLive"${f.showLive ? ' checked' : ''}> Include live</label>
    <button class="btn" data-pact="reset-filters">Reset</button></div>`;
}

const matches = (i, f) => (!f.channel || i.channel === f.channel) && (!f.format || i.format === f.format) && (!f.owner || i.owner === f.owner) && (!f.launch || i.launch_id === f.launch) && (f.showLive || i.status !== 'Live');

export function itemDetail(i, day, ui) {
  if (!i) return `<section class="card">${empty('Select a piece to see its checklist, notes and history.')}</section>`;
  const next = STATUSES[STATUSES.indexOf(i.status) + 1];
  const list = CHECKLISTS[i.channel] || CHECKLISTS.Social;
  const done = list.filter((_, n) => i.checklist?.[n]).length;
  const tab = ui.detailTab || 'comments';
  const row = (k, v) => `<div class="kv"><span class="muted">${k}</span><span>${v}</span></div>`;
  return `<section class="card item-detail">
    <header><div><div class="eyebrow">${esc(i.channel)} · ${esc(i.format || '')}</div><h3 class="serif" style="font-size:24px">${esc(i.title)}</h3></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${editBtn('items', i.id, 'Edit', 'btn')}
      ${i.status === 'Review' ? `<button class="btn" data-pact="send-back" data-id="${esc(i.id)}">↩ Send back</button><button class="btn primary" data-pact="approve" data-id="${esc(i.id)}">✓ Approve</button>`
        : next ? `<button class="btn primary" data-pact="advance" data-id="${esc(i.id)}">Move to ${esc(next)} →</button>` : badge('Live')}</div></header>
    ${i.review_note ? `<div class="review-note"><b>Changes requested:</b> ${esc(i.review_note)}</div>` : ''}
    <div class="detail-grid">
      <div>
        <div class="sub-head"><b>Checklist</b><span class="small muted">${done} / ${list.length} done</span></div>
        ${list.map((t, n) => `<label class="check"><input type="checkbox" data-check="${n}" data-id="${esc(i.id)}"${i.checklist?.[n] ? ' checked' : ''}> ${esc(t)}</label>`).join('')}
        ${i.notes ? `<div class="sub-head"><b>Brief</b></div><p class="small pre">${esc(i.notes)}</p>` : ''}
        <div class="seg small-seg" style="margin-top:14px">${['comments', 'history'].map((t) => `<button class="${tab === t ? 'on' : ''}" data-pact="detail-tab" data-v="${t}">${t === 'comments' ? `Comments <span class="muted">${(i.comments || []).length}</span>` : 'History'}</button>`).join('')}</div>
        ${tab === 'comments'
          ? `${(i.comments || []).map((c) => `<div class="comment">${avatar(c.by)}<div><b>${esc(c.by || 'Someone')}</b> <span class="small muted">${fmtDate(c.at)}</span><p>${esc(c.text)}</p></div></div>`).join('') || '<div class="small muted p-none">No comments yet.</div>'}
            <div class="comment-add"><input type="text" id="comment-text" placeholder="Add a note for the team…" aria-label="Comment"><button class="btn primary" data-pact="comment" data-id="${esc(i.id)}">Post</button></div>`
          : `${[...(i.history || [])].reverse().map((h) => `<div class="history"><b>${fmtDate(h.at)}${h.by ? ` · ${esc(h.by)}` : ''}</b><div class="small">${esc(h.text)}</div></div>`).join('') || '<div class="small muted p-none">No history yet.</div>'}`}
      </div>
      <div class="overview">
        <div class="sub-head"><b>Overview</b></div>
        ${row('Owner', `${avatar(i.owner)} ${esc(i.owner || 'No owner')}`)}
        ${row('Status', `${badge(i.status)} ${ageBadge(i, day)}`)}
        ${row('Due', i.due ? fmtDate(i.due) : '—')}
        ${row('Publish', i.publish_on ? fmtDate(i.publish_on) : '—')}
        ${row('Platform', esc(i.platform || '—'))}
        ${row('Pillar', esc(i.pillar || '—'))}
        ${row('Launch', esc(launchName(i.launch_id) || '—'))}
        ${i.idea_id ? `<div class="kv"><span class="muted">Source</span>${sourceChip(ideaSource(i))}</div>` : ''}
        ${safeUrl(i.link) ? `<a class="small" href="${esc(safeUrl(i.link))}" target="_blank" rel="noopener noreferrer">Open link ↗</a>` : ''}
      </div>
    </div></section>`;
}

export function production(M, state, ui) {
  const day = today();
  const tab = ui.prodTab || 'All';
  const base = plan.items.filter((i) => matches(i, ui.planFilter));
  const inTab = (i, t) => t === 'All' || stageGroup(i.status) === t;
  const visible = base.filter((i) => inTab(i, tab)).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const sel = visible.find((i) => i.id === ui.selected) || visible[0];
  const tabs = `<div class="seg">${['All', ...Object.keys(STAGE_GROUPS)].map((t) => `<button class="${t === tab ? 'on' : ''}" data-pact="prod-tab" data-v="${t}">${t} <span class="muted">${base.filter((i) => inTab(i, t)).length}</span></button>`).join('')}</div>`;
  const list = visible.length ? visible.map((i) => {
    const late = !isDone(i) && i.due && i.due < day;
    return `<button class="piece-line${i.id === sel?.id ? ' selected' : ''}" data-pact="select-item" data-id="${esc(i.id)}">
      <div><div class="pl-title">${esc(i.title)}${ageDays(i.status_since, day) >= 4 && !isDone(i) ? ' <span class="c-warn" title="4+ days in this status">●</span>' : ''}</div><div class="small muted">${CHANNEL_ICON[i.channel] || ''} ${esc(i.format || i.channel)}${i.launch_id ? ` · ${esc(launchName(i.launch_id))}` : ''}</div></div>
      ${badge(i.status)}${avatar(i.owner)}<span class="small ${late ? 'c-bad' : 'muted'}">${i.due ? shortDate(i.due) : '—'}</span></button>`;
  }).join('') : empty('No pieces match. Try another stage or reset the filters.');
  return `${banners()}${head('Production', 'Production', 'Every post, ad, blog and email. Select a piece to pick up where it left off.', addBtn('items', '+ Add piece', { owner: plan.me }))}
    ${tabs}${filterBar(ui)}
    <div class="split"><section class="card piece-list"><div class="pl-head small muted"><span>Piece</span><span>Status</span><span>Owner</span><span>Due ↑</span></div>${list}</section>
    ${itemDetail(sel, day, ui)}</div>`;
}

// ============================================================ REVIEW QUEUE
export function review(M, state, ui) {
  const day = today();
  const q = reviewQueue(plan.items, day);
  const wk = weekBuckets(plan.items, day).week;
  const approvedThisWeek = plan.items.filter((i) => (i.history || []).some((h) => h.text?.startsWith('Approved') && localDay(h.at) >= wk.start)).length;
  const rows = q.map((i) => `<div class="review-row">
      <span class="ch big">${CHANNEL_ICON[i.channel] || '•'}</span>
      <div class="p-main"><div class="small muted">${esc(i.format || i.channel)} · ${esc(i.owner || 'No owner')}</div>
        <button class="linkish" data-pact="open-item" data-id="${esc(i.id)}">${esc(i.title)}</button>
        <div class="small">${badge(`${i.age}d waiting`, ageTone(i.age))} ${i.due ? `<span class="muted">Due ${fmtDate(i.due)}</span>` : ''} ${safeUrl(i.link) ? `<a href="${esc(safeUrl(i.link))}" target="_blank" rel="noopener noreferrer">Open draft ↗</a>` : ''}</div></div>
      <div class="review-actions"><button class="btn" data-pact="send-back" data-id="${esc(i.id)}">↩ Send back</button><button class="btn primary" data-pact="approve" data-id="${esc(i.id)}">✓ Approve</button></div>
    </div>`).join('');
  const oldTone = q[0] ? ageTone(q[0].age) : 'good';
  return `${banners()}${head('Production', 'Good work deserves a second look.', `${q.length} piece${q.length === 1 ? '' : 's'} waiting for review · oldest first`)}
    <div class="kpis k3"><div class="kpi"><div class="label">Waiting for review</div><div class="value">${q.length}</div></div>
      <div class="kpi"><div class="label">Oldest waiting</div><div class="value c-${oldTone}">${q[0]?.age ?? 0}d</div><div class="sub">clear the oldest first</div></div>
      <div class="kpi"><div class="label">Approved this week</div><div class="value c-good">${approvedThisWeek}</div></div></div>
    ${card('Waiting for a decision', rows || empty('Nothing waiting for review. Pieces arrive here when someone moves them to Review.'))}`;
}

// ============================================================ MONTHLY PLAN (quotas)
export function monthly(M, state, ui) {
  const day = today();
  const months = [-1, 0, 1, 2].map((n) => addDays(`${day.slice(0, 7)}-15`, n * 30).slice(0, 7));
  const month = ui.planMonth || day.slice(0, 7);
  const mp = monthPlan(plan.items, plan.targets, month);
  const bar = (r) => {
    const t = Math.max(r.target, r.live + r.scheduled + r.inProgress, 1);
    return `<div class="progress" title="${r.live} live · ${r.scheduled} scheduled · ${r.inProgress} in progress · target ${r.target}">
      <span class="p-live" style="width:${(r.live / t) * 100}%"></span><span class="p-sched" style="width:${(r.scheduled / t) * 100}%"></span><span class="p-prog" style="width:${(r.inProgress / t) * 100}%"></span></div>`;
  };
  const targetInput = (format) => {
    const t = plan.targets.find((x) => x.month === month && x.format === format);
    return `<input type="number" min="0" class="target-in" data-target="${esc(format)}" data-month="${month}" value="${t?.target ?? 0}" aria-label="Target for ${esc(format)}">`;
  };
  return `${banners()}${head('Production', 'Every plan, accounted for.', `${monthLabel(month)} · pieces count in the month they publish.`,
    `<select data-pact-change="plan-month" aria-label="Month">${months.map((m) => `<option value="${m}"${m === month ? ' selected' : ''}>${monthLabel(m)}</option>`).join('')}</select>`)}
    <div class="legend small muted"><span><i class="p-live"></i>Live</span><span><i class="p-sched"></i>Scheduled</span><span><i class="p-prog"></i>In progress</span><span><i></i>Left to target</span></div>
    <div class="grid">${mp.channels.map((c) => card(`${CHANNEL_ICON[c.channel]} ${c.channel}`, c.rows.map((r) => `<div class="quota">
        <div><b>${esc(r.format)}</b><div class="small muted">${r.live} live · ${r.scheduled} scheduled · ${r.inProgress} in progress</div></div>
        ${bar(r)}<div class="small muted q-target">${r.live + r.scheduled} / ${targetInput(r.format)}</div>
        <button class="btn" data-pact="filter-format" data-v="${esc(r.format)}">View ↗</button></div>`).join(''),
      `${c.live + c.scheduled} of ${c.target} done · ${c.inProgress} in progress`)).join('')}</div>
    ${mp.unformatted ? `<div class="small muted" style="margin-top:12px">${mp.unformatted} piece${mp.unformatted === 1 ? ' has' : 's have'} no format this month, so ${mp.unformatted === 1 ? "it isn't" : "they aren't"} counted.</div>` : ''}`;
}

// ============================================================ LAUNCHES
export function launches(M, state, ui) {
  const day = today();
  const list = sortLaunches(plan.launches);
  const top = head('Production', 'Launches', `Every product drop with its posts, ads, blog and email. Start planning ${PLAN_AHEAD_DAYS / 7} weeks before.`, addBtn('launches', '+ New launch'));
  if (!list.length) return `${banners()}${top}${card('No launches yet', empty('Add the next product you plan to release, then attach its content pieces.', addBtn('launches', '+ New launch')))}`;
  const FMT = { Social: 'Reel', Ad: 'Ad creative', Blog: 'Blog post', Email: 'Email' };
  const PLAT = { Social: 'Instagram', Ad: 'Meta Ads', Blog: 'Website', Email: 'Klaviyo' };
  const cardFor = (l) => {
    const s = launchSummary(l, plan.items, day);
    const when = l.launch_on ? `${fmtDate(l.launch_on, false)} · ${l.status === 'Launched' ? 'launched' : relDays(s.daysLeft)}` : 'No date yet';
    const cols = s.channels.map((c) => `<div class="lc-col"><div class="lc-head">${CHANNEL_ICON[c.channel]} ${c.channel}<span class="muted small">${c.items.length ? `${c.ready}/${c.items.length}` : ''}</span></div>
      ${c.items.map((i) => `<button class="lc-item${isDone(i) ? ' done' : i.due && i.due < day ? ' late' : ''}" data-pact="open-item" data-id="${esc(i.id)}"><span>${esc(i.title)}</span><span class="small muted">${esc(i.status)}${i.due ? ` · ${shortDate(i.due)}` : ''}</span></button>`).join('')}
      <button class="lc-add" data-pact="new" data-table="items" data-defaults="${esc(JSON.stringify({ launch_id: l.id, channel: c.channel, format: FMT[c.channel], platform: PLAT[c.channel], pillar: 'Promotional', due: l.launch_on ? addDays(l.launch_on, -7) : null }))}">${c.items.length ? '+ add' : `No ${c.channel.toLowerCase()} yet · + add`}</button></div>`).join('');
    return `<section class="card launch-card${l.status === 'Launched' ? ' past' : ''}"><header>
        <div><h3>${editBtn('launches', l.id, l.name)}</h3><div class="small muted">${esc(when)}${l.product ? ` · ${esc(l.product)}` : ''}</div></div>
        <div class="lc-meta">${s.planByPassed ? badge(`Plan-by date passed (${shortDate(s.planBy)})`, 'bad') : l.launch_on && l.status !== 'Launched' ? `<span class="small muted">Plan by ${shortDate(s.planBy)}</span>` : ''}
        ${quickSelect('launches', l, 'status', LAUNCH_STATUSES)}</div></header>
      ${l.notes ? `<p class="small muted lc-notes">${esc(l.notes)}</p>` : ''}<div class="lc-cols">${cols}</div></section>`;
  };
  return `${banners()}${top}<div class="grid">${list.map(cardFor).join('')}</div>`;
}

// ============================================================ KEY DATES (a card on the Calendar)
// Festivals, holidays, sales and launches coming up
export function keyDates(day) {
  const launchDates = plan.launches.filter((l) => l.launch_on && l.status !== 'Launched').map((l) => ({ id: `launch-${l.id}`, launchId: l.id, on_date: l.launch_on, name: l.name, type: 'Launch', notes: l.product || '' }));
  const up = upcomingDates([...plan.key_dates, ...launchDates], day);
  const lane = { 'Asian festival': 'cinnabar', 'Western holiday': 'jade', Sale: 'gold', Launch: 'ink' };
  const row = (d) => `<div class="p-row date-row">
      <div class="date-chip t-${lane[d.type] || 'ink'}"><b>${d.on_date.slice(8)}</b><span>${new Date(d.on_date + 'T00:00').toLocaleDateString('en-AU', { month: 'short' })}</span></div>
      <div class="p-main">${d.launchId ? `<button class="linkish" data-tab="launches">${esc(d.name)}</button>` : editBtn('key_dates', d.id, d.name)}
        <div class="small muted">${esc(d.type)} · ${relDays(daysBetween(day, d.on_date))}${d.notes ? ` · ${esc(d.notes)}` : ''}</div></div>
    </div>`;
  const more = up.length > 6 ? `<details style="margin-top:8px"><summary class="small muted">${up.length - 6} more</summary><div class="p-list">${up.slice(6).map(row).join('')}</div></details>` : '';
  return card('Key dates coming up', (up.length ? `<div class="p-list">${up.slice(0, 6).map(row).join('')}</div>${more}` : empty('No key dates ahead')),
    addBtn('key_dates', 'Add key date', {}, ''));
}
