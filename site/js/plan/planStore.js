// Planning records. Two modes:
// - Supabase (SUPABASE.url set): shared between the team, behind an email-link login.
//   The sales and ads numbers from the newest pull are shared there too (table pulls).
// - Local: saved in this browser and, when the dashboard runs from this computer's server,
//   in site/private/plan.json too. The file is the copy that lasts: some browsers clear
//   their storage every time they close.
// site/data/team-plan.json is the same data tracked in git: a laptop with no saved plan
// starts from it, and so does an empty Supabase project on the first sign-in.
import { SUPABASE } from '../core/config.js';
import { SEED_WALL, SEED_DATES, SEED_TEAM, TEAM_RENAMES, SEED_TASKS, SEED_TASKS_V2, SEED_TASKS_V3, SEED_TASKS_V4, RETIRED_SEED_TASKS, SEED_STRATEGY, DEFAULT_TARGETS, exampleData } from './planSeed.js';
import { WALL_STATUS_WAS } from './planner.js';
import { today, addDays } from '../core/util.js';

export const TABLES = ['items', 'launches', 'ideas', 'research', 'key_dates', 'strategy', 'targets', 'team', 'tasks', 'drafts', 'idea_wall', 'inquiries'];
const LOCAL_KEY = 'serenity-plan:v2';
const ME_KEY = 'serenity-me';
const SEEDED_KEY = 'serenity-seeded-tasks';
const WALL_SEEDED_KEY = 'serenity-seeded-wall';
const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';

export const plan = { mode: SUPABASE.url && SUPABASE.anonKey ? 'supabase' : 'local', ready: false, user: null, me: '', ...Object.fromEntries(TABLES.map((t) => [t, []])) };

let sb = null;
let onChange = () => {};
let onShared = () => {};
let teamPlan = null;   // site/data/team-plan.json, when the repo has one

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`);
const key = (table) => (table === 'team' ? 'email' : 'id');

// ------------------------------------------------------------------ local mode
function loadLocal() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null'); } catch { /* unavailable */ }
  for (const t of TABLES) plan[t] = saved?.[t] || [];
  if (!plan.team.length) plan.team = SEED_TEAM.map((m) => ({ ...m }));
  // The first build used placeholder names; swap them for the real team everywhere
  if (plan.team.some((m) => TEAM_RENAMES[m.name])) {
    const rename = (n) => TEAM_RENAMES[n] || n;
    plan.team = plan.team.map((m) => (TEAM_RENAMES[m.name] ? { ...m, name: rename(m.name), email: `${rename(m.name).toLowerCase()}@local` } : m));
    for (const t of TABLES) for (const r of plan[t]) if (r.owner && TEAM_RENAMES[r.owner]) r.owner = rename(r.owner);
  }
  for (const i of plan.idea_wall) if (WALL_STATUS_WAS[i.status]) i.status = WALL_STATUS_WAS[i.status];
  plan.tasks = plan.tasks.filter((t) => !(RETIRED_SEED_TASKS.includes(t.title) && t.status === 'To do' && t.created_at === t.updated_at));
  // Nobody is signed in until they pick their name on the login page
  let me = '';
  try { me = rename1(localStorage.getItem(ME_KEY) || ''); } catch { /* unavailable */ }
  plan.me = plan.team.some((m) => m.name === me) ? me : '';
}
const rename1 = (n) => TEAM_RENAMES[n] || n;

function saveLocal() {
  const savedAt = new Date().toISOString();
  let kept = true;
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ ...Object.fromEntries(TABLES.map((t) => [t, plan[t]])), savedAt }));
  } catch { kept = false; }
  saveDisk(savedAt);
  if (!kept && !disk) throw new Error('This browser would not save the change (storage is full or blocked). It will be lost on reload.');
}

// ------------------------------------------------------------------ the copy on disk
const DISK_FILE = 'private/plan.json', DISK_API = '/api/plan', TEAM_FILE = 'data/team-plan.json';
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { if (v) localStorage.setItem(k, v); } catch { /* ignore */ } };
let disk = false;   // true once this computer's server has answered

async function loadTeamPlan() {
  try {
    const res = await fetch(TEAM_FILE, { cache: 'no-store' });
    const file = res.ok ? await res.json() : null;
    if (file?.tables) teamPlan = file;
  } catch { /* the repo has none */ }
}

// On boot: take the file when it is newer than this browser's copy (or the browser has none)
async function loadDisk() {
  let file = null;
  try {
    const res = await fetch(DISK_FILE, { cache: 'no-store' });
    disk = res.ok || res.status === 404;
    if (res.ok) file = await res.json();
    if (disk && res.status === 404 && !/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) disk = false;   // a hosted copy has no server to save to
  } catch { /* no server; the team plan below may still apply */ }
  // A laptop that has never saved a plan starts from the one in the repo
  if (!file?.tables && !lsGet(LOCAL_KEY)) file = teamPlan;
  if (!file?.tables) return;
  let mine = null;
  try { mine = JSON.parse(lsGet(LOCAL_KEY) || 'null'); } catch { /* unreadable */ }
  if (mine?.savedAt && mine.savedAt >= (file.savedAt || '')) return;
  lsSet(LOCAL_KEY, JSON.stringify({ ...file.tables, savedAt: file.savedAt }));
  lsSet(SEEDED_KEY, file.seeded);
  lsSet(WALL_SEEDED_KEY, file.wallSeeded);
  if (!lsGet(ME_KEY)) lsSet(ME_KEY, file.me);
}

function saveDisk(savedAt = new Date().toISOString()) {
  if (!disk) return;
  const body = JSON.stringify({ savedAt, seeded: lsGet(SEEDED_KEY), wallSeeded: lsGet(WALL_SEEDED_KEY), me: plan.me || lsGet(ME_KEY),
    tables: Object.fromEntries(TABLES.map((t) => [t, plan[t]])) });
  // plan.unsaved shows a warning on every page until a save gets through again
  const failed = (bad) => { if (plan.unsaved !== bad) { plan.unsaved = bad; onChange(); } };
  fetch(DISK_API, { method: 'POST', headers: { 'X-Serenity': 'pull', 'Content-Type': 'application/json' }, body, keepalive: body.length < 60000 })
    .then((r) => r.json()).then((r) => failed(!r.ok)).catch(() => failed(true));
}

// Another tab of the dashboard may have saved since this one loaded. Start every write
// from the latest saved copy, so two open tabs never undo each other's changes.
function syncLocal() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null'); } catch { return; }
  if (saved) for (const t of TABLES) if (Array.isArray(saved[t])) plan[t] = saved[t];
}

// ------------------------------------------------------------------ supabase mode
async function fetchAll() {
  const res = await Promise.all(TABLES.map((t) => sb.from(t).select('*')));
  res.forEach((r, i) => {
    if (r.error) throw new Error(`${TABLES[i]}: ${r.error.message}`);
    plan[TABLES[i]] = r.data;
  });
  const email = plan.user?.email?.toLowerCase();
  plan.me = plan.team.find((t) => t.email === email)?.name || plan.user?.email || '';
}

// Supabase, first sign-in: every table that is still empty takes its rows from the plan in
// the repo. Parents first so the links resolve. People are not copied: the team table holds
// the emails that may sign in, and those are set in Supabase.
const IMPORT_ORDER = ['launches', 'research', 'ideas', 'items', 'key_dates', 'strategy', 'targets', 'tasks', 'drafts', 'idea_wall'];
export const importRows = (rows) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null && v !== '')));
async function importTeamPlan() {
  if (plan.mode !== 'supabase' || !teamPlan) return;
  for (const t of IMPORT_ORDER) {
    const rows = teamPlan.tables[t];
    if (!plan[t].length && Array.isArray(rows) && rows.length) await insertMany(t, importRows(rows));
  }
}

// Key dates, strategy sections and this month's + next month's targets, when empty
async function seedEmpty() {
  await importTeamPlan();
  const rows = [];
  if (!plan.key_dates.length) rows.push(['key_dates', SEED_DATES]);
  if (!plan.strategy.length) rows.push(['strategy', SEED_STRATEGY]);
  const m = today().slice(0, 7), next = addDays(`${m}-28`, 7).slice(0, 7);
  for (const month of [m, next]) {
    if (!plan.targets.some((t) => t.month === month)) rows.push(['targets', Object.entries(DEFAULT_TARGETS).map(([format, target]) => ({ month, format, target }))]);
  }
  // The notebook to-do list goes in once; after that the team owns it. The saved number
  // is the seed version, so a browser on an older list only gets what was added since.
  let seeded = 0;
  try { seeded = Number(localStorage.getItem(SEEDED_KEY)) || 0; } catch { /* unavailable */ }
  if (!plan.tasks.length && (plan.mode === 'supabase' || !seeded)) rows.push(['tasks', SEED_TASKS]);
  else if (plan.mode === 'local' && seeded >= 1 && seeded < 4) {
    const add = [...(seeded === 1 ? SEED_TASKS_V2 : []), ...(seeded < 3 ? SEED_TASKS_V3 : []), ...SEED_TASKS_V4];
    rows.push(['tasks', add.filter((t) => !plan.tasks.some((x) => x.title === t.title))]);
  }
  try { localStorage.setItem(SEEDED_KEY, '4'); } catch { /* ignore */ }
  // Each seeded idea goes on the wall once; after that it is the team's to edit or delete
  let wallSeeded = 0;
  try { wallSeeded = Number(localStorage.getItem(WALL_SEEDED_KEY)) || 0; } catch { /* unavailable */ }
  // Ideas the team already had (and may have deleted) are not put back by a new browser
  if (plan.mode === 'supabase' && teamPlan) wallSeeded = Math.max(wallSeeded, Number(teamPlan.wallSeeded) || 0);
  const newIdeas = SEED_WALL.filter((i) => i.v > wallSeeded && !plan.idea_wall.some((x) => x.title === i.title))
    .map(({ v, ...i }) => i);
  if (newIdeas.length) rows.push(['idea_wall', newIdeas]);
  try { localStorage.setItem(WALL_SEEDED_KEY, String(Math.max(4, ...SEED_WALL.map((i) => i.v)))); } catch { /* ignore */ }
  for (const [table, list] of rows) await insertMany(table, list.map((r) => ({ ...r })));
}

// Called once on boot. `changed` re-renders the app when another teammate edits something.
export async function initPlan(changed) {
  onChange = changed || onChange;
  await loadTeamPlan();
  if (plan.mode === 'local') {
    await loadDisk();
    loadLocal();
    await seedEmpty();
    saveDisk();
    // A change saved in another tab shows here straight away
    window.addEventListener('storage', (e) => { if (e.key === LOCAL_KEY) { syncLocal(); onChange(); } });
    plan.ready = true;
    return;
  }
  const { createClient } = await import(SUPABASE_JS);
  // Implicit flow: a sign-in link works in any browser or on a phone, not only the one that
  // asked for it (PKCE links failed with "invalid or expired" when opened elsewhere).
  sb = createClient(SUPABASE.url, SUPABASE.anonKey, { auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true } });
  const { data } = await sb.auth.getSession();
  plan.user = data.session?.user || null;
  sb.auth.onAuthStateChange((_e, session) => {
    const was = plan.user?.id;
    plan.user = session?.user || null;
    if (plan.user?.id === was) return;
    // Signed in on this page (email + password: no reload). Load everything, listen for the
    // team's changes and fetch the shared numbers, the same as a page opened signed in.
    // Not inside this callback: supabase-js is still holding its sign-in lock here.
    setTimeout(() => (plan.user ? startSession().catch((e) => { plan.authError = e.message; }).then(() => { onChange(); onShared(); }) : (stopSession(), onChange())), 0);
  });
  // A refused Google sign-in comes back with ?error_description=... (e.g. not on the team)
  const back = new URLSearchParams(location.search + '&' + location.hash.slice(1));
  if (back.get('error_description')) plan.authError = /signup|not allowed/i.test(back.get('error_description')) ? NOT_ON_TEAM : back.get('error_description');
  // Drop the ?code= (or error) left by the login link
  if (/[?&#](code|error)=/.test(location.search + location.hash)) history.replaceState(null, '', location.pathname);
  if (plan.user) await startSession();
  plan.ready = true;
}

// Everything a signed-in page needs: the team's records and live updates from the others
let channel = null;
async function startSession() {
  await fetchAll();
  await seedEmpty();
  if (channel) return;
  channel = sb.channel('plan').on('postgres_changes', { event: '*', schema: 'public' }, (p) => (p.table === 'pulls' ? onShared() : refreshPlan().then(() => onChange())));
  channel.subscribe();
}
function stopSession() {
  if (channel) sb.removeChannel(channel);
  channel = null;
}

export async function refreshPlan() {
  if (plan.mode === 'supabase' && plan.user) await fetchAll();
}

const NOT_ON_TEAM = 'That email is not on the team. Ask the team owner to add it in Supabase.';

// Google sign-in (Supabase → Authentication → Providers → Google). Only people already
// invited can get in: sign-ups are off, so an unknown Google account is turned away.
export async function signInWithGoogle() {
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
  if (error) throw new Error(error.message);
}

// Email + password: no email is sent, so the 2-emails-an-hour limit doesn't apply
export async function signInWithPassword(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(/invalid login/i.test(error.message) ? 'Wrong email or password. No password yet? Use "Email me a link", then set one under Password.' : error.message);
}

// Set or change the signed-in person's own password
export async function setPassword(password) {
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw new Error(error.message);
}

export async function signIn(email) {
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname } });
  if (error) throw new Error(error.message.includes('Signups not allowed') ? NOT_ON_TEAM : error.message);
}

export async function signOut() {
  if (plan.mode === 'local') return setMe('');
  await sb.auth.signOut();
  for (const t of TABLES) plan[t] = [];
}

// Local mode: who is signed in on this browser ('' signs out)
export function setMe(name) {
  plan.me = name;
  try { if (name) localStorage.setItem(ME_KEY, name); else localStorage.removeItem(ME_KEY); } catch { /* ignore */ }
  if (name) saveDisk();
}

// ------------------------------------------------------------------ writes
function prepare(table, row) {
  const k = key(table);
  const rec = { ...row };
  if (!rec[k]) rec[k] = newId();
  for (const f of Object.keys(rec)) if (rec[f] === '') rec[f] = null;
  if (table === 'team') rec.email = String(rec.email || '').trim().toLowerCase();
  if (plan.mode === 'local') {
    const now = new Date().toISOString();
    rec.created_at = rec.created_at || now;
    rec.updated_at = now;
  }
  return rec;
}

function upsertLocal(table, rec) {
  const k = key(table), list = plan[table], i = list.findIndex((r) => r[k] === rec[k]);
  if (i >= 0) list[i] = rec; else list.push(rec);
}

export async function saveRecord(table, row) {
  if (plan.mode === 'local') syncLocal();
  const rec = prepare(table, row);
  if (plan.mode === 'supabase') {
    const { data, error } = await sb.from(table).upsert(rec).select().single();
    if (error) throw new Error(error.message);
    Object.assign(rec, data);
  }
  upsertLocal(table, rec);
  if (plan.mode === 'local') saveLocal();
  return rec;
}

export async function insertMany(table, rows) {
  const recs = rows.map((r) => prepare(table, r));
  if (plan.mode === 'supabase') {
    const { data, error } = await sb.from(table).upsert(recs, { defaultToNull: false }).select();
    if (error) throw new Error(`${table}: ${error.message}`);
    data.forEach((r) => upsertLocal(table, r));
  } else {
    syncLocal();
    recs.forEach((r) => upsertLocal(table, r));
    saveLocal();
  }
}

export async function deleteRecord(table, id) {
  const k = key(table);
  if (plan.mode === 'local') syncLocal();
  if (plan.mode === 'supabase') {
    const { error } = await sb.from(table).delete().eq(k, id);
    if (error) throw new Error(error.message);
  }
  plan[table] = plan[table].filter((r) => r[k] !== id);
  // Mirror the database's on delete set null
  const unlink = (t, f) => plan[t].forEach((r) => { if (r[f] === id) r[f] = null; });
  if (table === 'launches') unlink('items', 'launch_id');
  if (table === 'ideas') unlink('items', 'idea_id');
  if (table === 'research') unlink('ideas', 'source_id');
  if (plan.mode === 'local') saveLocal();
}

// ------------------------------------------------------------------ shared numbers
// The newest data pull, shared so every laptop shows the same sales and ads numbers.
// Two rows in public.pulls: 'connector' (what the dashboard reads) and 'store' (the saved
// history, so the next pull on any laptop only asks for the days since this one).
const sharing = () => plan.mode === 'supabase' && !!plan.user;

export function onSharedPull(fn) { onShared = fn; }

export async function sharedPullInfo() {
  if (!sharing()) return null;
  const { data, error } = await sb.from('pulls').select('pulled_at, pulled_by').eq('key', 'connector').maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function getSharedPull() {
  if (!sharing()) return {};
  const { data, error } = await sb.from('pulls').select('key, data').in('key', ['connector', 'store']);
  if (error) throw new Error(error.message);
  return Object.fromEntries(data.map((r) => [r.key, r.data]));
}

export async function putSharedPull(connector, store) {
  if (!sharing()) return;
  const row = (k, data) => ({ key: k, data, pulled_at: connector.pulledAt, pulled_by: plan.me || null });
  const { error } = await sb.from('pulls').upsert([row('connector', connector), ...(store ? [row('store', store)] : [])]);
  if (error) throw new Error(error.message);
}

// A request for fresh numbers (key 'request'), so Pull data works from the hosted copy:
// see pullRequest.js. Any signed-in page may ask; a computer that can pull takes it.
const requestRow = (data) => ({ key: 'request', data, pulled_at: data.requestedAt || data.startedAt || new Date().toISOString(), pulled_by: data.requestedBy || data.by || null });

export async function getPullRequest() {
  if (!sharing()) return null;
  const { data, error } = await sb.from('pulls').select('data').eq('key', 'request').maybeSingle();
  if (error) throw new Error(error.message);
  return data?.data || null;
}

export async function putPullRequest(data) {
  if (!sharing()) return;
  const { error } = await sb.from('pulls').upsert(requestRow(data));
  if (error) throw new Error(/pulls_key_check|check constraint/.test(error.message) ? 'The team database needs one update before a pull can be asked for from here: run supabase/schema.sql again in Supabase (SQL Editor).' : error.message);
}

// Take a waiting request. Only one computer gets it: the update only matches while the
// request is still waiting, so a second computer's attempt changes nothing.
export async function claimPullRequest(data) {
  if (!sharing()) return false;
  const { data: rows, error } = await sb.from('pulls').update({ data }).eq('key', 'request').eq('data->>status', 'waiting').select('key');
  if (error) throw new Error(error.message);
  return rows.length > 0;
}

// ------------------------------------------------------------------ example data
export async function loadExamples() {
  const ex = exampleData(today(), newId);
  // Parents first so the foreign keys resolve
  for (const t of ['launches', 'research', 'ideas', 'items']) await insertMany(t, ex[t]);
}

export async function removeExamples() {
  if (plan.mode === 'local') syncLocal();
  for (const t of ['items', 'ideas', 'research', 'launches']) {
    const ids = plan[t].filter((r) => r.example).map((r) => r.id);
    if (!ids.length) continue;
    if (plan.mode === 'supabase') {
      const { error } = await sb.from(t).delete().in('id', ids);
      if (error) throw new Error(`${t}: ${error.message}`);
    }
    plan[t] = plan[t].filter((r) => !r.example);
  }
  for (const i of plan.ideas) if (!plan.research.some((r) => r.id === i.source_id)) i.source_id = null;
  if (plan.mode === 'local') saveLocal();
}
