// Controller: loading data, routing tabs, and wiring inputs.
import { state, save, exportConfig, importConfig } from './core/store.js';
import { computeAll } from './core/engine.js';
import { fetchMeta, testMeta } from './sources/meta.js';
import { parseMetaCSV, mergeMetaExport } from './sources/metaCsv.js';
import { parseShopifyCSV, mergeDaily, fetchShopifyProxy } from './sources/shopify.js';
import { importFinancialModel } from './sources/model.js';
import { fromConnector, expandSocial } from './sources/connector.js';
import { buildDemo } from './core/demo.js';
import { withOverrides } from './core/overrides.js';
import { destroyAll } from './core/charts.js';
import * as views from './views/views.js';
import * as planViews from './views/planViews.js';
import * as researchViews from './views/researchViews.js';
import { inspo } from './views/inspoView.js';
import { calendar } from './views/calendarViews.js';
import { workflowMap } from './views/mapViews.js';
import { ideaWall } from './views/wallViews.js';
import { taskBoard } from './views/boardViews.js';
import { orders } from './views/orderViews.js';
import { inquiries } from './views/inquiryViews.js';
import { withInquiryStatus, mergeInbox, note as inquiryNote } from './plan/inquiries.js';
import { readInbox } from './sources/gmail.js';
import { todayPage, workflowPage } from './views/homeViews.js';
import { questHome, playerCard, art, windowButtons, toggleWindow } from './views/gameViews.js';
import { drafter, channels, ask, askContext, embedUrl, smsLine, smsInfo } from './views/draftViews.js';
import { editor, prompt, login, requiredField } from './plan/planUi.js';
import { plan, initPlan, saveRecord, insertMany, deleteRecord, signIn, signInWithGoogle, signInWithPassword, setPassword, signOut, setMe, loadExamples, removeExamples, onSharedPull, sharedPullInfo, getSharedPull, putSharedPull, getPullRequest, putPullRequest, claimPullRequest } from './plan/planStore.js';
import { shouldClaim, alreadyAnswered, pullView, fromLocalPull } from './plan/pullRequest.js';
import { blankRecord, STATUSES, FORMATS, calendarEvents, toICS, shiftMonth, taskDone, tasksFor, wallDue, nextReminder, ownersOf, tidyTask, moveTask } from './plan/planner.js';
import { esc, safeUrl, addDays, today } from './core/util.js';

// Planning tabs render from the shared planning records; the rest from the computed model
const PLAN_TABS = {
  inspo,
  research: researchViews.research, outliers: researchViews.outliers, trends: researchViews.trends, questions: researchViews.questions,
  hooks: researchViews.hooks, audit: researchViews.audit, brainstorm: researchViews.brainstorm, 
  today: (M, s, u) => (u.game ? questHome(M, s, u) : todayPage(M, s, u)), ...Object.fromEntries(['ads', 'creative', 'content', 'product', 'email'].map((k) => [`wf-${k}`, (M, s, u) => workflowPage(k, M, s, u)])),
  week: planViews.week, wall: ideaWall, board: taskBoard, orders, inquiries, calendar, map: workflowMap, channels, drafter, production: planViews.production, review: planViews.review, monthly: planViews.monthly, launches: planViews.launches,
};
// Key dates moved into the Calendar; old links to it still land there
const hashTab = () => { const t = (location.hash || '#today').slice(1); return t === 'dates' ? 'calendar' : t === 'strategy' || t === 'ask' ? 'today' : t; };
const viewFor = (tab) => PLAN_TABS[tab] || views[tab];

// The menu follows the business from listing to profit: Home, then the four workflows that
// list and attract (product, ads, content, email), then the measures (attract, convert),
// then packing and tracking, then the money.
const ICON = {
  home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  ads: '<path d="M22 12h-4l-3 8L9 4l-3 8H2"/>',
  creative: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4M3 12h18"/>',
  content: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
  product: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M12 21 8 9l3-6M12 21l4-12-3-6"/>',
  email: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  attract: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  convert: '<circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/><path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20.5 7H6"/>',
  customers: '<path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/><path d="M9 11h8M9 14h5"/>',
  fulfil: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  setup: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
};
// Game view: a small picture for each menu section in place of the line icon
const GAME_ICON = { home: 'house', product: 'crystal', creative: 'camera', content: 'leaf', email: 'letter', attract: 'megaphone', convert: 'funnel', customers: 'chat', fulfil: 'parcel', ads: 'piggy', setup: 'gear' };
const SECTIONS = [
  { id: 'home', label: 'Home', tabs: [['today', 'Today'], ['board', 'Task board'], ['calendar', 'Calendar'], ['wall', 'Idea wall'], ['map', 'Map']] },
  { id: 'product', label: 'New product', tabs: [['wf-product', 'Overview'], ['launches', 'Launches']] },
  { id: 'creative', label: 'New ad creative', tabs: [['wf-creative', 'Overview'], ['ads', 'Ads'], ['production', 'Production'], ['review', 'Review']] },
  { id: 'content', label: 'Organic content', tabs: [['wf-content', 'Overview'], ['week', 'Content queue'], ['channels', 'Channels'], ['inspo', 'Inspo library'], ['brainstorm', 'Content ideas'], ['monthly', 'Monthly plan'], ['research', 'Research'], ['outliers', 'Outliers'], ['trends', 'Trends'], ['questions', 'Questions'], ['hooks', 'Hooks'], ['audit', 'Audit']] },
  { id: 'email', label: 'Email', tabs: [['wf-email', 'Overview'], ['drafter', 'Drafter'], ['email', 'Performance']] },
  { id: 'attract', label: 'Attract measures', tabs: [['campaigns', 'Campaigns']] },
  { id: 'convert', label: 'Convert measures', tabs: [['conversion', 'Conversion']] },
  { id: 'customers', label: 'Customers', tabs: [['inquiries', 'Inquiries']] },
  { id: 'fulfil', label: 'Packing and tracking', tabs: [['orders', 'Orders']] },
  { id: 'ads', label: 'Financials', tabs: [['wf-ads', 'Summary'], ['overview', 'Clarity'], ['profit', 'Daily profit'], ['home', 'Sales']] },
  { id: 'setup', label: 'Setup', tabs: [['costs', 'Costs'], ['settings', 'Data']] },
];
const sectionOf = (tab) => SECTIONS.find((s) => s.tabs.some(([t]) => t === tab)) || SECTIONS[0];
// Game view: the same pages with game names. The normal view never sees these.
const GAME_LABELS = { Today: 'Quests', 'Task board': 'Quest board' };
const gameOn = () => !!document.documentElement.dataset.game;
const lab = (label) => (gameOn() && GAME_LABELS[label]) || label;
const lastTab = {};   // the page last opened in each section, so a section reopens where you left it

const ui = {
  tab: hashTab(),
  adsFilter: {},
  done: new Set(),
  editingEx: null,
  metaStatus: '', shopStatus: '', importStatus: '',
  error: '', loading: '',
  eqView: 'daily',
  edit: null,             // planning record open in the edit sheet: { table, id, defaults }
  prompt: null,           // one-field prompt (send back with notes)
  planFilter: {}, rFilter: {}, selected: null, prodTab: 'All', detailTab: 'comments',
  weekOwner: undefined, planMonth: null, ideaMonth: null, hookWindow: '7d',
  folds: {}, shown: null,
  draftId: null, draftBusy: '', draftError: '', embed: null, ask: {}, askOpen: false, social: {},
  teamMonth: null, calOwner: undefined,   // Calendar: month shown, whose ('' = everyone)
  calView: 'month', calDay: null,         // Calendar: day, week or month, and the day the first two are on
  boardOwner: undefined, boardFlow: '', boardScope: 'today',   // Task board: whose tasks, which workflow
  loginSent: false, loginError: '',
};
let model = null;

const $ = (sel) => document.querySelector(sel);
const statusHtml = (msg, ok = true) => `<span class="${ok ? 'c-good' : 'c-bad'}">${esc(msg)}</span>`;

// ------------------------------------------------------------------ data
function emptyData() {
  return { source: { meta: 'none', shopify: 'none' }, loadedAt: new Date().toISOString(), shopifyDaily: [], metaDaily: [], campaigns: [], adsets: [], ads: [], insights: {}, windows: {} };
}

function liveRange() {
  const until = today();
  return { since: addDays(until, -(state.settings.rangeDays - 1)), until };
}

// For imported CSVs the range ends on the latest date in the data
function effectiveRange(data) {
  const live = ['api', 'demo', 'connector'].includes(data.source.meta) || ['proxy', 'connector'].includes(data.source.shopify);
  if (live && data.range) {
    const until = data.range.until;
    return { since: addDays(until, -(state.settings.rangeDays - 1)), until };
  }
  const dates = [...(data.shopifyDaily || []), ...(data.metaDaily || [])].map((d) => d.date).sort();
  const until = dates.length ? dates[dates.length - 1] : today();
  return { since: addDays(until, -(state.settings.rangeDays - 1)), until };
}

function realData() {
  // Start a fresh dataset when importing real data on top of the demo
  if (!state.data || state.data.source.meta === 'demo') state.data = emptyData();
  return state.data;
}

async function loadLive() {
  const s = state.settings;
  if (!s.metaToken && !s.shopifyProxyUrl) {
    ui.error = 'Add a Meta access token (or Shopify proxy) in Data & settings first.';
    ui.tab = 'settings';
    return render();
  }
  const range = liveRange();
  const data = realData();
  data.range = range;
  ui.error = '';
  try {
    if (s.metaToken) {
      const meta = await fetchMeta(s, range, (msg) => setLoading(msg));
      Object.assign(data, meta);
      data.source.meta = 'api';
    }
    if (s.shopifyProxyUrl) {
      setLoading('Shopify: orders via proxy');
      data.shopifyDaily = mergeDaily(data.shopifyDaily, await fetchShopifyProxy(s, range));
      data.source.shopify = 'proxy';
    }
    data.loadedAt = new Date().toISOString();
    save();
  } catch (e) {
    ui.error = e.message;
  }
  setLoading('');
  render();
}

function loadDemo() {
  state.data = buildDemo(Math.max(state.settings.rangeDays, 7));
  save();
  render();
}

function setLoading(msg) {
  ui.loading = msg;
  renderBanner();
}

// ------------------------------------------------------------------ render
function renderPills() {
  const src = state.data?.source || {};
  const pill = (label, v) => {
    const map = { api: ['live', 'API'], proxy: ['live', 'proxy'], connector: ['live', 'connector'], csv: ['', 'CSV'], demo: ['demo', 'demo'], none: ['', 'not loaded'] };
    const [cls, txt] = map[v] || map.none;
    return `<span class="pill ${cls}">${label}: ${txt}</span>`;
  };
  $('#src-pills').innerHTML = pill('Meta', src.meta) + ' ' + pill('Shopify', src.shopify);
}

function renderBanner() {
  const src = state.data?.source || {};
  let html = '';
  if (ui.loading) html += `<div class="banner"><span class="spin"></span> ${esc(ui.loading)}</div>`;
  if (plan.unsaved) html += `<div class="banner err"><b>Not saved to this computer.</b> Your last change is only in this browser and could be lost when it closes. Open SerenityRefreshDashboard.html again to restart the dashboard, then make any small change to save.</div>`;
  if (ui.error) html += `<div class="banner err"><b>Error:</b> ${esc(ui.error)} <button class="btn" data-act="dismiss">Dismiss</button></div>`;
  if (ui.pull) html += pullBanner(ui.pull);
  if (PLAN_TABS[ui.tab]) { /* data-source notes only matter on the performance tabs */ }
  else if (src.meta === 'connector' || src.shopify === 'connector') {
    const when = new Date(state.data.loadedAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
    html += `<div class="banner"><b>Real data, pulled ${esc(when)}</b> through Claude's Meta, Shopify and Klaviyo connectors. Campaign and ad totals cover ${esc(state.data.windows?.range?.since || '')} → ${esc(state.data.windows?.range?.until || '')}. Press Pull data for newer numbers.</div>`;
  } else if (src.meta === 'demo') html += `<div class="banner"><b>Demo data.</b> Numbers are made up so you can explore. Connect Meta and Shopify in <a href="#settings">Data &amp; settings</a>.</div>`;
  else if (src.meta === 'none' && src.shopify !== 'none') html += `<div class="banner">Shopify loaded. Add Meta (token or CSV export) to see ad performance.</div>`;
  else if (src.shopify === 'none' && src.meta !== 'none') html += `<div class="banner">Meta loaded. Add Shopify CSVs (or the proxy) so revenue, MER and profit use real sales.</div>`;
  $('#banner').innerHTML = html;
  const pullBtn = $('#pull-now');
  if (pullBtn) {
    pullBtn.disabled = (!!ui.pull?.running && !ui.pull.late) || !!ui.pullStarting;
    pullBtn.textContent = !pullBtn.disabled ? 'Pull data' : ui.pull?.waiting ? 'Asked…' : 'Pulling…';
    pullBtn.title = CAN_PULL ? 'Pull the latest Meta, Shopify and Klaviyo data (read-only, 5 to 10 minutes)' : 'Ask a team computer to pull the latest Meta, Shopify and Klaviyo data. Everyone signed in gets it.';
  }
}

function render() {
  destroyAll();
  const locked = plan.mode === 'supabase' ? !plan.user : !plan.me;
  document.body.classList.toggle('locked', locked);
  if (locked) { $('#view').innerHTML = plan.ready ? login(ui) : '<div class="empty"><span class="spin"></span> Loading…</div>'; return; }
  if (ui.setPw) { $('#view').innerHTML = login(ui); return; }
  $('#setpw').hidden = plan.mode !== 'supabase';
  $('#signout').hidden = false;
  $('#signout').textContent = plan.mode === 'supabase' ? 'Sign out' : 'Switch person';
  $('#signout').title = plan.mode === 'supabase' ? 'Sign out' : 'Switch person';
  $('#theme').textContent = document.documentElement.dataset.theme === 'light' ? 'Dark' : 'Light';
  ui.game = gameOn();
  $('#theme').hidden = ui.game;   // game view has one look of its own
  $('#game').textContent = ui.game ? 'Normal view' : 'Game view';
  $('#game').setAttribute('aria-pressed', String(ui.game));
  $('#skins').hidden = !ui.game;
  for (const b of document.querySelectorAll('#skins [data-skin]')) b.setAttribute('aria-pressed', String(b.dataset.skin === String(gameStyle())));
  $('#range').value = String(state.settings.rangeDays);
  $('#sale-mode').checked = !!state.settings.saleMode;
  renderNav();
  renderPills();
  renderBanner();

  const data = withOverrides(state.data || emptyData(), state.overrides);
  const working = { ...data, range: effectiveRange(data) };
  try {
    model = computeAll(working, state);
    // The Dashboard compares against the same number of days just before the range
    if (ui.tab === 'home' || ui.tab === 'profit') {
      const back = model.days;
      model.prev = computeAll({ ...data, range: { since: addDays(working.range.since, -back), until: addDays(working.range.since, -1) } }, state);
    }
  } catch (e) {
    console.error(e);
    $('#view').innerHTML = `<div class="banner err">Could not compute the dashboard: ${esc(e.message)}</div>`;
    return;
  }
  const view = viewFor(ui.tab) || PLAN_TABS.today;
  // Sections the viewer unfolded stay open through re-renders of the same page
  if (ui.shown === ui.tab) ui.folds[ui.tab] = [...document.querySelectorAll('details.fold[open]')].map((d) => d.dataset.fold);
  // Redrawing would reload the library and lose the post you have open
  if (ui.tab === 'inspo' && ui.shown === 'inspo' && $('.inspo-frame') && !ui.edit && !ui.prompt) return renderAsk();
  $('#view').innerHTML = view(model, state, ui) + editor(ui) + prompt(ui);
  windowButtons($('#view'), ui.tab);
  renderAsk();
  for (const d of document.querySelectorAll('details.fold')) if ((ui.folds[ui.tab] || []).includes(d.dataset.fold)) d.open = true;
  ui.shown = ui.tab;
  if (view.mount) requestAnimationFrame(() => view.mount(model, state, ui));
  if (ui.edit || ui.prompt) $('.sheet [autofocus]')?.focus();
}

// Ask Claude sits at the bottom right of every page. It redraws by itself, so asking
// never resets what is being typed on the page behind it. A draft question is kept.
function renderAsk() {
  const typed = $('#ask-q');
  if (typed && !ui.ask.busy) ui.ask.q = typed.value;
  $('#ask-dock').innerHTML = document.body.classList.contains('locked') ? '' : ask(model, state, ui);
}

// Top bar: the six sections. Below it: the pages of the current section, and the date
// controls on the performance pages.
function renderNav() {
  const sec = sectionOf(ui.tab);
  lastTab[sec.id] = ui.tab;
  const page = ([t, label]) => `<button class="pg${t === ui.tab ? ' on' : ''}" data-tab="${t}"${t === ui.tab ? ' aria-current="page"' : ''}>${lab(label)}</button>`;
  // The open section's own button folds its pages away and brings them back
  const folds = (s) => s === sec && s.tabs.length > 1;
  $('#sections').innerHTML = SECTIONS.map((s) => `<button class="sec${s === sec ? ' on' : ''}" data-tab="${lastTab[s.id] || s.tabs[0][0]}"${s === sec ? ' aria-current="true"' : ''}${folds(s) ? ` data-fold-nav aria-expanded="${!ui.navFold}"` : ''}>${gameOn() ? art(GAME_ICON[s.id], 'g-ico') : `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[s.id]}</svg>`}${s.label}</button>${s === sec && s.tabs.length > 1 && !(folds(s) && ui.navFold) ? `<div class="pages">${s.tabs.map(page).join('')}</div>` : ''}`).join('');
  const here = sec.tabs.find(([t]) => t === ui.tab)?.[1] || '';
  $('#crumb').innerHTML = `<span>${sec.label}</span>${here && here !== sec.label ? `<b>${lab(here)}</b>` : ''}`;
  // Whose dashboard it is, and how far through their own to-do list they are
  const mine = plan.me ? tasksFor(plan.tasks, plan.me) : [];
  const done = mine.filter(taskDone).length;
  const ideasDue = plan.me ? wallDue(plan.idea_wall, plan.me, today()).length : 0;
  $('#player').innerHTML = plan.me && gameOn() ? `${playerCard(plan.me)}${ideasDue ? `<button class="pl-due" data-tab="wall">${ideasDue} idea${ideasDue === 1 ? '' : 's'} to revisit</button>` : ''}` : plan.me ? `<div class="pl-top"><span class="pl-av">${esc(plan.me[0].toUpperCase())}</span><div><b>${esc(plan.me)}</b><small>${done} of ${mine.length} tasks done</small></div></div>
    ${ideasDue ? `<button class="pl-due" data-tab="wall">${ideasDue} idea${ideasDue === 1 ? '' : 's'} to revisit</button>` : ''}
    <div class="xp" role="img" aria-label="${done} of ${mine.length} tasks done"><i style="width:${mine.length ? Math.round((done / mine.length) * 100) : 0}%"></i></div>` : '';
  document.body.classList.remove('nav-open');
  const perf = !PLAN_TABS[ui.tab];
  document.body.classList.toggle('plan-tab', !perf);
  // Pages that print their own heading don't need the shell's
  $('#page-title').textContent = perf && ui.tab !== 'home' ? sec.tabs.find(([t]) => t === ui.tab)?.[1] || '' : '';
  $('#sections .on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
}

// Buttons that need the Claude Code on this computer go through serve.py
async function callLocal(path, body) {
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'X-Serenity': 'pull', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new Error('not available');
    return await res.json();
  } catch {
    return { ok: false, error: 'This needs the dashboard opened with ./launch.sh on a computer with Claude Code. It is not available on the hosted version yet.' };
  }
}

// ------------------------------------------------------------------ planning actions
const stamp = (text) => ({ by: plan.me, at: new Date().toISOString(), text });
const nextMonth = () => addDays(`${today().slice(0, 7)}-28`, 7).slice(0, 7);
const findRec = (table, id) => plan[table].find((r) => r[table === 'team' ? 'email' : 'id'] === id);
const OWNED = ['items', 'ideas', 'research', 'strategy', 'tasks', 'drafts', 'idea_wall', 'inquiries'];

async function planWrite(fn) {
  try { await fn(); ui.edit = null; ui.prompt = null; } catch (e) {
    if (ui.prompt) ui.prompt.error = e.message; else if (ui.edit) ui.edit.error = e.message; else ui.error = e.message;
  }
  render();
}

// A status change restarts the time-in-status clock and goes in the piece's history
function withStatus(rec, status, note) {
  if (rec.status === status) return rec;
  const out = { ...rec, status, status_since: new Date().toISOString(), history: [...(rec.history || []), stamp(note || `Moved to ${status}`)] };
  if (status === 'Live' && !out.publish_on) out.publish_on = today();
  return out;
}

// Set a field by path; "data.48h.hold" writes into the research data object
function setField(rec, path, value) {
  if (!path.startsWith('data.')) { rec[path] = value; return; }
  const keys = path.slice(5).split('.');
  rec.data = { ...(rec.data || {}) };
  let o = rec.data;
  keys.slice(0, -1).forEach((k) => { o[k] = { ...(o[k] || {}) }; o = o[k]; });
  o[keys[keys.length - 1]] = value;
}

function readForm(base) {
  const rec = structuredClone(base);
  document.querySelectorAll('.sheet [data-f]').forEach((el) => {
    let v = el.value.trim();
    if (el.dataset.num) v = v === '' ? null : Number(v);
    setField(rec, el.dataset.f, v);
  });
  return rec;
}

async function planAction(act, btn) {
  const table = btn.dataset.table, id = btn.dataset.id;
  const go = (tab) => { ui.tab = tab; history.replaceState(null, '', '#' + tab); window.scrollTo(0, 0); };
  switch (act) {
    case 'new': ui.edit = { table, id: null, defaults: JSON.parse(btn.dataset.defaults || '{}') }; return render();
    case 'edit': ui.edit = { table, id }; return render();
    case 'map-tab': ui.mapTab = btn.dataset.v; return render();
    case 'close': ui.edit = null; ui.prompt = null; ui.embed = null; return render();
    case 'close-bg': if (btn === document.querySelector('.overlay')) { ui.edit = null; ui.prompt = null; ui.embed = null; render(); } return;
    case 'save': {
      const e = ui.edit;
      const base = e.id ? findRec(e.table, e.id) : blankRecord(e.table, e.defaults);
      const { fromResearch, ...clean } = base;
      let rec = readForm(clean);
      if (!rec[requiredField(e.table)]) { e.error = 'Add a title first.'; return render(); }
      if (e.table === 'tasks') {   // the form has a first day (Date) and an optional last day (Ends)
        const { until, ...t } = rec, first = t.due || null;
        rec = until && first && until > first ? { ...t, start_on: first, due: until } : { ...t, start_on: null, due: first || until || null };
      }
      if (e.table === 'key_dates' && !rec.on_date) { e.error = 'Add the date.'; return render(); }
      if (e.table === 'team') {
        rec.name = rec.name.trim();
        if (plan.team.some((m) => m.name === rec.name && m.email !== e.id)) { e.error = 'Someone already has that name.'; return render(); }
        if (!rec.email) rec.email = `${rec.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}@local`;
        const was = base.name;
        return planWrite(async () => {
          if (e.id && rec.email !== e.id) await deleteRecord('team', e.id);
          await saveRecord('team', rec);
          // Owners are stored by name, so a rename follows through to everything they own
          if (was && was !== rec.name) {
            for (const t of OWNED) { const mine = plan[t].filter((r) => ownersOf(r).includes(was)); if (mine.length) await insertMany(t, mine.map((r) => ({ ...r, owner: ownersOf(r).map((n) => (n === was ? rec.name : n)).join(', ') }))); }
            if (plan.me === was) setMe(rec.name);
            if (ui.calOwner === was) ui.calOwner = rec.name;
            if (ui.weekOwner === was) ui.weekOwner = rec.name;
          }
        });
      }
      if (e.table === 'items') {
        if (rec.format && FORMATS[rec.format]) rec.channel = FORMATS[rec.format];
        if (!e.id) rec = { ...rec, status_since: new Date().toISOString(), history: [stamp('Created')] };
        else if (rec.status !== base.status) rec = withStatus({ ...rec, status: base.status }, rec.status);
      }
      if (e.table === 'inquiries') {
        if (rec.order_name && /^\d+$/.test(rec.order_name)) rec.order_name = `#${rec.order_name}`;
        if (!e.id) rec = { ...rec, last_at: rec.last_at || new Date().toISOString(), history: [inquiryNote(plan.me, 'Added')] };
        else {
          const status = rec.status;
          rec = withInquiryStatus({ ...rec, status: base.status }, status, plan.me);
          if ((rec.next_step || '') !== (base.next_step || '') && rec.next_step) rec = { ...rec, history: [...(rec.history || []), inquiryNote(plan.me, `Next step: ${rec.next_step}`)] };
        }
      }
      return planWrite(async () => {
        await saveRecord(e.table, rec);
        const q = fromResearch && findRec('research', fromResearch);
        if (q?.kind === 'question' && (q.data?.q_status || 'New') === 'New') await saveRecord('research', { ...q, data: { ...q.data, q_status: 'Idea created' } });
      });
    }
    case 'delete':
      if (ui.edit.table === 'team') {
        const who = findRec('team', ui.edit.id);
        if (!confirm(`Remove ${who.name} from the team? Their tasks stay and keep their name until you hand them on.`)) return;
        return planWrite(async () => { await deleteRecord('team', ui.edit.id); if (plan.me === who.name && plan.mode === 'local') setMe(''); if (ui.calOwner === who.name) ui.calOwner = undefined; });
      }
      if (!confirm('Delete this for everyone?')) return;
      return planWrite(() => deleteRecord(ui.edit.table, ui.edit.id));
    case 'open-item': ui.selected = id; ui.detailTab = 'comments'; ui.edit = null; go('production'); return render();
    case 'select-item': ui.selected = id; return render();
    case 'prod-tab': ui.prodTab = btn.dataset.v; return render();
    case 'detail-tab': ui.detailTab = btn.dataset.v; return render();
    case 'reset-filters': ui.planFilter = {}; return render();
    case 'filter-format': ui.planFilter = { format: btn.dataset.v, showLive: true }; ui.prodTab = 'All'; go('production'); return render();
    case 'reset-rfilter': ui.rFilter = {}; return render();
    case 'hook-window': ui.hookWindow = btn.dataset.v; return render();
    case 'advance': {
      const rec = findRec('items', id);
      const next = STATUSES[STATUSES.indexOf(rec.status) + 1];
      return planWrite(() => saveRecord('items', withStatus(rec, next)));
    }
    case 'approve':
      return planWrite(() => saveRecord('items', { ...withStatus(findRec('items', id), 'Approved', 'Approved'), review_note: null }));
    case 'send-back': ui.prompt = { act: 'send-back', id, title: 'Send back with notes', sub: findRec('items', id).title, placeholder: 'What needs to change?', ok: 'Send back ↩' }; return render();
    case 'prompt-ok': {
      const p = ui.prompt, text = $('#prompt-text').value.trim();
      if (!text) { p.error = 'Add a note so they know what to change.'; return render(); }
      const rec = findRec('items', p.id);
      return planWrite(() => saveRecord('items', { ...withStatus(rec, 'Drafting', `Sent back: ${text}`), review_note: text }));
    }
    case 'comment': {
      const text = $('#comment-text').value.trim();
      if (!text) return;
      const rec = findRec('items', id);
      return planWrite(() => saveRecord('items', { ...rec, comments: [...(rec.comments || []), stamp(text)] }));
    }
    case 'plan-refresh':
      ui.edit = { table: 'items', id: null, defaults: { title: btn.dataset.title, channel: 'Ad', format: 'Ad creative', platform: 'Meta Ads', pillar: 'Promotional', owner: plan.me, due: addDays(today(), 3), notes: `[${btn.dataset.key}] Flagged on the Ads tab.` } };
      return render();
    case 'idea-to-task': {   // an idea becomes a task on the calendar; the idea is kept on the wall as done
      const idea = findRec('idea_wall', id);
      if (!idea) return;
      ui.edit = null;
      return planWrite(async () => {
        await saveRecord('tasks', { ...blankRecord('tasks'), title: idea.title, owner: idea.owner || '', due: idea.remind_on || btn.dataset.v || today(), workflow: idea.workflow || null, notes: [idea.notes, idea.link].filter(Boolean).join('\n') });
        await saveRecord('idea_wall', { ...idea, status: 'Done' });
      });
    }
    case 'research-to-idea': {
      const r = findRec('research', id);
      ui.edit = { table: 'ideas', id: null, defaults: { title: r.kind === 'question' ? `Answer: ${r.title}` : r.title, source_id: r.id, pillar: r.pillar || 'Educational', month: nextMonth(), owner: plan.me, fromResearch: r.id } };
      return render();
    }
    case 'archive': return planWrite(() => saveRecord('research', { ...findRec('research', id), archived: true }));
    case 'approve-idea': return planWrite(() => saveRecord('ideas', { ...findRec('ideas', id), status: 'Approved' }));
    case 'idea-to-production': {
      const idea = findRec('ideas', id);
      if (idea.status !== 'Approved' || idea.item_id) return;
      const src = findRec('research', idea.source_id);
      const d = src?.data || {};
      const brief = [src && `From ${src.kind}: ${src.title}`, d.hook && `Hook: ${d.hook}`, d.visual && `Visual: ${d.visual}`, d.apply, src?.notes, src?.link && `Reference: ${src.link}`, idea.notes].filter(Boolean).join('\n');
      return planWrite(async () => {
        const item = await saveRecord('items', { ...blankRecord('items'), title: idea.title, format: idea.format || 'Reel', channel: FORMATS[idea.format] || 'Social', pillar: idea.pillar, owner: idea.owner, idea_id: idea.id, notes: brief, status_since: new Date().toISOString(), history: [stamp('Created from the brainstorm board')] });
        await saveRecord('ideas', { ...idea, status: 'In production', item_id: item.id });
      });
    }
    case 'send-check': {
      const list = plan.ideas.filter((i) => i.month === btn.dataset.v && i.source_id && ['Draft', 'Ready for check'].includes(i.status));
      return planWrite(() => insertMany('ideas', list.map((i) => ({ ...i, status: 'In review' }))));
    }
    case 'embed': { const src = embedUrl(btn.dataset.v); if (src) { ui.embed = { src, link: btn.dataset.v }; render(); } else if (safeUrl(btn.dataset.v)) window.open(safeUrl(btn.dataset.v), '_blank', 'noopener'); return; }
    case 'draft-open': ui.draftId = id; ui.draftError = ''; return render();
    case 'draft-new':
      return planWrite(async () => { const d = await saveRecord('drafts', blankRecord('drafts', { kind: btn.dataset.v, title: `New ${btn.dataset.v === 'SMS' ? 'SMS' : 'email'}`, owner: plan.me })); ui.draftId = d.id; ui.draftError = ''; });
    case 'draft-delete':
      if (!confirm('Delete this draft? Anything already saved in Klaviyo stays there.')) return;
      return planWrite(() => deleteRecord('drafts', id));
    case 'draft-write': {
      const d = findRec('drafts', id);
      ui.draftBusy = 'writing'; ui.draftError = ''; render();
      const r = await callLocal('api/claude/draft', { kind: d.kind, brief: d.brief, voice: state.settings.brandVoice || '' });
      ui.draftBusy = '';
      if (!r.ok) { ui.draftError = r.error; return render(); }
      return planWrite(() => saveRecord('drafts', { ...findRec('drafts', id), subject: r.subject || d.subject, preview: r.preview || d.preview, body: r.body }));
    }
    case 'draft-push': {
      const d = findRec('drafts', id);
      if (!d.body) { ui.draftError = 'Write the text first.'; return render(); }
      if (!confirm(`Save "${d.title}" into Klaviyo as a draft? Nothing is sent or scheduled.`)) return;
      ui.draftBusy = 'pushing'; ui.draftError = ''; render();
      const r = await callLocal('api/klaviyo/draft', { kind: d.kind, title: d.title, subject: d.subject, preview: d.preview, body: d.body, audience: d.audience });
      ui.draftBusy = '';
      if (!r.ok) { ui.draftError = `Klaviyo: ${r.error}`; return render(); }
      return planWrite(() => saveRecord('drafts', { ...findRec('drafts', id), status: 'In Klaviyo', pushed_note: `${new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}: ${r.text}` }));
    }
    case 'check-email': {   // reads the shop inbox (read-only) and updates the customer cards
      if (ui.inbox?.busy) return;
      ui.inbox = { busy: true }; render();
      try {
        const found = await readInbox((step) => { ui.inbox.step = step; if (ui.tab === 'inquiries' && !ui.edit) render(); });
        const team = new Set(plan.team.map((m) => m.email));
        const rows = mergeInbox(plan.inquiries, found.filter((f) => !team.has(f.contact)));
        const added = rows.filter((r) => !r.id).length;
        // New and changed cards differ in columns, so they are saved apart
        for (const list of [rows.filter((r) => !r.id), rows.filter((r) => r.id)]) if (list.length) await insertMany('inquiries', list);
        ui.inbox = { result: `Email checked at ${new Date().toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}: ${added} new, ${rows.length - added} updated.` };
      } catch (e) { ui.inbox = { error: e.message }; }
      return render();
    }
    case 'ask-toggle': ui.askOpen = !ui.askOpen; renderAsk(); if (ui.askOpen) $('#ask-q')?.focus(); return;
    case 'ask': {
      const q = $('#ask-q').value.trim();
      if (!q || ui.ask.busy) return;
      ui.ask = { q, busy: true }; renderAsk();
      const r = await callLocal('api/claude/ask', { question: q, context: askContext(model, state), voice: state.settings.brandVoice || '' });
      ui.ask = r.ok ? { q, text: r.text } : { q, error: r.error };
      return renderAsk();
    }
    case 'wall-filter': ui.wallFilter = btn.dataset.v; return render();
    case 'wall-pin': { const r = findRec('idea_wall', id); return r && planWrite(() => saveRecord('idea_wall', { ...r, pinned: !r.pinned })); }
    case 'wall-snooze': { const r = findRec('idea_wall', id); return r && planWrite(() => saveRecord('idea_wall', { ...r, remind_on: addDays(today(), 7) })); }
    case 'wall-revisit': { const r = findRec('idea_wall', id); return r && planWrite(() => saveRecord('idea_wall', { ...r, remind_on: nextReminder(r, today()) })); }
    case 'cal-owner': ui.calOwner = btn.dataset.v; return render();
    case 'cal-shift': {
      const by = +btn.dataset.v;
      if (ui.calView === 'month') ui.teamMonth = by ? shiftMonth(ui.teamMonth || today().slice(0, 7), by) : null;
      else ui.calDay = by ? addDays(ui.calDay || today(), by * (ui.calView === 'week' ? 7 : 1)) : null;
      return render();
    }
    case 'cal-view': {
      // Keep the same stretch of time in view when the scale changes
      const was = ui.calView, now = btn.dataset.v, day = today();
      if (was === 'month' && now !== 'month') ui.calDay = !ui.teamMonth || ui.teamMonth === day.slice(0, 7) ? null : `${ui.teamMonth}-01`;
      if (now === 'month') ui.teamMonth = ui.calDay && ui.calDay.slice(0, 7) !== day.slice(0, 7) ? ui.calDay.slice(0, 7) : null;
      ui.calView = now;
      try { localStorage.setItem('serenity-cal-view', now); } catch { /* ignore */ }
      return render();
    }
    case 'cal-kind': { const k = btn.dataset.v, h = ui.calHide || []; ui.calHide = h.includes(k) ? h.filter((x) => x !== k) : [...h, k]; return render(); }
    case 'cal-day': ui.calView = 'day'; ui.calDay = btn.dataset.v; return render();
    case 'cal-go': ui.calView = 'day'; ui.calDay = btn.dataset.v; ui.calOwner = ''; ui.tab = 'calendar'; history.replaceState(null, '', '#calendar'); window.scrollTo(0, 0); return render();
    case 'board-scope': ui.boardScope = btn.dataset.v; try { localStorage.setItem('serenity-board-scope', ui.boardScope); } catch { /* ignore */ } return render();
    case 'board-all': ui.boardScope = 'all'; go('board'); return render();
    case 'board-owner': ui.boardOwner = btn.dataset.v; return render();
    case 'export-ics': {
      const who = ui.calOwner ?? plan.me;
      const blob = new Blob([toICS(calendarEvents(plan, who), `Serenity: ${who || 'team'}`, new Date().toISOString())], { type: 'text/calendar' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `serenity-calendar-${(who || 'team').toLowerCase()}.ics` });
      a.click(); URL.revokeObjectURL(a.href); return;
    }
    case 'login-as': setMe(btn.dataset.v); ui.weekOwner = undefined; ui.calOwner = undefined; ui.boardOwner = undefined; return render();
    case 'load-examples': return planWrite(loadExamples);
    case 'remove-examples':
      if (!confirm('Remove all example records? Your own records stay.')) return;
      return planWrite(removeExamples);
    case 'login-google':
      ui.loginError = '';
      try { await signInWithGoogle(); } catch (e) { ui.loginError = e.message; render(); }
      return;
    case 'login-pw': {
      const email = $('#login-email').value.trim(), password = $('#login-password').value;
      if (!email || !password) return;
      ui.loginError = '';
      try { await signInWithPassword(email, password); } catch (e) { ui.loginError = e.message; }
      return render();
    }
    case 'set-pw': {
      const a = $('#new-password').value, b = $('#new-password2').value;
      ui.loginError = a.length < 8 ? 'Use at least 8 characters.' : a !== b ? "The two passwords don't match." : '';
      if (!ui.loginError) try { await setPassword(a); ui.pwDone = true; } catch (e) { ui.loginError = e.message; }
      return render();
    }
    case 'pw-close': ui.setPw = false; ui.pwDone = false; ui.loginError = ''; return render();
    case 'login': {
      const email = $('#login-email').value.trim();
      if (!email) return;
      ui.loginError = '';
      try { await signIn(email); ui.loginSent = true; } catch (e) { ui.loginError = e.message; }
      return render();
    }
  }
}

function planChange(el) {
  if (el.dataset.pfield) {
    const t = el.dataset.table, rec = findRec(t, el.dataset.id);
    if (!rec) return;
    let next = structuredClone(rec);
    if (t === 'items' && el.dataset.pfield === 'status') next = withStatus(rec, el.value);
    else if (t === 'inquiries' && el.dataset.pfield === 'status') next = withInquiryStatus(rec, el.value, plan.me);
    else setField(next, el.dataset.pfield, el.type === 'date' && !el.value ? null : el.value);
    if (t === 'tasks') next = tidyTask(next);
    const typed = el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'date', 'number', 'radio'].includes(el.type));
    if (typed) saveRecord(t, next).then(renderSoon, (err) => { ui.error = err.message; render(); });
    else planWrite(() => saveRecord(t, next));
    return true;
  }
  if (el.dataset.task) {
    const rec = findRec('tasks', el.dataset.task);
    if (rec) planWrite(() => saveRecord('tasks', { ...rec, status: el.checked ? 'Done' : 'To do' }));
    return true;
  }
  if (el.dataset.check) {
    const rec = findRec('items', el.dataset.id), list = [...(rec.checklist || [])];
    list[+el.dataset.check] = el.checked;
    planWrite(() => saveRecord('items', { ...rec, checklist: list }));
    return true;
  }
  if (el.dataset.target) {
    const { month, target: format } = el.dataset;
    const cur = plan.targets.find((x) => x.month === month && x.format === format);
    planWrite(() => saveRecord('targets', { ...(cur || { month, format }), target: Math.max(0, parseInt(el.value, 10) || 0) }));
    return true;
  }
  if (el.dataset.pfilter) { ui.planFilter[el.dataset.pfilter] = el.type === 'checkbox' ? el.checked : el.value; render(); return true; }
  if (el.dataset.rfilter) { ui.rFilter[el.dataset.rfilter] = el.value; render(); return true; }
  const pc = el.dataset.pactChange;
  if (pc) {
    if (pc === 'week-owner') { ui.weekOwner = el.value; if (plan.mode === 'local' && el.value) setMe(el.value); }
    if (pc === 'plan-month') ui.planMonth = el.value;
    if (pc === 'idea-month') ui.ideaMonth = el.value;
    render();
    return true;
  }
  return false;
}

// ------------------------------------------------------------------ imports
function applyModel(r) {
  Object.assign(state.costs, r.costs);
  if (r.fixed.length) state.costs.fixed = r.fixed;
  if (r.targetAOV) state.targets.targetAOV = Math.round(r.targetAOV);
  if (r.history.length) state.history = r.history;
  return `Financial model: ${Object.keys(r.costs).length} cost lines, ${r.fixed.length} fixed costs, ${r.history.length} months of history`;
}

// Loads site/private/financial-model.xlsx (git-ignored) when present. Re-imports only
// when the file changes, so edits made on the Costs tab survive a reload.
async function autoLoadModel() {
  try {
    // Ask for the date first; the workbook (and the reader for it) only load when it changed
    const head = await fetch('private/financial-model.xlsx', { method: 'HEAD', cache: 'no-store' });
    if (!head.ok) return false;
    const stamp = head.headers.get('Last-Modified') || head.headers.get('Content-Length') || '';
    if (stamp && stamp === state.settings.modelStamp && state.history) return false;
    const res = await fetch('private/financial-model.xlsx', { cache: 'no-store' });
    if (!res.ok) return false;
    ui.importStatus = statusHtml(`${applyModel(await importFinancialModel(await res.blob()))} (auto-loaded)`);
    state.settings.modelStamp = stamp;
    save();
    return true;
  } catch {
    return false;   // no linked model, or it failed to parse; manual import still works
  }
}

// The workflow map (site/private/workflow-map.json, git-ignored business detail)
async function autoLoadMap() {
  try {
    const res = await fetch('private/workflow-map.json', { cache: 'no-store' });
    if (!res.ok) return false;
    ui.map = await res.json();
    return true;
  } catch {
    return false;
  }
}

// Loads site/private/connector.json (git-ignored), the snapshot Claude pulls through the
// Meta, Shopify and Klaviyo connectors. A new pull replaces whatever data was loaded;
// the same pull only replaces the demo, so a CSV or API load stays until the next pull.
async function autoLoadConnector() {
  try {
    const res = await fetch('private/connector.json', { cache: 'no-store' });
    if (!res.ok) return false;
    return applyConnector(await res.json());
  } catch {
    return false;   // no snapshot, or it didn't parse; other sources still work
  }
}

function applyConnector(raw, by = '') {
  try {
    ui.social = expandSocial(raw);
    if (by || raw.pulledAt !== state.settings.connectorStamp) state.settings.pulledBy = by;   // who pulled it, when a teammate did
    const isNew = raw.pulledAt !== state.settings.connectorStamp;
    const src = state.data?.source || {};
    if (!isNew && src.meta !== 'demo' && src.meta !== 'none' && state.data) {
      if (!state.email && raw.klaviyo) { state.email = fromConnector(raw).email; save(); return true; }
      return false;
    }
    const { dataset, email } = fromConnector(raw);
    state.data = dataset;
    state.email = email;
    state.settings.connectorStamp = raw.pulledAt;
    save();
    return true;
  } catch {
    return false;   // it didn't parse; other sources still work
  }
}

// With Supabase, the newest pull is shared: a laptop whose own pull is newer uploads it,
// and every other laptop (and the hosted copy) loads it. The saved history travels with
// it, so the next pull on any laptop only asks for the days since.
const localJson = async (path) => {
  try { const res = await fetch(path, { cache: 'no-store' }); return res.ok ? await res.json() : null; } catch { return null; }
};
const pullTime = (iso) => (iso ? new Date(iso).getTime() || 0 : 0);
let sharedSync = Promise.resolve(false);

function syncSharedPull() {
  // One at a time: a live update can arrive while the boot check is still running
  sharedSync = sharedSync.then(doSharedSync, doSharedSync);
  return sharedSync;
}

async function doSharedSync() {
  if (plan.mode !== 'supabase' || !plan.user) return false;
  try {
    const [local, shared] = await Promise.all([localJson('private/connector.json'), sharedPullInfo()]);
    if (local?.pulledAt && pullTime(local.pulledAt) > pullTime(shared?.pulled_at)) {
      await putSharedPull(local, await localJson('private/store.json'));
      return false;
    }
    if (!shared || pullTime(shared.pulled_at) <= pullTime(local?.pulledAt)) return false;
    const { connector, store } = await getSharedPull();
    if (!connector?.pulledAt) return false;
    // Keep this computer's files in step (a hosted copy has no server, so this just fails)
    fetch('api/shared-pull', { method: 'POST', headers: { 'X-Serenity': 'pull', 'Content-Type': 'application/json' }, body: JSON.stringify({ connector, store }) }).catch(() => {});
    return applyConnector(connector, shared.pulled_by || '');
  } catch (e) {
    ui.error = `Shared numbers: ${e.message}`;
    renderBanner();
    return false;
  }
}

// launch.sh starts pull.py, which runs /serenity-refresh through Claude Code and reports
// progress in site/private/pull-status.json. Poll it while a pull runs, then load the new data.
const PULL_POLL_MS = 10000;
let pullTimer = null;

function pullBanner(p) {
  const at = (iso) => new Date(iso).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });
  const who = p.shared && p.by && p.by !== plan.me ? p.by : '';
  if (p.waiting) {
    const asked = `<b>Fresh numbers asked for</b>${who ? ` by ${esc(who)}` : ''} at ${esc(at(p.startedAt))}.`;
    const cancel = ' <button class="btn" data-act="cancel-pull">Cancel</button>';
    if (p.late) return `<div class="banner">${asked} No computer that can pull is on right now. The pull starts by itself as soon as the dashboard is opened on a laptop with Claude Code (double-click SerenityRefreshDashboard.html there). Until then these are the last numbers.${cancel}</div>`;
    return `<div class="banner"><span class="spin"></span> ${asked} Waiting for a computer that can pull to pick it up.${cancel}</div>`;
  }
  if (p.running) {
    const step = p.step ? ` Now: ${p.step}${p.calls ? ` (${p.calls} calls so far)` : ''}.` : '';
    return `<div class="banner"><span class="spin"></span> <b>Pulling fresh data</b> from Meta, Shopify and Klaviyo${who ? ` on ${esc(who)}'s computer` : ''} since ${esc(at(p.startedAt))}. Only what is new since the last pull is fetched, so it takes 5 to 10 minutes. It loads here when done.${esc(step)}</div>`;
  }
  if (p.ok) return `<div class="banner"><b>Fresh data loaded</b> at ${esc(at(p.finishedAt))}${who ? `, pulled on ${esc(who)}'s computer` : ''}. ${esc(p.message || '')} <button class="btn" data-act="dismiss-pull">Dismiss</button></div>`;
  return `<div class="banner err"><b>Data pull failed</b> at ${esc(at(p.finishedAt))}${who ? ` on ${esc(who)}'s computer` : ''}: ${esc(p.message || 'see site/private/pull.log')} Showing the last pull. <button class="btn" data-act="dismiss-pull">Dismiss</button></div>`;
}

async function checkPull() {
  let p;
  try {
    const res = await fetch('private/pull-status.json', { cache: 'no-store' });
    if (!res.ok) return;
    p = await res.json();
  } catch { return; }
  const wasRunning = ui.pull?.running && !ui.pull.shared;
  // A pull stopped mid-run (laptop slept, process killed) leaves running: true behind
  if (p.running && Date.now() - new Date(p.startedAt) > 45 * 60e3) p = { ...p, running: false, ok: false, finishedAt: p.startedAt, message: 'It stopped before finishing.' };
  if (p.running) {
    ui.pull = p;
    renderBanner();
    tellTeam(p);
    clearTimeout(pullTimer);
    pullTimer = setTimeout(checkPull, PULL_POLL_MS);
    return;
  }
  // Only report a finished pull this page watched, or one that ended in the last 15 minutes
  if (!wasRunning && Date.now() - new Date(p.finishedAt) > 15 * 60e3) return;
  ui.pull = p;
  if (p.ok && await autoLoadConnector()) render(); else renderBanner();
  if (p.ok) await syncSharedPull();   // the numbers go up first, then the team hears it is done
  if (wasRunning) tellTeam(p);
}

// Pull data from anywhere (see plan/pullRequest.js). A page opened from this computer's own
// server can pull; the hosted copy can't, so it asks through Supabase and a computer that
// can pull answers. Everyone signed in sees the same progress.
const CAN_PULL = ['localhost', '127.0.0.1'].includes(location.hostname);
let pullRequest = null;   // the newest request, as last read from Supabase
let told = '';
let requestTimer = null;
// Live updates do the work; this is the fallback when one is missed
if (CAN_PULL) setInterval(() => syncPullRequest(), 120e3);

// Share this computer's pull with the team: once per step, and when it ends
function tellTeam(p) {
  if (plan.mode !== 'supabase' || !plan.user) return;
  const next = fromLocalPull(p, plan.me, pullRequest);
  const sig = `${next.status}|${next.startedAt}|${next.step || ''}`;
  if (sig === told) return;
  told = sig;
  pullRequest = next;
  putPullRequest(next).catch(() => {});   // the pull itself is fine without this
}

let requestSync = Promise.resolve();
function syncPullRequest() {
  requestSync = requestSync.then(doRequestSync, doRequestSync);
  return requestSync;
}

async function doRequestSync() {
  if (plan.mode !== 'supabase' || !plan.user) return;
  try {
    let req = await getPullRequest();
    if (CAN_PULL && shouldClaim(req)) {
      const shared = await sharedPullInfo();
      if (alreadyAnswered(req, shared?.pulled_at)) {
        req = { ...req, status: 'done', finishedAt: shared.pulled_at, by: shared.pulled_by || '', message: '' };
        await putPullRequest(req);
      } else if (!ui.pull?.running || ui.pull.shared) {
        const mine = { ...req, status: 'running', by: plan.me, startedAt: new Date().toISOString(), step: 'Starting Claude', calls: 0 };
        if (await claimPullRequest(mine)) {
          pullRequest = mine;
          ui.pull = null;
          return startPull(true);
        }
        req = await getPullRequest();   // another computer took it
      }
    }
    pullRequest = req;
    const mineRunning = ui.pull?.running && !ui.pull.shared;
    if (mineRunning) return;   // this computer's own pull is what the banner follows
    // This computer's pull ended while the page was closed: tell the team how it went
    if (CAN_PULL && req?.status === 'running' && req.by === plan.me) {
      const p = await localJson('private/pull-status.json');
      if (p && !p.running && p.finishedAt) { told = ''; tellTeam(p); req = pullRequest; }
    }
    const view = pullView(req);
    const sig = view ? `${view.startedAt || ''}|${view.finishedAt || ''}` : '';
    clearTimeout(requestTimer);
    if (view && !view.running && sig === ui.pullDismissed) return;
    if (view || ui.pull?.shared) { ui.pull = view; renderBanner(); }
    // Look again while a request is open, in case a live update is missed
    if (view?.running) requestTimer = setTimeout(syncPullRequest, view.waiting && !view.late ? 30e3 : 60e3);
    else if (view?.ok) syncSharedPull().then((c) => { if (c) render(); });
  } catch (e) {
    ui.error = `Pull data: ${e.message}`;
    renderBanner();
  }
}

// The "Pull data" button. On this computer's own server it starts pull.py and watches it;
// anywhere else it asks the team's computers to pull.
async function startPull(asked = false) {
  if ((ui.pull?.running && !ui.pull.late) || ui.pullStarting) return;
  ui.pullStarting = true; ui.error = '';
  renderBanner();
  try {
    if (!CAN_PULL) throw new Error('not local');
    const res = await fetch('api/pull', { method: 'POST', headers: { 'X-Serenity': 'pull' } });
    if (!res.ok) throw new Error('no pull endpoint');
    const p = await res.json();
    // Mark it as watched so a quick failure (e.g. Claude Code not found) still shows
    ui.pull = { ...p, running: true, startedAt: p.startedAt || new Date().toISOString() };
  } catch {
    // A request this computer took but couldn't start goes back as failed, not asked again
    if (asked === true) tellTeam({ running: false, ok: false, startedAt: pullRequest?.startedAt, finishedAt: new Date().toISOString(), message: 'The pull could not be started on that computer.' });
    else await askForPull();
  }
  ui.pullStarting = false;
  renderBanner();
  if (ui.pull?.running && !ui.pull.shared) checkPull();
}

async function askForPull() {
  if (plan.mode !== 'supabase' || !plan.user) {
    ui.error = CAN_PULL ? 'Could not start a pull from this page. Start the dashboard with ./launch.sh (or python3 server/serve.py), or run /serenity-refresh in Claude Code.'
      : 'Sign in first: fresh numbers are pulled by a team computer and shared with everyone signed in.';
    return;
  }
  try {
    const now = await getPullRequest();
    if (pullView(now)?.running && !pullView(now).late) { pullRequest = now; ui.pull = pullView(now); return; }   // someone already asked, or a pull is under way
    pullRequest = { status: 'waiting', requestedBy: plan.me, requestedAt: new Date().toISOString() };
    await putPullRequest(pullRequest);
    ui.pull = pullView(pullRequest);
    clearTimeout(requestTimer);
    requestTimer = setTimeout(syncPullRequest, 30e3);
  } catch (e) {
    ui.error = e.message;
  }
}

async function cancelPull() {
  if (pullRequest?.status !== 'waiting') return;
  pullRequest = { ...pullRequest, status: 'cancelled' };
  ui.pull = null;
  renderBanner();
  try { await putPullRequest(pullRequest); } catch (e) { ui.error = e.message; renderBanner(); }
}

async function handleFiles(kind, files) {
  ui.importStatus = ''; ui.shopStatus = '';
  try {
    if (kind === 'shopify') {
      const data = realData();
      const msgs = [];
      for (const f of files) {
        const { kind: k, daily } = parseShopifyCSV(await f.text());
        data.shopifyDaily = mergeDaily(data.shopifyDaily, daily);
        msgs.push(`${f.name}: ${k}, ${daily.length} days`);
      }
      data.source.shopify = data.source.shopify === 'proxy' ? 'proxy' : 'csv';
      ui.shopStatus = statusHtml(msgs.join(' · '));
    } else if (kind === 'meta') {
      const data = realData();
      // Exports replace API data; further exports add windows to earlier ones
      if (data.source.meta !== 'csv') Object.assign(data, { metaDaily: [], campaigns: [], adsets: [], ads: [], insights: {}, windows: {} });
      const msgs = [];
      for (const f of files) msgs.push(`${f.name}: ${mergeMetaExport(data, parseMetaCSV(await f.text()))}`);
      data.source.meta = 'csv';
      ui.importStatus = statusHtml(msgs.join(' · '));
    } else if (kind === 'model') {
      ui.importStatus = statusHtml(applyModel(await importFinancialModel(files[0])));
    } else if (kind === 'config') {
      importConfig(await files[0].text());
      ui.importStatus = statusHtml('Settings imported');
    }
    save();
  } catch (e) {
    const msg = statusHtml(e.message, false);
    if (kind === 'shopify') ui.shopStatus = msg; else ui.importStatus = msg;
  }
  render();
}

// ------------------------------------------------------------------ events
function setPath(obj, path, value) {
  const [sec, key] = path.split('.');
  obj[sec][key] = value;
}

let pressedOn = null, pointerDown = false;
document.addEventListener('pointerdown', (e) => { pressedOn = e.target; pointerDown = true; });
document.addEventListener('pointerup', () => { pointerDown = false; });
// Re-render once the current press has finished, so the button being pressed isn't replaced
// under the pointer (typing in a field, then clicking "Draft with Claude", must still click)
const renderSoon = () => (pointerDown ? window.addEventListener('click', () => setTimeout(render, 0), { once: true, capture: true }) : render());

document.addEventListener('click', async (e) => {
  const tab = e.target.closest('[data-tab]');
  if (tab?.hasAttribute('data-fold-nav')) { ui.navFold = !ui.navFold; return render(); }
  if (tab) {
    ui.navFold = false;
    ui.tab = tab.dataset.tab; history.replaceState(null, '', '#' + ui.tab);
    window.scrollTo(0, 0);
    return render();
  }
  const pbtn = e.target.closest('[data-pact]');
  // The background closes a sheet only when the press started there too, so selecting
  // text in a field and letting go outside the sheet doesn't throw the edit away
  if (pbtn && !(pbtn.dataset.pact === 'close-bg' && (e.target !== pbtn || pressedOn !== pbtn))) return planAction(pbtn.dataset.pact, pbtn);
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  if (act === 'dismiss') { ui.error = ''; return renderBanner(); }
  if (act === 'dismiss-pull') { ui.pullDismissed = `${ui.pull?.startedAt || ''}|${ui.pull?.finishedAt || ''}`; ui.pull = null; return renderBanner(); }
  if (act === 'cancel-pull') return cancelPull();
  if (act === 'eqview') { ui.eqView = btn.dataset.v; return render(); }
  if (act === 'attrmodel') { ui.attrModel = btn.dataset.v; return render(); }
  if (act === 'load-live') return loadLive();
  if (act === 'load-demo') return loadDemo();
  if (act === 'clear-data') { if (confirm('Clear loaded data from this browser? Settings and costs are kept.')) { state.data = emptyData(); save(); render(); } return; }
  if (act === 'meta-test') {
    ui.metaStatus = '<span class="spin"></span> Testing…'; render();
    try {
      const r = await testMeta(state.settings);
      ui.metaStatus = statusHtml(`Connected: ${r.name} (${r.currency}, ${r.timezone_name})`);
    } catch (err) { ui.metaStatus = statusHtml(err.message, false); }
    return render();
  }
  if (act === 'list-add') { state.costs[btn.dataset.list].push({ name: 'New line', amount: 0 }); save(); return render(); }
  if (act === 'list-del') { state.costs[btn.dataset.list].splice(+btn.dataset.i, 1); save(); return render(); }
  if (act === 'export-config') {
    const blob = new Blob([exportConfig()], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `serenity-dashboard-settings-${today()}.json` });
    a.click(); URL.revokeObjectURL(a.href); return;
  }
  if (act === 'ex-save') {
    const entry = { date: today() };
    document.querySelectorAll('[data-ex]').forEach((el) => { entry[el.dataset.ex] = el.value.trim(); });
    if (!entry.metric) { alert('Add the metric first.'); return; }
    if (ui.editingEx != null) state.experiments[ui.editingEx] = { ...state.experiments[ui.editingEx], ...entry, date: state.experiments[ui.editingEx].date };
    else state.experiments.unshift(entry);
    ui.editingEx = null; save(); return render();
  }
  if (act === 'edit-day') { ui.editDay = btn.dataset.date; return render(); }
  if (act === 'day-cancel') { ui.editDay = null; return render(); }
  if (act === 'day-save' || act === 'day-clear') {
    const o = {};
    if (act === 'day-save') {
      document.querySelectorAll('[data-ov]').forEach((el) => {
        const v = el.value.trim();
        if (el.dataset.ov === 'note') { if (v) o.note = v.slice(0, 1000); } else if (v !== '' && Number.isFinite(+v)) o[el.dataset.ov] = +v;
      });
    }
    if (Object.keys(o).length) state.overrides[ui.editDay] = o; else delete state.overrides[ui.editDay];
    ui.editDay = null; save(); return render();
  }
  if (act === 'ex-edit') { ui.editingEx = +btn.dataset.i; return render(); }
  if (act === 'ex-cancel') { ui.editingEx = null; return render(); }
  if (act === 'ex-del') { if (confirm('Delete this experiment?')) { state.experiments.splice(+btn.dataset.i, 1); save(); render(); } return; }
});

document.addEventListener('input', (e) => {
  const f = e.target.dataset?.live;
  if (!f) return;
  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  if (f === 'body') { set('draft-preview-body', e.target.value); set('sms-count', smsLine(e.target.value)); document.getElementById('sms-count')?.classList.toggle('c-warn', smsInfo(e.target.value).parts > 1); }
  if (f === 'subject') set('draft-preview-subject', e.target.value);
  if (f === 'preview') set('draft-preview-pre', e.target.value);
});

document.addEventListener('change', (e) => {
  if ('who' in e.target.dataset) {   // the Who ticks in the edit sheet feed one hidden owner field
    const box = e.target.closest('.who-pick');
    box.querySelector('[data-f="owner"]').value = [...box.querySelectorAll('[data-who]:checked')].map((c) => c.value).join(', ');
    return;
  }
  if (e.target.dataset.ui) { ui[e.target.dataset.ui] = e.target.value; return render(); }
  const el = e.target;
  if (planChange(el)) return;
  if (el.id === 'range') {
    state.settings.rangeDays = +el.value; save();
    const src = state.data?.source || {};
    if (src.meta === 'api' || src.shopify === 'proxy') return loadLive();
    if (src.meta === 'demo') return loadDemo();
    return render();
  }
  if (el.id === 'sale-mode') { state.settings.saleMode = el.checked; save(); return render(); }
  if (el.dataset.bind) {
    let v = parseFloat(el.value);
    if (!Number.isFinite(v)) v = 0;
    if (el.dataset.type === 'pct') v /= 100;
    setPath(state, el.dataset.bind, v); save(); return render();
  }
  if (el.dataset.list) {
    const row = state.costs[el.dataset.list][+el.dataset.i];
    row[el.dataset.k] = el.dataset.k === 'amount' ? parseFloat(el.value) || 0 : el.value;
    save(); return render();
  }
  if (el.dataset.set) { state.settings[el.dataset.set] = el.value.trim(); save(); return el.tagName === 'SELECT' ? render() : undefined; }
  if (el.dataset.setbool) { state.settings[el.dataset.setbool] = el.checked; save(); return render(); }
  if (el.dataset.setnum) { state.settings[el.dataset.setnum] = parseFloat(el.value) || 0; save(); return render(); }
  if (el.dataset.naming) {
    state.naming[el.dataset.naming] = el.dataset.naming === 'fields' ? el.value.split(',').map((s) => s.trim()).filter(Boolean) : el.value;
    save(); return render();
  }
  if (el.dataset.funnel) { state.settings.funnelOverrides[el.dataset.funnel] = el.value; save(); return render(); }
  if (el.dataset.adsfilter) {
    const k = el.dataset.adsfilter;
    ui.adsFilter[k] = el.type === 'checkbox' ? el.checked : el.value;
    return render();
  }
  if (el.dataset.done != null) {
    el.checked ? ui.done.add(el.dataset.done) : ui.done.delete(el.dataset.done);
    el.closest('.action')?.classList.toggle('done', el.checked);
    return;
  }
  if (el.dataset.file && el.files.length) { handleFiles(el.dataset.file, [...el.files]); el.value = ''; }
});

// Drag and drop onto .drop zones
document.addEventListener('dragover', (e) => {
  const z = e.target.closest('[data-drop]');
  if (z) { e.preventDefault(); z.classList.add('over'); }
});
document.addEventListener('dragleave', (e) => e.target.closest('[data-drop]')?.classList.remove('over'));
// Drag a task or an idea: onto a board column (changes its status) or a calendar day (changes its date)
const DATE_FIELD = { tasks: 'due', idea_wall: 'remind_on' };
let dragged = null, draggedDay = null;
document.addEventListener('dragstart', (e) => {
  const el = e.target.closest?.('[data-drag]');
  if (!el) return;
  dragged = el.dataset.drag; draggedDay = el.dataset.dragday || null;
  e.dataTransfer.setData('text/plain', dragged); e.dataTransfer.effectAllowed = 'move';
  el.classList.add('dragging');
});
document.addEventListener('dragend', () => { dragged = null; document.querySelectorAll('.dragging, .over').forEach((n) => n.classList.remove('dragging', 'over')); });
document.addEventListener('dragover', (e) => {
  const z = dragged && e.target.closest('[data-dropfield]');
  if (!z) return;
  e.preventDefault(); e.dataTransfer.dropEffect = 'move'; z.classList.add('over');
});
document.addEventListener('dragleave', (e) => { const z = e.target.closest?.('[data-dropfield]'); if (z && !z.contains(e.relatedTarget)) z.classList.remove('over'); });
document.addEventListener('drop', (e) => {
  const z = dragged && e.target.closest('[data-dropfield]');
  if (!z) return;
  e.preventDefault();
  const [table, id] = dragged.split(':'), rec = findRec(table, id);
  dragged = null;
  const field = z.dataset.dropfield === 'date' ? DATE_FIELD[table] : z.dataset.dropfield;
  const to = z.dataset.dropvalue;
  if (!rec || !field) return render();
  if (table === 'tasks' && field === 'due') {   // a task over several days moves as a whole
    if ((draggedDay || rec.due) === to) return render();
    return planWrite(() => saveRecord(table, moveTask(rec, to, draggedDay || rec.due)));
  }
  if (rec[field] === to) return render();
  planWrite(() => saveRecord(table, { ...rec, [field]: to }));
});
document.addEventListener('drop', (e) => {
  const z = e.target.closest('[data-drop]');
  if (!z) return;
  e.preventDefault(); z.classList.remove('over');
  handleFiles(z.dataset.drop, [...e.dataTransfer.files]);
});

window.addEventListener('hashchange', () => {
  const t = hashTab();
  if (t && viewFor(t) && t !== ui.tab) { ui.tab = t; render(); }
});

$('#reload').addEventListener('click', () => {
  const src = state.data?.source || {};
  if (state.settings.metaToken || state.settings.shopifyProxyUrl) return loadLive();
  if (!src.meta || src.meta === 'demo' || src.meta === 'none') return loadDemo();
  render();
});

$('#pull-now').addEventListener('click', startPull);

// Theme: per-viewer preference
function applyTheme(t) { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }
try { applyTheme(localStorage.getItem('serenity-theme')); } catch { /* ignore */ }
try { ui.boardScope = localStorage.getItem('serenity-board-scope') === 'all' ? 'all' : 'today'; } catch { /* ignore */ }
try { ui.calView = ['day', 'week', 'month'].includes(localStorage.getItem('serenity-cal-view')) ? localStorage.getItem('serenity-cal-view') : 'month'; } catch { /* ignore */ }
// The menu button: on a phone it slides the menu in; on a wide screen it hides or shows it (remembered)
const wide = () => matchMedia('(min-width: 901px)').matches;
function setNavHidden(hidden) {
  document.body.classList.toggle('nav-hidden', hidden);
  const shown = wide() ? !hidden : document.body.classList.contains('nav-open');
  $('#menu').setAttribute('aria-expanded', String(shown));
  $('#menu').setAttribute('aria-label', shown ? 'Hide the menu' : 'Show the menu');
}
function toggleNav() {
  if (!wide()) { document.body.classList.toggle('nav-open'); return setNavHidden(document.body.classList.contains('nav-hidden')); }
  const hidden = !document.body.classList.contains('nav-hidden');
  setNavHidden(hidden);
  try { localStorage.setItem('serenity-nav-hidden', hidden ? '1' : ''); } catch { /* ignore */ }
}
try { setNavHidden(localStorage.getItem('serenity-nav-hidden') === '1'); } catch { setNavHidden(false); }
$('#menu').addEventListener('click', toggleNav);
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === '\\') { e.preventDefault(); toggleNav(); } });
$('#scrim').addEventListener('click', () => document.body.classList.remove('nav-open'));
$('#theme').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'light';   // dark unless this viewer chose light
  const next = dark ? 'light' : 'dark';
  applyTheme(next);
  try { localStorage.setItem('serenity-theme', next); } catch { /* ignore */ }
  render();
});

// Game view: per-viewer preference, off unless this viewer switched it on. Seven styles:
// 1 hand-painted, 2 pastel windows, 4 and 7 the desktop look in Strawberry milk and Rose (shown as 3 and 4).
// Game view: the minimise button on a window's title bar folds it
$('#view').addEventListener('click', (e) => { const b = e.target.closest('[data-min]'); if (b) toggleWindow(b, ui.tab); });
const LOOKS = ['paper', 'pastel', 'desktop', 'desktop', 'desktop', 'desktop', 'desktop'];
function gameStyle() {
  try { const k = localStorage.getItem('serenity-style'); return /^[1247]$/.test(k || '') ? Number(k) : 1; } catch { return 1; }
}
function applyGame(on) {
  const el = document.documentElement, n = gameStyle();
  if (!on) { delete el.dataset.game; delete el.dataset.skin; return; }
  el.dataset.game = LOOKS[n - 1];
  if (n >= 3) el.dataset.skin = String(n - 2); else delete el.dataset.skin;
}
try { applyGame(localStorage.getItem('serenity-game') === 'on'); } catch { /* ignore */ }
$('#skins').addEventListener('click', (e) => {
  const b = e.target.closest('[data-skin]');
  if (!b) return;
  try { localStorage.setItem('serenity-style', b.dataset.skin); } catch { /* ignore */ }
  applyGame(true);
  render();
});
$('#game').addEventListener('click', () => {
  const on = !gameOn();
  applyGame(on);
  try { localStorage.setItem('serenity-game', on ? 'on' : ''); } catch { /* ignore */ }
  render();
});

document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === '\\') { e.preventDefault(); toggleNav(); } });
$('#scrim').addEventListener('click', () => document.body.classList.remove('nav-open'));
$('#theme').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme !== 'light';   // dark unless this viewer chose light
  const next = dark ? 'light' : 'dark';
  applyTheme(next);
  try { localStorage.setItem('serenity-theme', next); } catch { /* ignore */ }
  render();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && (ui.edit || ui.prompt)) { ui.edit = null; ui.prompt = null; render(); }
  if (e.key === 'Enter' && !e.shiftKey && e.target.id === 'ask-q') { e.preventDefault(); return planAction('ask', e.target); }
  if (e.key === 'Escape' && ui.askOpen && !ui.edit && !ui.prompt) { ui.askOpen = false; renderAsk(); $('.ask-fab')?.focus(); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[role="button"][data-pact]')) { e.preventDefault(); e.target.click(); }
  if (e.key === 'Enter' && e.target.id === 'comment-text') planAction('comment', $('[data-pact="comment"]'));
  if (e.key === 'Enter' && (e.target.id === 'login-email' || e.target.id === 'login-password')) planAction('login-pw', e.target);
  if (e.key === 'Enter' && e.target.id === 'new-password2') planAction('set-pw', e.target);
});

$('#setpw').addEventListener('click', () => { ui.setPw = true; ui.pwDone = false; ui.loginError = ''; render(); });
$('#signout').addEventListener('click', async () => { await signOut(); ui.loginSent = false; render(); });

// ------------------------------------------------------------------ boot
async function boot() {
  if (!viewFor(ui.tab)) ui.tab = 'today';
  try { await initPlan(render); } catch (e) { ui.error = `Planning data: ${e.message}`; }
  if (state.data) render();
  else if (state.settings.metaToken) { state.data = emptyData(); render(); loadLive(); }
  else loadDemo();
  Promise.all([autoLoadModel(), autoLoadConnector(), autoLoadMap()]).then(async (changed) => {
    if (changed.some(Boolean)) render();
    checkPull();
    onSharedPull(() => { syncSharedPull().then((c) => { if (c) render(); }); syncPullRequest(); });
    if (await syncSharedPull()) render();
    syncPullRequest();
  });
}
// Chart.js is a deferred classic script; wait for it before the first render
if (document.readyState === 'complete') boot(); else window.addEventListener('load', boot);
