// Browser-only persistence. Nothing here is ever sent anywhere except the API
// you configure (Meta Graph API / your own Shopify proxy).
import { DEFAULT_COSTS, DEFAULT_TARGETS, DEFAULT_SETTINGS, DEFAULT_NAMING } from './config.js';

const KEY = 'serenity-refresh-dashboard:v1';

const clone = (o) => JSON.parse(JSON.stringify(o));

function blank() {
  return {
    settings: clone(DEFAULT_SETTINGS),
    costs: clone(DEFAULT_COSTS),
    targets: clone(DEFAULT_TARGETS),
    naming: clone(DEFAULT_NAMING),
    experiments: [],
    overrides: {},          // manual per-day inputs (Daily profit sheet), keyed by date
    history: null,          // monthly history imported from the financial model
    email: null,            // Klaviyo flow and campaign reports (connector snapshot)
    data: null,             // last loaded dataset (see sources/*.js for shape)
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    const saved = JSON.parse(raw);
    const b = blank();
    return {
      ...b,
      ...saved,
      settings: { ...b.settings, ...saved.settings },
      costs: { ...b.costs, ...saved.costs },
      targets: { ...b.targets, ...saved.targets },
      naming: { ...b.naming, ...saved.naming },
    };
  } catch {
    return blank();
  }
}

export const state = load();

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    // Quota exceeded is usually the cached dataset; drop it and keep settings.
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...state, data: null }));
    } catch { /* storage unavailable (private window) — app still works for this session */ }
  }
}

export function exportConfig() {
  const { settings, ...rest } = state;
  // Never export the access tokens
  const safe = { ...settings, metaToken: '', shopifyProxyKey: '' };
  return JSON.stringify({ ...rest, data: null, email: null, settings: safe }, null, 2);
}

export function importConfig(json) {
  const obj = JSON.parse(json);
  const b = blank();
  for (const k of ['costs', 'targets', 'naming']) {         // fill gaps from an older file with the defaults
    if (obj[k] && typeof obj[k] === 'object') state[k] = { ...b[k], ...obj[k] };
  }
  for (const k of ['experiments', 'history', 'overrides']) {
    if (obj[k] !== undefined) state[k] = obj[k];
  }
  if (obj.settings) {
    const rest = { ...obj.settings };
    delete rest.metaToken;          // tokens are never imported
    delete rest.shopifyProxyKey;
    Object.assign(state.settings, rest);
  }
  save();
}
