// Shopify data. The Admin API blocks browser (CORS) calls, so there are two routes:
//  1. CSV exports from Shopify admin (no setup): Analytics > Reports > "Sales over time"
//     and "Sessions over time" (group by day), or Orders > Export.
//  2. Your own proxy (worker/ on Cloudflare Workers, free tier) which
//     keeps the Admin token server-side and returns daily totals.
import { parseCSV, pickCol, toNum, parseAnyDate } from '../core/util.js';

export const emptyDay = (date) => ({
  date, orders: 0, gross: 0, discounts: 0, returns: 0, net: 0, shipping: 0, taxes: 0, total: 0,
  sessions: 0, newCustomers: 0, returningCustomers: 0,
});

// Merge rows by date; later sources fill fields that are still zero (e.g. sessions)
export function mergeDaily(existing = [], incoming = []) {
  const map = new Map(existing.map((d) => [d.date, { ...d }]));
  for (const row of incoming) {
    const cur = map.get(row.date) || emptyDay(row.date);
    for (const [k, v] of Object.entries(row)) {
      if (k === 'date') continue;
      if (v || !cur[k]) cur[k] = v;
    }
    map.set(row.date, cur);
  }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// Detects which Shopify export a CSV is and converts it to daily rows.
export function parseShopifyCSV(text) {
  const rows = parseCSV(text);
  if (!rows.length) throw new Error('CSV is empty');
  const H = Object.keys(rows[0]);

  // Orders export: one row per line item, "Name" = order number
  const nameCol = pickCol(H, ['Name']);
  const createdCol = pickCol(H, ['Created at']);
  if (nameCol && createdCol && pickCol(H, ['Financial Status'])) {
    return { kind: 'orders export', daily: fromOrdersExport(rows, H) };
  }

  const dayCol = pickCol(H, ['Day', 'Date', 'day', 'Hour', 'Week', 'Month']);
  if (!dayCol) throw new Error('Could not find a Day/Date column. Export the report grouped by day.');
  const col = {
    orders: pickCol(H, ['Orders', 'Total orders']),
    gross: pickCol(H, ['Gross sales']),
    discounts: pickCol(H, ['Discounts']),
    returns: pickCol(H, ['Returns', 'Sales reversals']),
    net: pickCol(H, ['Net sales']),
    shipping: pickCol(H, ['Shipping charges', 'Shipping']),
    taxes: pickCol(H, ['Taxes']),
    total: pickCol(H, ['Total sales']),
    sessions: pickCol(H, ['Sessions', 'Online store sessions', 'Online store visits']),
    newCustomers: pickCol(H, ['New customers', 'First-time customers']),
    returningCustomers: pickCol(H, ['Returning customers']),
  };
  const daily = [];
  for (const r of rows) {
    const date = parseAnyDate(r[dayCol]);
    if (!date) continue;
    const d = emptyDay(date);
    for (const [k, c] of Object.entries(col)) if (c) d[k] = toNum(r[c]);
    // Shopify shows discounts/returns as negatives; store as negatives consistently
    if (d.discounts > 0) d.discounts = -d.discounts;
    if (d.returns > 0) d.returns = -d.returns;
    if (!col.net && col.gross) d.net = d.gross + d.discounts + d.returns;
    if (!col.total && (d.net || d.shipping)) d.total = d.net + d.shipping + d.taxes;
    daily.push(d);
  }
  const kind = col.gross || col.net || col.total ? 'sales over time' : col.sessions ? 'sessions over time' : 'unknown';
  if (kind === 'unknown') throw new Error('Recognised a date column but no sales or sessions columns.');
  return { kind, daily };
}

function fromOrdersExport(rows, H) {
  const c = {
    name: pickCol(H, ['Name']), created: pickCol(H, ['Created at']), status: pickCol(H, ['Financial Status']),
    subtotal: pickCol(H, ['Subtotal']), shipping: pickCol(H, ['Shipping']), taxes: pickCol(H, ['Taxes']),
    total: pickCol(H, ['Total']), discount: pickCol(H, ['Discount Amount']), refunded: pickCol(H, ['Refunded Amount']),
  };
  const seen = new Set();
  const byDay = new Map();
  for (const r of rows) {
    const id = r[c.name];
    if (!id || seen.has(id) || !r[c.created]) continue; // only the first line of each order carries totals
    seen.add(id);
    if (/voided/i.test(r[c.status] || '')) continue;
    const date = parseAnyDate(r[c.created]);
    const d = byDay.get(date) || emptyDay(date);
    const subtotal = toNum(r[c.subtotal]);
    const disc = toNum(r[c.discount]);
    const refund = c.refunded ? toNum(r[c.refunded]) : 0;
    d.orders += 1;
    d.gross += subtotal + disc;
    d.discounts -= disc;
    d.returns -= refund;
    d.net += subtotal - refund;
    d.shipping += toNum(r[c.shipping]);
    d.taxes += toNum(r[c.taxes]);
    d.total += toNum(r[c.total]) - refund;
    byDay.set(date, d);
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export async function fetchShopifyProxy(settings, range) {
  const url = new URL(settings.shopifyProxyUrl);
  url.searchParams.set('since', range.since);
  url.searchParams.set('until', range.until);
  const res = await fetch(url, { headers: { 'X-Dashboard-Key': settings.shopifyProxyKey } });
  if (!res.ok) throw new Error(`Shopify proxy: HTTP ${res.status} ${await res.text()}`);
  const body = await res.json();
  return body.daily || [];
}
