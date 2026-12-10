// Shared bits for the planning screens: small components, the edit sheet and the login.
import { esc, safeUrl } from '../core/util.js';
import { plan } from './planStore.js';
import {
  CHANNELS, PLATFORMS, SOCIAL_PLATFORMS, TASK_STATUSES, FORMATS, STATUSES, PILLARS, LAUNCH_STATUSES, DATE_TYPES, IDEA_STATUSES, STRATEGY_STATUSES,
  KINDS, OUTLIER_FORMATS, OUTLIER_TAGS, TREND_TYPES, TREND_STATES, QUESTION_SOURCES, QUESTION_SENTIMENTS, QUESTION_STATUSES, HOOK_RESULTS,
  sortLaunches, blankRecord, linkedIdeas, rdata, localDay, WALL_STATUSES, WALL_REPEATS, ownersOf, taskStart,
} from './planner.js';
import { INQUIRY_STATUSES, INQUIRY_KINDS, INQUIRY_SOURCES } from './inquiries.js';
import { STRATEGY_PROMPTS } from './planSeed.js';
import { SUPABASE } from '../core/config.js';

export const card = (title, body, right = '', cls = '') => `<section class="card ${cls}"><header><h3>${title}</h3>${right ? `<div class="small muted">${right}</div>` : ''}</header>${body}</section>`;
export const empty = (msg, action = '') => `<div class="empty">${msg}${action ? `<div style="margin-top:10px">${action}</div>` : ''}</div>`;
export const addBtn = (table, label, defaults = {}, cls = 'primary') =>
  `<button class="btn ${cls}" data-pact="new" data-table="${table}" data-defaults="${esc(JSON.stringify(defaults))}">${label}</button>`;
export const editBtn = (table, id, label, cls = 'linkish') => `<button class="${cls}" data-pact="edit" data-table="${table}" data-id="${esc(id)}">${esc(label)}</button>`;
export const head = (eyebrow, title, sub, action = '') =>
  `<div class="week-head"><div><h2 class="serif week-title">${title}</h2><div class="muted small">${sub}</div></div>${action ? `<div class="head-act">${action}</div>` : ''}</div>`;

const TONE = {
  Idea: 'muted', Drafting: 'warn', Review: 'warn', Approved: 'good', Scheduled: 'good', Live: 'good',
  Planning: 'muted', 'In progress': 'warn', Launched: 'good',
  Draft: 'muted', 'Ready for check': 'warn', 'In review': 'warn', 'In production': 'good',
  'Not started': 'muted', New: 'warn', 'Idea created': 'good', Answered: 'good',
  Watch: 'muted', 'Use now': 'good', Expired: 'muted', Winner: 'good', Tested: 'muted', Underperformed: 'bad',
};
export const badge = (text, tone) => `<span class="badge ${tone || TONE[text] || 'muted'}">${esc(text)}</span>`;
export const chip = (text) => (text ? `<span class="tag">${esc(text)}</span>` : '');
export const CHANNEL_ICON = { Social: '', Ad: '', Blog: '', Email: '' };

export function avatar(name) {
  const many = ownersOf({ owner: name });
  if (many.length > 1) return `<span class="avatars" title="${esc(many.join(' and '))}">${many.map(avatar).join('')}</span>`;
  if (!name) return '<span class="avatar empty" title="No owner">?</span>';
  return `<span class="avatar" title="${esc(name)}" style="--h:${[...name].reduce((n, c) => n + c.charCodeAt(0), 0) % 360}">${esc(name.slice(0, 1).toUpperCase())}</span>`;
}

export function fmtDate(d, withDay = true) {
  if (!d) return '';
  const [y, m, day] = localDay(d).split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString('en-AU', withDay ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}
export const shortDate = (d) => (d ? new Date(localDay(d) + 'T00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : '');
export const monthLabel = (m) => new Date(m + '-01T00:00').toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
export const compact = (n) => (!Number.isFinite(+n) ? '—' : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n % 1000 === 0 ? 0 : 1)}K` : String(n));

export function relDays(n) {
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

export const launchName = (id) => plan.launches.find((l) => l.id === id)?.name || '';
export const researchById = (id) => plan.research.find((r) => r.id === id);

// Inline select that saves straight away (app.js handles data-pfield; data.x paths allowed)
export const quickSelect = (table, rec, field, options, label = field) => {
  const cur = field.startsWith('data.') ? rdata(rec)[field.slice(5)] : rec[field];
  return `<select class="status-pick" data-pfield="${field}" data-table="${table}" data-id="${esc(rec.id)}" aria-label="${esc(label)}">${options.map((o) => `<option${o === cur ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
};

export function setupBanner() {
  if (plan.mode !== 'local') return '';
  return `<div class="banner"><b>Saved in this browser only.</b> The rest of the team won't see this yet. Connect Supabase (see <code>docs/setup.md → Planning data</code>) to share it.</div>`;
}

export function exampleBanner() {
  if (!['research', 'ideas', 'items', 'launches'].some((t) => plan[t].some((r) => r.example))) return '';
  return `<div class="banner">Showing <b>example records</b> so you can see how each screen works. <button class="btn" data-pact="remove-examples">Remove examples</button></div>`;
}

export const sourceLabel = (id) => {
  const r = researchById(id);
  return r ? `${KINDS[r.kind].one}: ${r.title}` : '';
};
export const sourceChip = (id) => (id && researchById(id)
  ? `<button class="sourcechip" data-pact="edit" data-table="research" data-id="${esc(id)}">↗ ${esc(sourceLabel(id))}</button>`
  : '<span class="badge warn">No source linked</span>');

// ============================================================ EDIT SHEET
const owner = ['owner', 'Owner', 'owner'];
const owners = ['owner', 'Who (pick one or more; nobody ticked means everyone)', 'owners'];   // tasks and ideas can be shared
const RESEARCH_FIELDS = {
  outlier: [['title', 'What is it?', 'text'], ['link', 'Link', 'url'], ['data.platform', 'Platform', SOCIAL_PLATFORMS], ['data.account', 'Account', 'text'],
    ['data.followers', 'Followers', 'number'], ['data.views', 'Views', 'number'], ['data.format', 'Format', OUTLIER_FORMATS], ['data.tag', 'Source tag', OUTLIER_TAGS],
    ['pillar', 'Pillar', PILLARS], ['data.stars', 'Usefulness (1–5)', ['1', '2', '3', '4', '5']],
    ['data.hook', 'Hook (sound / visual / text)', 'text'], ['data.visual', 'Visual hook / scroll-stopper', 'text'], ['data.concept', 'Video concept', 'text'],
    ['data.emotion', 'Emotional trigger', 'text'], ['data.sentiment', 'Comment sentiment', 'text'], ['data.apply', 'How this applies to Serenity', 'textarea'], owner, ['data.hours', 'Research hours', 'number']],
  trend: [['title', 'Trend', 'text'], ['data.trend_type', 'Type', TREND_TYPES], ['data.state', 'Status', TREND_STATES], ['data.trend_source', 'Where you saw it', 'text'],
    ['data.first_seen', 'First seen', 'date'], ['data.use_by', 'Use by', 'date'], ['link', 'Example link', 'url'], ['notes', 'How Serenity could use it', 'textarea'], owner, ['data.hours', 'Research hours', 'number']],
  question: [['title', 'The question', 'text'], ['data.q_source', 'Where it came from', QUESTION_SOURCES], ['data.times', 'Times asked', 'number'],
    ['data.sentiment', 'Sentiment', QUESTION_SENTIMENTS], ['data.q_status', 'Status', QUESTION_STATUSES], ['link', 'Link', 'url'], ['notes', 'Notes', 'textarea'], owner, ['data.hours', 'Research hours', 'number']],
  search: [['title', 'Search insight', 'text'], ['link', 'Link', 'url'], ['notes', 'What people search for and when', 'textarea'], owner, ['data.hours', 'Research hours', 'number']],
  competitor: [['title', 'What they do well', 'text'], ['data.account', 'Account', 'text'], ['data.platform', 'Platform', SOCIAL_PLATFORMS],
    ['data.top_post', 'Latest top post', 'text'], ['data.views', 'Its views', 'number'], ['link', 'Link', 'url'], ['notes', 'What we can learn', 'textarea'], owner, ['data.hours', 'Research hours', 'number']],
  post: [['title', 'Hook / opening line', 'text'], ['data.platform', 'Platform', SOCIAL_PLATFORMS], ['data.format', 'Format', Object.keys(FORMATS)], ['data.posted_on', 'Posted on', 'date'],
    ['data.views', 'Views', 'number'], ['data.result', 'Result', HOOK_RESULTS],
    ['data.48h.hold', '48 h: 3-sec hold %', 'number'], ['data.7d.hold', '7 d: 3-sec hold %', 'number'], ['data.48h.watch', '48 h: avg watch (s)', 'number'], ['data.7d.watch', '7 d: avg watch (s)', 'number'],
    ['data.48h.saves', '48 h: saves', 'number'], ['data.7d.saves', '7 d: saves', 'number'], ['data.48h.shares', '48 h: shares', 'number'], ['data.7d.shares', '7 d: shares', 'number'],
    ['data.ab_pair', 'A/B test against', 'post'], ['link', 'Link', 'url'], ['notes', 'What we learned', 'textarea'], owner],
};

const FORMS = {
  items: { title: 'Content piece', fields: [
    ['title', 'Title', 'text'], ['format', 'Format', Object.keys(FORMATS)], ['channel', 'Channel', CHANNELS], ['platform', 'Platform', PLATFORMS], ['status', 'Status', STATUSES], owner,
    ['due', 'Due (work finished by)', 'date'], ['publish_on', 'Publish date', 'date'], ['launch_id', 'Launch', 'launch'], ['pillar', 'Pillar', PILLARS],
    ['link', 'Link (draft, Canva, post)', 'url'], ['notes', 'Brief', 'textarea'],
  ] },
  launches: { title: 'Launch', fields: [['name', 'Launch name', 'text'], ['product', 'Product(s)', 'text'], ['launch_on', 'Launch date', 'date'], ['status', 'Status', LAUNCH_STATUSES], ['notes', 'Notes / angle', 'textarea']] },
  ideas: { title: 'Idea', fields: [['title', 'Idea', 'text'], ['pillar', 'Pillar', PILLARS], ['format', 'Format', Object.keys(FORMATS)], ['month', 'Month', 'month'],
    ['source_id', 'Research it came from', 'source'], ['status', 'Status', IDEA_STATUSES], owner, ['notes', 'Notes', 'textarea']] },
  key_dates: { title: 'Key date', fields: [['name', 'Name', 'text'], ['on_date', 'Date', 'date'], ['type', 'Type', DATE_TYPES], ['notes', 'Notes', 'textarea']] },
  strategy: { title: 'Strategy section', fields: [['title', 'Section', 'text'], ['status', 'Status', STRATEGY_STATUSES], owner, ['body', 'Content', 'textarea-lg']] },
  tasks: { title: 'Task', fields: [['title', 'Task', 'text'], owners, ['due', 'Date', 'date'], ['until', 'Ends (if it takes more than one day)', 'date'], ['status', 'Status', TASK_STATUSES], ['notes', 'Notes', 'textarea']] },
  idea_wall: { title: 'Idea', fields: [['title', 'Idea', 'text'], owners, ['remind_on', 'Date', 'date'], ['remind_repeat', 'Then remind', WALL_REPEATS], ['status', 'Status', WALL_STATUSES],
    ['link', 'Link', 'url'], ['notes', 'Details', 'textarea']] },
  inquiries: { title: 'Customer problem', fields: [['title', 'What is the problem?', 'text'], ['customer', 'Customer', 'text'], ['contact', 'Their email or phone', 'text'], ['order_name', 'Order number', 'text'],
    ['kind', 'Kind', INQUIRY_KINDS], ['source', 'Came from', INQUIRY_SOURCES], ['status', 'Status', INQUIRY_STATUSES], owner,
    ['next_step', 'Next step', 'textarea'], ['notes', 'Notes', 'textarea'], ['last_message', 'What they said', 'textarea'], ['link', 'Link to the email or chat', 'url']] },
  team: { title: 'Team member', fields: [['name', 'Name', 'text'], ['research_cap', 'Research hours per week', 'number']] },
  teamShared: { title: 'Team member', fields: [['name', 'Name', 'text'], ['email', 'Email they sign in with', 'text'], ['research_cap', 'Research hours per week', 'number']] },
};
const REQUIRED = { items: 'title', launches: 'name', ideas: 'title', research: 'title', key_dates: 'name', strategy: 'title', team: 'name', tasks: 'title', idea_wall: 'title', inquiries: 'title' };
export const requiredField = (table) => REQUIRED[table];

export function formFor(table, rec) {
  if (table === 'research') return { title: KINDS[rec.kind].one, fields: RESEARCH_FIELDS[rec.kind] };
  if (table === 'team' && plan.mode === 'supabase') return FORMS.teamShared;
  return FORMS[table];
}

function getVal(rec, path) {
  if (!path.startsWith('data.')) return rec[path];
  return path.slice(5).split('.').reduce((o, k) => (o == null ? o : o[k]), rec.data || {});
}

export function editor(ui) {
  const e = ui.edit;
  if (!e) return '';
  const k = e.table === 'team' ? 'email' : 'id';
  const rec = e.id ? plan[e.table].find((r) => r[k] === e.id) : null;
  if (e.id && !rec) return '';
  let v = rec || blankRecord(e.table, e.defaults);
  if (e.table === 'tasks') v = { ...v, due: taskStart(v), until: v.start_on && v.start_on < v.due ? v.due : '' };   // the form shows first day and last day
  const spec = formFor(e.table, v);
  const opt = (o, cur, label = o) => `<option value="${esc(o)}"${String(o) === String(cur ?? '') ? ' selected' : ''}>${esc(label)}</option>`;
  const required = ['channel', 'status', 'kind', 'type', 'format', 'title'];
  const input = ([path, label, type]) => {
    const val = getVal(v, path) ?? '';
    let ctl;
    if (Array.isArray(type)) ctl = `<select data-f="${path}">${required.includes(path) ? '' : '<option value="">—</option>'}${type.map((o) => opt(o, val)).join('')}</select>`;
    else if (type === 'owner') ctl = `<select data-f="owner"><option value="">No owner</option>${plan.team.map((t) => opt(t.name, val)).join('')}${val && !plan.team.some((t) => t.name === val) ? opt(val, val) : ''}</select>`;
    else if (type === 'owners') {
      const picked = ownersOf(v), names = [...new Set([...plan.team.map((t) => t.name), ...picked])];
      ctl = `<div class="who-pick" role="group" aria-label="Who">${names.map((n) => `<label class="who"><input type="checkbox" data-who value="${esc(n)}"${picked.includes(n) ? ' checked' : ''}><span>${esc(n)}</span></label>`).join('')}<input type="hidden" data-f="owner" value="${esc(picked.join(', '))}"></div>`;
    }
    else if (type === 'launch') ctl = `<select data-f="launch_id"><option value="">None</option>${sortLaunches(plan.launches).map((l) => opt(l.id, val, l.name)).join('')}</select>`;
    else if (type === 'source') ctl = `<select data-f="source_id"><option value="">No source</option>${plan.research.filter((r) => !r.archived || r.id === val).map((r) => opt(r.id, val, `${KINDS[r.kind].one}: ${r.title}`)).join('')}</select>`;
    else if (type === 'post') ctl = `<select data-f="${path}"><option value="">None</option>${plan.research.filter((r) => r.kind === 'post' && r.id !== v.id).map((r) => opt(r.id, val, r.title)).join('')}</select>`;
    else if (type.startsWith('textarea')) ctl = `<textarea data-f="${path}" rows="${type === 'textarea-lg' ? 10 : 3}" placeholder="${esc(e.table === 'strategy' ? STRATEGY_PROMPTS[v.title] || '' : '')}">${esc(val)}</textarea>`;
    else ctl = `<input type="${type === 'url' ? 'text' : type}" data-f="${path}"${type === 'number' ? ' data-num="1" step="any"' : ''} value="${esc(val)}"${type === 'url' ? ' inputmode="url" placeholder="https://"' : ''}${path === 'title' || path === 'name' ? ' autofocus' : ''}>`;
    const tag = type === 'owners' ? 'div' : 'label';   // a label around several checkboxes would tick the first one on any click
    return `<${tag} class="f-row${type.startsWith?.('textarea') || path === 'title' || path === 'name' || type === 'url' || type === 'owners' ? ' wide' : ''}"><span>${label}</span>${ctl}</${tag}>`;
  };

  // Research: what was made from it
  let extra = '';
  if (e.table === 'research' && rec) {
    const linked = linkedIdeas(plan.ideas, rec.id);
    extra = `<div class="sheet-extra"><div class="eyebrow">Ideas from this research</div>
      ${linked.map((i) => `<div class="small">${editBtn('ideas', i.id, i.title)} ${badge(i.status)}</div>`).join('') || '<div class="small muted">None yet.</div>'}
      ${safeUrl(rec.link) ? `<a class="small" href="${esc(safeUrl(rec.link))}" target="_blank" rel="noopener noreferrer">Open link ↗</a>` : ''}
      <button class="btn primary" data-pact="research-to-idea" data-id="${esc(rec.id)}">Turn into idea →</button></div>`;
  }
  if (e.table === 'idea_wall' && rec && !['Done', 'Archived'].includes(rec.status)) extra = `<div class="sheet-extra row"><button class="btn" data-pact="idea-to-task" data-id="${esc(rec.id)}">Make it a task</button><span class="small muted">Adds a task${rec.remind_on ? ` on ${fmtDate(rec.remind_on)}` : ' for today'} and marks the idea done</span></div>`;
  if (e.table === 'inquiries' && rec?.history?.length) extra = `<div class="sheet-extra"><div class="eyebrow">Progress</div>${[...rec.history].reverse().slice(0, 12).map((h) => `<div class="small"><span class="muted">${esc(fmtDate(h.at))}${h.by ? ` · ${esc(h.by)}` : ''}</span> ${esc(h.text)}</div>`).join('')}</div>`;
  if (e.table === 'ideas' && rec?.item_id) extra = `<div class="sheet-extra">${editBtn('items', rec.item_id, 'Open the content piece ↗', 'btn')}</div>`;

  return `<div class="overlay" data-pact="close-bg"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(spec.title)}">
    <header><h3>${rec ? 'Edit' : 'New'} ${esc(spec.title.toLowerCase())}</h3><button class="btn" data-pact="close" aria-label="Close">✕</button></header>
    <div class="f-grid">${spec.fields.map(input).join('')}</div>
    ${extra}
    ${e.error ? `<div class="c-bad small">${esc(e.error)}</div>` : ''}
    <footer>${rec && !(e.table === 'team' && plan.team.length < 2) ? `<button class="btn danger" data-pact="delete">${e.table === 'team' ? 'Remove' : 'Delete'}</button>` : '<span></span>'}
      <div style="display:flex;gap:8px"><button class="btn" data-pact="close">Cancel</button><button class="btn primary" data-pact="save">${rec ? 'Save' : 'Add'}</button></div></footer>
  </div></div>`;
}

// Small one-field prompt (send back with notes)
export function prompt(ui) {
  const p = ui.prompt;
  if (!p) return '';
  return `<div class="overlay" data-pact="close-bg"><div class="sheet narrow" role="dialog" aria-modal="true" aria-label="${esc(p.title)}">
    <header><h3>${esc(p.title)}</h3><button class="btn" data-pact="close" aria-label="Close">✕</button></header>
    <p class="small muted">${esc(p.sub || '')}</p><textarea id="prompt-text" rows="5" placeholder="${esc(p.placeholder || '')}" autofocus></textarea>
    ${p.error ? `<div class="c-bad small">${esc(p.error)}</div>` : ''}
    <footer><span></span><div style="display:flex;gap:8px"><button class="btn" data-pact="close">Cancel</button><button class="btn primary" data-pact="prompt-ok">${esc(p.ok)}</button></div></footer></div></div>`;
}

// ============================================================ LOGIN
// Local mode: pick your name (this browser remembers it). Supabase mode: email sign-in link.
export function login(ui) {
  const seal = '<div class="logo big" role="img" aria-label="Serenity Art &amp; Home"></div>';
  if (ui.setPw && plan.user) {
    return `<div class="login"><div class="login-card">${seal}
      <h2 class="serif login-title">${ui.pwDone ? 'Password saved' : 'Set your password'}</h2>
      ${ui.pwDone ? `<p class="c-good">Next time, sign in with your email and this password.</p><button class="btn primary" data-pact="pw-close">Back to the dashboard</button>` : `
      <div style="display:grid;gap:8px">
        <input type="password" id="new-password" placeholder="New password (8+ characters)" autocomplete="new-password">
        <input type="password" id="new-password2" placeholder="Type it again" autocomplete="new-password">
        <button class="btn primary" data-pact="set-pw">Save password</button>
        <button class="btn quiet small" data-pact="pw-close">Cancel</button>
      </div>`}
      ${ui.loginError ? `<p class="c-bad small">${esc(ui.loginError)}</p>` : ''}</div></div>`;
  }
  if (plan.mode === 'local') {
    return `<div class="login"><div class="login-card">${seal}
      <p class="eyebrow">Team dashboard</p>
      <h2 class="serif login-title">Who's working today?</h2>
      <div class="login-people">${plan.team.map((t) => `<button class="login-person" data-pact="login-as" data-v="${esc(t.name)}">${avatar(t.name)}<span>${esc(t.name)}</span></button>`).join('')}</div>
      <p class="small muted">This sets whose queue and calendar open first. Everything is saved in this browser until the team database is connected, so it is not a password.</p>
    </div></div>`;
  }
  return `<div class="login"><div class="login-card">${seal}
    <p class="eyebrow">Team dashboard</p>
    <h2 class="serif login-title">Sign in</h2>
    ${SUPABASE.google ? `<button class="btn primary" data-pact="login-google" style="width:100%;margin-bottom:12px">Sign in with Google</button>
    <p class="muted small">Or use your email and password.</p>` : ''}
    ${ui.loginSent ? `<p class="c-good"><b>Check your inbox.</b> Open the newest link (any browser) to sign in.</p>` : `
    <div style="display:grid;gap:8px">
      <input type="email" id="login-email" placeholder="you@serenityartnhome.com" autocomplete="username">
      <input type="password" id="login-password" placeholder="Password" autocomplete="current-password">
      <button class="btn primary" data-pact="login-pw">Sign in</button>
      <button class="btn quiet small" data-pact="login">No password yet? Email me a link</button>
    </div>`}
    ${ui.loginError || plan.authError ? `<p class="c-bad small">${esc(ui.loginError || plan.authError)}</p>` : ''}</div></div>`;
}
