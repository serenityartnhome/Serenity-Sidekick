// Formatting, dates, CSV parsing and small stats helpers.

const nf0 = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const safeDiv = (a, b) => (b ? a / b : 0);

export function money(v, dp = 0) {
  if (!isNum(v)) return '—';
  const s = dp ? nf2.format(Math.abs(v)) : nf0.format(Math.abs(v));
  return (v < 0 ? '-$' : '$') + s;
}
export const num = (v, dp = 0) => (isNum(v) ? (dp ? v.toFixed(dp) : nf0.format(v)) : '—');
export const pct = (v, dp = 1) => (isNum(v) ? (v * 100).toFixed(dp) + '%' : '—');
// MER with spend but no sales is Infinity: over any benchmark, shown as 'no sales'
export const merPct = (v, dp = 1) => (v === Infinity ? 'no sales' : pct(v, dp));
export const mult = (v, dp = 2) => (isNum(v) && v > 0 ? v.toFixed(dp) + '×' : '—');

// Only http(s) links may be clicked: blocks javascript: and data: links typed into a record
export const safeUrl = (u) => (/^https?:\/\//i.test(String(u || '').trim()) ? String(u).trim() : '');

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---- dates (local time, YYYY-MM-DD) ----
export function ymd(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return ymd(new Date(y, m - 1, d + n));
}
export const today = () => ymd(new Date());
// Window of n days ending today (inclusive), as Refresh System windows "including today"
export function windowDays(n, end = today()) {
  return { since: addDays(end, -(n - 1)), until: end };
}
export function parseAnyDate(s) {
  if (!s) return null;
  s = String(s).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); // AU format d/m/yyyy
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(s);
  return isNaN(d) ? null : ymd(d);
}

// ---- CSV ----
export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', inQ = false;
  text = text.replace(/^\uFEFF/, '');   // byte order mark from Excel exports
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const clean = rows.filter((r) => r.some((x) => x.trim() !== ''));
  if (!clean.length) return [];
  const head = clean[0].map((h) => h.trim());
  return clean.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

// Find the first header matching any alias (case-insensitive, prefix match allowed).
export function pickCol(headers, aliases) {
  const low = headers.map((h) => h.toLowerCase());
  for (const a of aliases) {
    const i = low.indexOf(a.toLowerCase());
    if (i >= 0) return headers[i];
  }
  for (const a of aliases) {
    const i = low.findIndex((h) => h.startsWith(a.toLowerCase()));
    if (i >= 0) return headers[i];
  }
  return null;
}
export function toNum(v) {
  if (v == null || v === '') return 0;
  const n = parseFloat(String(v).replace(/[$,%\s]/g, '').replace(/^\((.*)\)$/, '-$1'));
  return Number.isFinite(n) ? n : 0;
}

// ---- stats ----
export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + (f(x) || 0), 0);
export function median(arr) {
  const a = arr.filter(isNum).sort((x, y) => x - y);
  if (!a.length) return 0;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
export function rolling(values, n, fn) {
  return values.map((_, i) => (i + 1 < n ? null : fn(values.slice(i - n + 1, i + 1))));
}
