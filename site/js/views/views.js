// Tab renderers: (model, state) -> HTML string, plus a mount() for charts.
import { money, pct, merPct, mult, num, esc, safeUrl, safeDiv, sum, today, addDays } from '../core/util.js';
import { ATTRACT_BENCHMARKS, FUNNEL_RULES, MARVEL_MATRIX } from '../core/config.js';
import { parseName, MARVEL } from '../core/engine.js';
import { MODELS } from '../core/attribution.js';
import * as charts from '../core/charts.js';
import { withOverrides, FIELDS, isSet } from '../core/overrides.js';

const kpi = (label, value, sub = '', cls = '') =>
  `<div class="kpi"><div class="label">${label}</div><div class="value ${cls}">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
const badge = (text, tone = 'muted') => `<span class="badge ${tone}">${esc(text)}</span>`;
const BAND_DOT = { good: 'green', mid: 'amber', bad: 'bad' };
const bandDot = (b) => `<span class="dot ${BAND_DOT[b] || ''}"></span>`;
const cppCell = (m, band, days) =>
  `${bandDot(band)}${m.cpp != null ? money(m.cpp) : '<span class="muted">no purchase</span>'}<div class="small muted">${days}d · ${money(m.spend)} spent</div>`;
const freqText = (m) => (m.frequency ? `${m.approxFrequency ? '≈' : ''}${m.frequency.toFixed(2)}` : '—');
const idealMerLine = (g) => `Ideal MER = 100% − (VC ${pct(g.vcPct)} + GST ${pct(g.gstPct)} + profit ${pct(g.profitPct, 0)}) = <b>${pct(g.formulaMer)}</b>`;
// Reference sections start folded so each page opens on what needs a decision
const FOLDED = [/^Monthly history/, /^Why are variable costs/, /^New experiment/, /^Experiment log/, /^Does more spend/, /^Meta on-site funnel/, /^Attribution model: /,
  /^How long buyers/, /^Orders started/, /^Shopify/, /^Traffic quality/, /^Devices/, /^Top products/, /^Ad set summary/, /^Good and bad lines/, /^Placements/, /^Age and gender/,
  /^Meta.s recommendations/, /^By /, /^Top creatives/, /^Bottom creatives/, /^Campaigns$/, /^Meta Ads \(live\)/, /^Imports/];
const card = (title, body, right = '') => {
  const plain = title.replace(/<[^>]*>/g, '');
  const side = right ? `<div class="small muted">${right}</div>` : '';
  if (FOLDED.some((re) => re.test(plain))) return `<details class="card fold" data-fold="${esc(plain)}"><summary><h3>${title}</h3>${side}</summary>${body}</details>`;
  return `<section class="card"><header><h3>${title}</h3>${side}</header>${body}</section>`;
};
const empty = (msg) => `<div class="empty">${msg}</div>`;

function benchRow(label, value, min, max, scaleMax = 0.8) {
  const pos = (v) => `${Math.max(0, Math.min(100, (v / scaleMax) * 100))}%`;
  const ok = value >= min - 1e-9 && value <= max + 1e-9;
  const tone = label.startsWith('Profit') ? (value >= min ? 'c-good' : 'c-bad') : ok ? 'c-good' : value > max ? 'c-bad' : 'c-warn';
  return `<div class="bench-row"><div>${label}</div>
    <div class="bar"><div class="band" style="left:${pos(min)};width:calc(${pos(max)} - ${pos(min)} + 2px)"></div><div class="mark" style="left:${pos(Math.max(0, value))}"></div></div>
    <div class="num ${tone}"><b>${pct(value)}</b></div><div class="small muted num">${min === max ? pct(min, 0) : `${pct(min, 0)}–${pct(max, 0)}`}</div></div>`;
}

const rate = (n, d) => (d ? pct(n / d, 1) : '—');

function insightsCard(M) {
  const list = M.insights || [];
  if (!list.length) return '';
  const item = (i) => `<div class="insight ${i.tone}"><div class="small muted">${esc(i.area)}</div><b>${esc(i.title)}</b><div class="small">${esc(i.detail)}</div></div>`;
  const top = list.filter((i) => i.priority <= 2), rest = list.filter((i) => i.priority > 2);
  return card('Insights', `${top.map(item).join('')}${rest.length ? `<details><summary>${rest.length} more</summary>${rest.map(item).join('')}</details>` : ''}`,
    'from attribution, traffic, Meta breakdowns, products and email');
}

// ============================================================ HOME (Dashboard)
// Headline numbers for the range, each with a daily trend line and the change against the
// same number of days just before it (M.prev, computed in app.js).

// Smooth area sparkline as inline SVG; gaps (null) are drawn as 0
function sparkline(values) {
  const v = values.map((x) => (Number.isFinite(x) ? x : 0));
  if (v.length < 2) return '<div class="spark"></div>';
  const w = 300, h = 70, pad = 6, lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = v.map((x, i) => [(i / (v.length - 1)) * w, pad + (1 - (x - lo) / span) * (h - pad * 2)]);
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], mx = (x0 + x1) / 2;
    d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
  }
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
    <path class="area" d="${d} L${w},${h} L0,${h} Z"/><path class="line" d="${d}"/></svg>`;
}

// lowerIsBetter flips the colour, so rising costs show red
function change(cur, prev, lowerIsBetter = false) {
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || !prev) return '<div class="chg muted">No previous period to compare</div>';
  const r = (cur - prev) / Math.abs(prev);
  if (Math.abs(r) < 0.0005) return '<div class="chg muted">No change vs previous period</div>';
  const up = r > 0, good = up !== lowerIsBetter;
  return `<div class="chg ${good ? 'c-good' : 'c-bad'}"><span class="arrow">${up ? '↗' : '↘'}</span> ${pct(Math.abs(r), 2)} ${up ? 'increase' : 'decrease'} vs previous period</div>`;
}

const homeCard = (label, value, cur, prev, series, lowerIsBetter) =>
  `<section class="card hk"><div class="label">${label}</div><div class="value">${value}</div>${change(cur, prev, lowerIsBetter)}${sparkline(series)}</section>`;

// Same per-day inputs and cost lines as the Daily profit sheet, so the two tabs agree
function headline(r) {
  return {
    revenue: r.revenue, orders: r.orders, sessions: r.sessions, rpv: r.rpv ?? NaN, cr: r.cr ?? NaN, aov: r.aov ?? NaN,
    mer: r.mer ?? NaN, spend: r.spend, cpv: r.cpv ?? NaN, vcPct: r.vcr ?? NaN, vc: r.vc,
    profitPct: r.profitPct ?? NaN, profit: r.profit,
  };
}

function integrationsCard(state) {
  const src = state.data?.source || {};
  const label = { api: 'Connected (token)', proxy: 'Connected (proxy)', connector: 'Connected', csv: 'CSV import', demo: 'Demo data', none: 'Not connected' };
  const row = (name, ok, text) => `<div class="integ"><span class="dot ${ok ? 'green' : 'bad'}"></span><b>${name}</b><span class="small muted">${esc(text)}</span></div>`;
  const live = (v) => v && v !== 'demo' && v !== 'none';
  const saved = state.data?.saved;
  const since = saved?.since ? new Date(saved.since + 'T00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  return `<section class="card hk integ-card"><div class="label">Integrations</div>
    ${row('Shopify', live(src.shopify), label[src.shopify || 'none'])}
    ${row('Meta', live(src.meta), label[src.meta || 'none'])}
    ${row('Klaviyo', !!state.email, state.email ? 'Connected' : 'Not connected')}
    ${row('Financial model', !!state.history, state.history ? 'Loaded' : 'Not loaded')}
    <div class="small muted" style="margin-top:auto">${since ? `${saved.days} days saved since ${esc(since)}. Pull data only fetches what is new.` : 'Press Pull data at the top for newer numbers.'}</div></section>`;
}

export function home(M, state) {
  const P = M.prev, span = profitDays(state), costs = state.costs, fixedPerDay = fixedPerDayOf(costs);
  const days = span(M.range);
  const a = headline(profitRow(days, costs, fixedPerDay)), b = P ? headline(profitRow(span(P.range), costs, fixedPerDay)) : {};
  const d = days.map((x) => profitRow([x], costs, fixedPerDay));
  const s = (f) => d.map(f);
  const ratio = (n, k) => (r) => (r[k] ? r[n] / r[k] : null);
  const fmtDay = (iso) => { const [, m, day] = iso.split('-'); return `${day}/${m}`; };
  const when = state.data?.loadedAt ? new Date(state.data.loadedAt).toLocaleString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

  return `
  <div class="home-head">
    <div><h2 class="serif home-title">Dashboard</h2><div class="small muted">Last updated ${esc(when)}</div></div>
    <div class="small muted num">${M.days} days: ${fmtDay(M.range.since)} – ${fmtDay(M.range.until)}${P ? `<br>Compare to (${P.days} days): ${fmtDay(P.range.since)} – ${fmtDay(P.range.until)}` : ''}</div>
  </div>
  <div class="home-grid">
    ${homeCard('Revenue', money(a.revenue, 2), a.revenue, b.revenue, s((r) => r.revenue))}
    ${homeCard('Orders', num(a.orders), a.orders, b.orders, s((r) => r.orders))}
    ${integrationsCard(state)}
    ${homeCard('Revenue Per Visit', money(a.rpv, 2), a.rpv, b.rpv, s(ratio('revenue', 'sessions')))}
    ${homeCard('Store Sessions', num(a.sessions), a.sessions, b.sessions, s((r) => r.sessions))}
    ${homeCard('Conversion Rate', pct(a.cr, 2), a.cr, b.cr, s((r) => r.cr))}
    ${homeCard('Average Order Value', money(a.aov, 2), a.aov, b.aov, s((r) => r.aov))}
    ${homeCard(`Media Spend (and MER %) <span class="muted">· ${money(a.spend)}</span>`, pct(a.mer, 2), a.mer, b.mer, s((r) => r.mer), true)}
    ${homeCard('Cost Per Visit', money(a.cpv, 2), a.cpv, b.cpv, s(ratio('spend', 'sessions')), true)}
    ${homeCard(`Variable Costs (and VCR %) <span class="muted">· ${money(a.vc)}</span>`, pct(a.vcPct, 2), a.vcPct, b.vcPct, s((r) => r.vcr), true)}
    ${homeCard('Profit (Profit %)', pct(a.profitPct, 2), a.profitPct, b.profitPct, s((r) => r.profitPct))}
    ${homeCard('Profit (Profit $)', money(a.profit, 2), a.profit, b.profit, s((r) => r.profit))}
  </div>
  <p class="small muted section">Revenue is Shopify total sales. Media spend is Meta. Profit is before overheads: revenue minus variable costs, GST and ad spend, using the costs on the Costs tab. Change the period with the date range at the top.</p>`;
}

// ============================================================ DAILY PROFIT
// The daily profit sheet: metrics down the left, the period total and the previous period's
// total, then one column per day. Costs come from the Costs tab, so every cost line is an
// estimate built from per-order and %-of-sales settings, not invoices.

function profitRow(days, costs, fixedPerDay) {
  const t = { revenue: 0, net: 0, tax: 0, orders: 0, newOrders: 0, items: 0, itemDays: 0, sessions: 0, meta: 0, google: 0, other: 0, product: 0, shipping: 0 };
  for (const { s, m, o = {} } of days) {
    const revenue = s.total || (s.net || 0) + (s.shipping || 0), orders = s.orders || 0;
    t.revenue += revenue; t.net += s.net || 0; t.orders += orders;
    t.tax += isSet(o, 'exTax') ? revenue - o.exTax : Math.max(s.taxes || 0, revenue * (costs.gstPct || 0));
    t.newOrders += s.newCustomers || 0; t.sessions += s.sessions || 0; t.meta += m.spend || 0;
    if (isSet(o, 'items')) { t.items += o.items; t.itemDays++; }
    t.google += isSet(o, 'google') ? o.google : 0;
    t.other += isSet(o, 'other') ? o.other : 0;
    t.product += isSet(o, 'product') ? o.product : (s.net || 0) * costs.cogsPct;
    t.shipping += isSet(o, 'shipping') ? o.shipping : orders * costs.shippingPerOrder;
  }
  const spend = t.meta + t.google + t.other;
  const pickPack = t.orders * (costs.otherPerOrder || 0), packaging = t.orders * costs.packagingPerOrder;
  const txn = t.orders * costs.paymentFixed, merchant = t.revenue * costs.paymentPct;
  const vc = t.product + t.shipping + pickPack + packaging + txn + merchant + t.net * (costs.returnsPct || 0);
  const fixed = fixedPerDay * days.length;
  const profit = t.revenue - t.tax - spend - vc;
  return {
    ...t, spend, items: t.itemDays ? t.items : null, exTax: t.revenue - t.tax, taxPct: t.revenue ? t.tax / t.revenue : null,
    cr: t.sessions ? t.orders / t.sessions : null, newPct: t.orders ? t.newOrders / t.orders : null,
    ipo: t.itemDays && t.orders ? t.items / t.orders : null,
    aov: t.orders ? t.revenue / t.orders : null, cpv: t.sessions ? spend / t.sessions : null,
    rpv: t.sessions ? t.revenue / t.sessions : null, cpp: t.orders ? spend / t.orders : null,
    mer: t.revenue ? spend / t.revenue : null,
    pickPack, packaging, txn, merchant, vc, vcr: t.revenue ? vc / t.revenue : null,
    fixed, profit, profitPct: t.revenue ? profit / t.revenue : null,
    netProfit: profit - fixed, netPct: t.revenue ? (profit - fixed) / t.revenue : null,
    roas: spend ? t.revenue / spend : null,
  };
}

// Day inputs for a date range: pulled Shopify / Meta rows with manual overrides applied
function profitDays(state) {
  const data = withOverrides(state.data || {}, state.overrides) || {};
  const shopBy = new Map((data.shopifyDaily || []).map((d) => [d.date, d]));
  const metaBy = new Map((data.metaDaily || []).map((d) => [d.date, d]));
  const ov = state.overrides || {};
  return (r) => { const out = []; for (let d = r.since; d <= r.until; d = addDays(d, 1)) out.push({ date: d, s: shopBy.get(d) || {}, m: metaBy.get(d) || {}, o: ov[d] }); return out; };
}
const fixedPerDayOf = (costs) => sum(costs.fixed || [], (x) => +x.amount) * 12 / 365;

// Side panel: automated value next to an optional override for one day
function dayEditor(state, date) {
  const raw = state.data || {};
  const s = (raw.shopifyDaily || []).find((d) => d.date === date) || {};
  const m = (raw.metaDaily || []).find((d) => d.date === date) || {};
  const o = state.overrides?.[date] || {};
  const r = profitRow([{ s, m, o: {} }], state.costs, 0);
  const rows = (title, list) => `<h4>${title}</h4><table class="ov-table"><thead><tr><th>Metric</th><th>Source</th><th class="num">Value</th><th>Override</th></tr></thead><tbody>
    ${list.map(([k, src, val, isMoney]) => `<tr><td>${FIELDS[k]}</td><td class="small muted">${src}</td><td class="num">${val}</td>
      <td><div class="ov-in">${isMoney ? '<span>$</span>' : ''}<input type="number" step="any" min="0" data-ov="${k}" value="${isSet(o, k) ? o[k] : ''}" placeholder="${isMoney ? '0.00' : '0'}"></div></td></tr>`).join('')}</tbody></table>`;
  const nice = new Date(date + 'T00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
  return `<div class="drawer-bg" data-act="day-cancel"></div><aside class="drawer" role="dialog" aria-label="Edit daily inputs">
    <header><h2>Edit daily inputs — ${nice}</h2><button class="btn" data-act="day-cancel" aria-label="Close">✕</button></header>
    <p class="small muted">Values come from the automated pull. Leave a box empty to keep it; type a number only to correct a day.</p>
    ${rows('Revenue', [['revenue', 'Shopify', money(r.revenue, 2), true], ['exTax', 'Shopify', money(r.exTax, 2), true]])}
    <div class="small muted" style="margin:-4px 0 10px">Tax ${pct(r.taxPct, 2)}, auto-calculated.</div>
    ${rows('Sales stats', [['orders', 'Shopify', num(r.orders)], ['newOrders', 'Shopify', num(r.newOrders)], ['items', 'Not pulled', '—'], ['sessions', 'Shopify', num(r.sessions)]])}
    ${rows('Advertising', [['meta', 'Meta', money(r.meta, 2), true], ['google', 'Not connected', money(0, 2), true], ['other', 'Manual only', money(0, 2), true]])}
    ${rows('Variable COGS & fulfilment', [['product', 'Costs tab estimate', money(r.product, 2), true], ['shipping', 'Costs tab estimate', money(r.shipping, 2), true]])}
    <h4>Note</h4><textarea data-ov="note" maxlength="1000" rows="4" placeholder="Sales, promotions, stock issues, etc.">${esc(o.note || '')}</textarea>
    <footer><button class="btn" data-act="day-clear">Clear overrides</button><span style="flex:1"></span><button class="btn" data-act="day-cancel">Cancel</button><button class="btn primary" data-act="day-save">Save changes</button></footer>
  </aside>`;
}

export function profit(M, state, ui = {}) {
  const span = profitDays(state);
  const costs = state.costs, fixedPerDay = fixedPerDayOf(costs);
  const days = span(M.range);
  const cur = profitRow(days, costs, fixedPerDay);
  const prev = M.prev ? profitRow(span(M.prev.range), costs, fixedPerDay) : null;
  const rows3 = days.map((d) => profitRow([d], costs, fixedPerDay));
  // 3-day rolling MER ends on each day, reaching back before the range for the first two
  rows3.forEach((r, i) => { r.mer3 = profitRow(span({ since: addDays(days[i].date, -2), until: days[i].date }), costs, fixedPerDay).mer; });

  const fmtD = (iso) => { const [, m, d] = iso.split('-'); return `${d}/${m}`; };
  const dt = (iso) => new Date(iso + 'T00:00');
  const $ = (v) => money(v, 2), P = (v) => pct(v, 2), N = (v) => num(v), X = (v) => (v == null ? '—' : v.toFixed(2));
  const opt = (f) => (v) => (v == null ? '—' : f(v));
  const sign = (v) => (v == null ? '' : v >= 0 ? 'c-good' : 'c-bad');

  const sections = [
    ['REVENUE', 'sec-rev'],
    ['Revenue', 'revenue', $], ['Revenue ex tax', 'exTax', $], ['Tax', 'taxPct', opt(P), '', 'it'],
    ['Sales stats'],
    ['Orders', 'orders', N], ['New customer orders', 'newOrders', N], ['Items sold', 'items', opt(N)], ['Store sessions', 'sessions', N],
    ['Store performance'],
    ['Conversion rate', 'cr', opt(P)], ['New customer %', 'newPct', opt(P)], ['Items per order', 'ipo', opt(X)], ['Average order value (AOV)', 'aov', opt($)],
    ['Cost per visit', 'cpv', opt($)], ['Revenue per visit', 'rpv', opt($)], ['Cost per purchase', 'cpp', opt($)],
    ['EXPENSES', 'sec-exp'],
    ['Advertising'],
    ['Meta ad spend', 'meta', $], ['Google ad spend', 'google', $], ['(Additional paid channel)', 'other', $], ['Total advertising', 'spend', $, '', 'b'],
    ['MER (Marketing Expense Ratio)', 'mer', opt(P), '', 'it'], ['3-day rolling MER', 'mer3', opt(P), '', 'it'],
    ['Variable COGS & fulfilment'],
    ['Product cost', 'product', $], ['Shipping cost', 'shipping', $], ['Pick pack (3PL)', 'pickPack', $], ['Packaging', 'packaging', $],
    ['Transaction fees', 'txn', $], ['Merchant fees', 'merchant', $], ['Total variable costs', 'vc', $, '', 'b'],
    ['VCR (Variable Cost Ratio)', 'vcr', opt(P), '', 'it'],
    ['PROFIT', 'sec-profit'],
    ['Profit $', 'profit', $, sign, 'b'], ['Profit %', 'profitPct', opt(P), sign], ['Sitewide ROAS', 'roas', opt(X)],
    ['Fixed costs (share of monthly)', 'fixed', $], ['Profit after fixed costs', 'netProfit', $, sign, 'b'], ['Profit after fixed costs %', 'netPct', opt(P), sign],
  ];

  const ncol = 3 + rows3.length;
  const head = `<tr><th class="rowlab">Metrics</th>
    <th class="tot">Selected period (${days.length} days)<div><b>${fmtD(M.range.since)} – ${fmtD(M.range.until)}</b></div></th>
    <th class="tot">Compare to (${prev ? M.prev.days : 0} days)<div><b>${prev ? `${fmtD(M.prev.range.since)} – ${fmtD(M.prev.range.until)}` : '—'}</b></div></th>
    ${days.map((d) => `<th class="num">${dt(d.date).toLocaleDateString('en-AU', { weekday: 'short' })}${d.o?.note ? ` <span class="note-dot" title="${esc(d.o.note)}">●</span>` : ''}<div><b>${dt(d.date).toLocaleDateString('en-AU', { day: '2-digit', month: 'short' })}</b> <button class="pencil" data-act="edit-day" data-date="${d.date}" title="Edit daily inputs" aria-label="Edit ${d.date}">✎</button></div></th>`).join('')}</tr>`;
  const body = sections.map(([label, key, fmt, tone, cls]) => {
    if (!fmt) return key ? `<tr class="psec ${key}"><th class="rowlab">${label}</th><td colspan="${ncol - 1}"></td></tr>` : `<tr class="psub"><th class="rowlab">${label}</th><td colspan="${ncol - 1}"></td></tr>`;
    const cell = (r, extra = '') => { const v = r?.[key]; return `<td class="num ${extra} ${tone ? tone(v) : ''}">${r ? fmt(v) : '—'}</td>`; };
    const totalCell = (r) => (key === 'mer3' ? '<td class="num tot">—</td>' : cell(r, 'tot'));
    const manual = (i) => (isSet(days[i].o, key === 'exTax' ? 'exTax' : key) ? 'manual' : '');
    return `<tr class="${cls || ''}"><th class="rowlab">${label}</th>${totalCell(cur)}${totalCell(prev)}${rows3.map((r, i) => cell(r, manual(i))).join('')}</tr>`;
  }).join('');

  return card('Daily profit', `<div class="table-wrap profit-wrap"><table class="equation psheet"><thead>${head}</thead><tbody>${body}</tbody></table></div>
    <p class="small muted">Revenue = Shopify total sales; tax = the larger of tax Shopify collected and your GST setting. Ad spend = Meta. Cost lines are estimates from the Costs tab: product ${pct(costs.cogsPct, 0)} of net sales, shipping ${money(costs.shippingPerOrder, 2)}, packaging ${money(costs.packagingPerOrder, 2)} and pick pack ${money(costs.otherPerOrder || 0, 2)} per order, merchant fees ${pct(costs.paymentPct, 2)} of revenue, transaction fees ${money(costs.paymentFixed, 2)} per order. Fixed costs are your monthly total spread evenly per day. Items sold isn't pulled automatically, so it only shows for days you enter it. Click ✎ on a day to correct a number or add a note; <span class="manual">underlined</span> numbers were entered by hand.</p>
    ${ui.editDay ? dayEditor(state, ui.editDay) : ''}`,
    `${M.range.since} → ${M.range.until}`);
}
profit.mount = () => {
  const w = document.querySelector('.profit-wrap');
  if (w) w.scrollLeft = w.scrollWidth;   // latest days in view
};

// ============================================================ OVERVIEW (Clarity)
const merTone = (v, g) => (v == null ? '' : v <= g.targetMer ? 'c-good' : v <= g.merCeiling ? 'c-warn' : 'c-bad');

function scenarioCard(M) {
  const cl = M.clarity, v = cl.verdict;
  if (!cl.scenario) return `<div class="verdict ${v.tone}"><div><div class="small muted">Check the equation</div><div class="big">${v.label}</div></div><div class="why">${v.why}</div></div>`;
  const cell = (n) => { const sc = cl.scenarios[n]; return `<div class="sc ${sc.tone} ${cl.scenario === n ? 'on' : ''}"><b>${n}. ${sc.label}</b><div class="small">${esc(sc.spend.split(' (')[0].split(';')[0])}</div></div>`; };
  return `<section class="card scenario"><header><h3>Check the equation: scenario ${cl.scenario}, ${esc(v.label)}</h3><div class="small muted">Refresh System 6.1.3</div></header>
    <div class="scen-wrap">
      <div class="scen">
        <div></div><div class="axis">Month-to-date MER<br><b class="${cl.mtdMer <= cl.bench ? 'c-good' : 'c-bad'}">${merPct(cl.mtdMer)}</b> within</div><div class="axis">above benchmark</div>
        <div class="axis">3-day MER<br><b class="${cl.mer3 <= cl.bench ? 'c-good' : 'c-bad'}">${merPct(cl.mer3)}</b><br>within</div>${cell(1)}${cell(2)}
        <div class="axis">above</div>${cell(3)}${cell(4)}
      </div>
      <div class="scen-do">
        <div><span class="small muted">Spend</span><div><b>${esc(v.spend)}</b></div></div>
        <div><span class="small muted">Optimisation</span><div>${esc(v.optimise)}</div></div>
        <div><span class="small muted">Ecommerce Evaluation</span><div>${esc(v.evaluate)}</div></div>
        <p class="small muted">Benchmark ${pct(cl.bench)} = your MER ceiling (ideal MER at the lowest acceptable profit, Costs tab). 3-day MER covers ${cl.mer3Window.since} → ${cl.mer3Window.until} (complete days only); month to date runs from ${cl.monthStart}.</p>
      </div>
    </div></section>`;
}

// Laid out like the Ecommerce Equation sheet: indicators down the left, days (or months) across,
// oldest to newest, with the total at the far right. mount() scrolls to the latest day.
function dailyEquation(M, ui, state) {
  const g = M.goals, view = ui.eqView === 'monthly' ? 'monthly' : 'daily';
  const toggle = `<div class="seg"><button class="${view === 'daily' ? 'on' : ''}" data-act="eqview" data-v="daily">Daily</button><button class="${view === 'monthly' ? 'on' : ''}" data-act="eqview" data-v="monthly">Monthly</button></div>`;

  let cols;
  if (view === 'daily') {
    const d = M.daily, tot = { revenue: sum(d, (r) => r.revenue), orders: sum(d, (r) => r.orders), sessions: sum(d, (r) => r.sessions), spend: sum(d, (r) => r.spend), vc: sum(d, (r) => r.vc), profit: sum(d, (r) => r.profit), mer3: null };
    Object.assign(tot, { aov: safeDiv(tot.revenue, tot.orders) || null, cr: tot.sessions ? tot.orders / tot.sessions : null, mer: tot.revenue ? tot.spend / tot.revenue : null });
    const day = (iso) => { const dt = new Date(iso + 'T00:00'); return [dt.toLocaleDateString('en-AU', { weekday: 'short' }), dt.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })]; };
    cols = d.map((r) => ({ r, head: day(r.date) })).concat(d.length ? [{ r: tot, head: ['Total', `${d.length} days`], total: true }] : []);
  } else {
    cols = [...M.monthly].reverse().map((r) => ({ r, head: [`${r.label}${r.partial ? '*' : ''}`, r.source === 'model' ? 'model' : ''] }));
  }

  const rows = [
    ['Revenue', (r) => money(r.revenue)],
    ['Orders', (r) => num(r.orders)],
    ['AOV', (r) => (r.aov ? money(r.aov) : '—')],
    ['Sessions', (r) => num(r.sessions)],
    ['Conv. rate', (r) => (r.cr != null ? pct(r.cr, 2) : '—')],
    ['Ad spend', (r) => money(r.spend)],
    ['MER', (r) => (r.mer != null ? pct(r.mer, 0) : r.spend ? '<span class="muted">no sales</span>' : '—'), (r) => merTone(r.mer, g)],
    ...(view === 'daily' ? [['3-day MER', (r) => (r.mer3 != null ? pct(r.mer3, 0) : '—'), (r) => merTone(r.mer3, g)]] : []),
    ['Variable costs', (r) => money(r.vc)],
    ['Profit', (r) => `<b>${money(r.profit)}</b>`, (r) => (r.profit >= 0 ? 'c-good' : 'c-bad')],
  ];
  const head = `<tr><th class="rowlab">${view === 'daily' ? 'Day' : 'Month'}</th>${cols.map((c) => `<th class="num${c.total ? ' total' : ''}">${c.head[0]}<div class="small muted">${c.head[1]}</div></th>`).join('')}</tr>`;
  const body = rows.map(([label, cell, tone]) => `<tr><th class="rowlab">${label}</th>${cols.map((c) => `<td class="num${c.total ? ' total' : ''} ${tone ? tone(c.r) : ''}">${cell(c.r)}</td>`).join('')}</tr>`).join('');

  return card('Daily Equation', `${toggle}${cols.length ? `<div class="table-wrap eq-wrap" style="margin-top:10px"><table class="equation"><thead>${head}</thead><tbody>${body}</tbody></table></div>` : empty('No data in range.')}
    <p class="small muted">Scroll left for earlier ${view === 'daily' ? 'days' : 'months'}. Revenue = Shopify total sales. Variable costs use the Costs tab: product ${pct(state.costs.cogsPct, 0)} of net sales, plus shipping, packaging and payment fees per order. Profit is before fixed costs. MER: green at or under ideal ${pct(g.targetMer, 0)}, amber to the ${pct(g.merCeiling, 0)} ceiling, red above.${view === 'monthly' ? ' * = month only partly covered by daily data. "model" = from the financial model\'s Historicals.' : ''}</p>`,
    view === 'daily' ? `${M.range.since} → ${M.range.until}` : 'by month');
}

export function overview(M, state, ui = {}) {
  const { totals: t, costs: c, clarity: cl, unit: u, goals: g } = M;
  const s = cl.stack.reduce((o, x) => ((o[x.key] = x.value), o), {});
  const profitW = Math.max(0, s.profit);
  const stack = t.total ? `<div class="stack">
      <div class="s-vc" style="flex:${s.vc}">VC ${pct(s.vc, 0)}</div>
      <div class="s-mer" style="flex:${s.mer}">MER ${pct(s.mer, 0)}</div>
      ${s.tax > 0.001 ? `<div class="s-tax" style="flex:${s.tax}">GST ${pct(s.tax, 0)}</div>` : ''}
      ${profitW > 0 ? `<div class="s-profit" style="flex:${profitW}">Profit ${pct(s.profit, 0)}</div>` : `<div class="s-loss" style="flex:.12">Loss ${pct(s.profit, 0)}</div>`}
    </div>` : '';

  const hist = state.history?.length
    ? card('Monthly history (financial model)', `<div class="chart-box"><canvas id="ch-history"></canvas></div><p class="small muted">From your Financial Model import. Note the months with $0 spend (May–Jul 2026) and how revenue moved.</p>`)
    : '';

  return `
  ${scenarioCard(M)}

  <div class="kpis section">
    ${kpi('Revenue (Shopify)', money(t.total), `${cl.revStatus} target ${money(cl.revTarget)}`, cl.revStatus === 'below' ? 'c-bad' : '')}
    ${kpi('Orders', num(t.orders), `AOV ${money(u.aov)}`)}
    ${kpi('Meta spend', money(t.spend), c.otherMarketing ? `+ ${money(c.otherMarketing)} other marketing` : `${money(safeDiv(t.spend, M.days))}/day`)}
    ${kpi('MER (period)', pct(cl.mer), `${mult(cl.roasBlended)} blended ROAS`, cl.mer > g.merCeiling ? 'c-bad' : cl.mer <= g.targetMer ? 'c-good' : 'c-warn')}
    ${kpi('Month-to-date MER', t.spend ? merPct(cl.mtdMer) : '—', `${money(cl.mtdSpend)} spend ÷ ${money(cl.mtdRevenue)} revenue`, merTone(cl.mtdMer, g))}
    ${kpi('Profit before overheads', money(c.profitBeforeOverheads), pct(cl.profitPct) + ' of revenue', c.profitBeforeOverheads < 0 ? 'c-bad' : 'c-good')}
    ${kpi('Operating profit', money(c.operatingProfit), `after ${money(c.fixed)} fixed costs`, c.operatingProfit < 0 ? 'c-bad' : '')}
    ${kpi('Cost per order (blended)', money(u.blendedCPA), `Meta spend ÷ Shopify orders · nCAC ${money(u.nCAC)}`)}
  </div>

  <div class="section">${movesCard(M, ui)}</div>

  <div class="section">${insightsCard(M)}</div>

  <div class="section">${dailyEquation(M, ui, state)}</div>

  <div class="section">${card('Ad spend vs revenue', `<div class="chart-box"><canvas id="ch-spend"></canvas></div>`, `${M.range.since} → ${M.range.until}`)}</div>

  <div class="grid g2 section">
    ${card('The Profit Evaluation', `${stack}
      <div style="margin-top:12px">
        ${benchRow('Variable costs (VC)', s.vc, 0.30, 0.50)}
        ${benchRow('Marketing (MER)', s.mer, g.merFloor, g.merCeiling)}
        ${s.tax > 0.001 || state.costs.gstPct ? benchRow('GST', s.tax, 0.10, 0.10) : '<div class="bench-row"><div>GST</div><div class="small muted" style="grid-column:2 / -1">Not charged (no tax collected, GST setting 0%).</div></div>'}
        ${benchRow('Profit before overheads', s.profit, state.targets.idealProfitMin, state.targets.idealProfitMax)}
      </div>
      <div class="diag good" style="margin-top:12px">${idealMerLine(g)}${g.overridden ? `<div class="small">Overridden to ${pct(g.targetMer)} on the Costs tab.</div>` : ''}
        <div class="small muted">MER band ${pct(g.merFloor, 0)}–${pct(g.merCeiling, 0)} = ideal profit ${pct(state.targets.idealProfitMax, 0)}–${pct(state.targets.idealProfitMin, 0)}. ${g.basis === 'actual' ? 'VC and GST are this period\'s actual shares.' : 'VC and GST estimated from cost settings (no Shopify sales loaded).'}</div></div>
      <p class="small muted">Benchmarks: Ecommerce Equation Liftoff. GST uses the larger of tax Shopify collected and your GST setting (Costs tab).</p>`, '% of revenue')}
    ${card('Why are variable costs where they are?', `
      ${cl.vcLines.map((l) => `<div class="bench-row"><div>${l.label}</div>
        <div class="bar"><div class="band" style="left:0;width:${(l.max / 0.6) * 100}%"></div><div class="mark" style="left:${Math.min(100, (l.share / 0.6) * 100)}%"></div></div>
        <div class="num ${l.share > l.max ? 'c-bad' : 'c-good'}"><b>${pct(l.share)}</b></div><div class="small muted num">&lt; ${pct(l.max, 0)}</div></div>`).join('')}
      <div class="small muted" style="margin-top:10px">Raise AOV: more units per order, raise prices, try another market. Reduce product / shipping / packaging cost per order.</div>
      <div class="section"><div class="chart-box short"><canvas id="ch-profit"></canvas></div></div>`)}
  </div>
  ${hist ? `<div class="section">${hist}</div>` : ''}
  ${experiments(state, ui)}`;
}
overview.mount = (M, state) => {
  const eq = document.querySelector('.eq-wrap');
  if (eq) eq.scrollLeft = eq.scrollWidth;   // latest day and the total in view
  charts.spendRevenueChart('ch-spend', M.daily, M.goals.targetMer);
  charts.profitChart('ch-profit', M.daily);
  if (state.history?.length) charts.historyChart('ch-history', state.history);
};

// ============================================================ CONVERSION (was Ads → Sales)
export function conversion(M, state, ui = {}) {
  const f = M.funnel, a = M.attribution, u = M.unit, t = M.totals;
  const chain = `<div class="chain">
    <div class="step"><div class="l">CPM</div><div class="v ${f.cpm > ATTRACT_BENCHMARKS.highCpm ? 'c-bad' : ''}">${money(f.cpm, 2)}</div><div class="l">&lt; $35</div></div>
    <div class="op">×</div>
    <div class="step"><div class="l">Link CTR</div><div class="v ${f.ctr < ATTRACT_BENCHMARKS.lowCtr ? 'c-bad' : ''}">${pct(f.ctr, 2)}</div><div class="l">&gt; 0.5%</div></div>
    <div class="op">→</div>
    <div class="step"><div class="l">CPC (attract)</div><div class="v ${f.cpc > f.maxCPC ? 'c-bad' : 'c-good'}">${money(f.cpc, 2)}</div><div class="l">≤ ${money(f.maxCPC, 2)} for target MER</div></div>
    <div class="op">÷</div>
    <div class="step result"><div class="l">MER = CPC ÷ RPC</div><div class="v ${f.merChain > M.goals.merCeiling ? 'c-bad' : f.merChain <= M.goals.targetMer ? 'c-good' : 'c-warn'}">${pct(f.merChain)}</div><div class="l">ideal ${pct(M.goals.targetMer, 0)}</div></div>
  </div>
  <div class="chain" style="margin-top:8px">
    <div class="step"><div class="l">CR (orders ÷ clicks)</div><div class="v">${pct(f.crClick, 2)}</div><div class="l">${num(f.clicksPerOrder, 0)} clicks per order</div></div>
    <div class="op">×</div>
    <div class="step"><div class="l">AOV</div><div class="v ${f.aov < state.targets.targetAOV ? 'c-warn' : ''}">${money(f.aov)}</div><div class="l">target ${money(state.targets.targetAOV)}</div></div>
    <div class="op">=</div>
    <div class="step"><div class="l">RPC (convert)</div><div class="v ${f.rpc < f.neededRPC ? 'c-bad' : 'c-good'}">${money(f.rpc, 2)}</div><div class="l">≥ ${money(f.neededRPC, 2)} for target MER</div></div>
    <div class="op"></div>
    <div class="step"><div class="l">RPV (store)</div><div class="v ${f.rpv < f.targetRPV ? 'c-bad' : 'c-good'}">${t.sessions ? money(f.rpv, 2) : '—'}</div><div class="l">CR ${t.sessions ? pct(f.crStore, 2) : '—'} · target ${money(f.targetRPV, 2)}</div></div>
  </div>`;

  const fit = a.monthlyFit || a.dailyFit;
  const fitLabel = a.monthlyFit ? 'monthly history (financial model)' : '7-day rolling totals';
  let fitText = 'Not enough data to measure the relationship yet.';
  if (fit && fit.r != null) {
    const strength = Math.abs(fit.r) >= 0.7 ? 'strong' : Math.abs(fit.r) >= 0.4 ? 'moderate' : 'weak';
    fitText = fit.r < 0.3
      ? `Relationship is ${strength} (r = ${fit.r.toFixed(2)}). Spend did not vary enough, or other drivers (email, seasonality) dominate. Run a deliberate spend test: +30% for 7 days, then compare.`
      : `On ${fitLabel}, each extra <b>$1</b> of Meta spend lines up with about <b>${money(fit.b, 2)}</b> of Shopify revenue (r = ${fit.r.toFixed(2)}, ${strength}). Break-even is ${mult(u.breakEvenROAS)}: ${fit.b >= u.breakEvenROAS ? '<span class="c-good">more spend is still profitable at the margin.</span>' : '<span class="c-bad">extra spend is below break-even at the margin; improve creative/conversion before scaling.</span>'} Correlation, not proof of cause.`;
  }

  const fun = M.creative.total;
  const meta = M.ads.reduce((o, x) => { for (const k of ['lpv', 'atc', 'ic']) o[k] = (o[k] || 0) + (x.range[k] || 0); return o; }, {});
  const funnelSteps = [
    ['Impressions', fun.impressions], ['Link clicks', fun.linkClicks], ['Landing page views', meta.lpv],
    ['Adds to cart', meta.atc], ['Checkouts', meta.ic], ['Purchases', fun.purchases],
  ].filter(([, v]) => v);
  const funnelTable = funnelSteps.length > 2 ? `<div class="table-wrap"><table><thead><tr><th>Step</th><th class="num">Count</th><th class="num">From previous</th></tr></thead><tbody>
    ${funnelSteps.map(([l, v], i) => `<tr><td>${l}</td><td class="num">${num(v)}</td><td class="num">${i ? pct(safeDiv(v, funnelSteps[i - 1][1]), 1) : ''}</td></tr>`).join('')}
    </tbody></table></div><p class="small muted">Biggest drop-off shows where to work: clicks→LPV = slow site or accidental clicks; LPV→ATC = product page/price; ATC→checkout = shipping cost/trust.</p>` : empty('Connect the Meta API for the on-site funnel.');

  return `
  ${attributionSection(M, state, ui)}
  <div class="kpis k3 section">
    ${kpi('Shopify revenue', money(t.total), `${num(t.orders)} orders`)}
    ${kpi('Meta-attributed revenue', money(a.metaRevenue), `${num(a.metaPurchases)} purchases · ${pct(a.metaShare, 0)} of Shopify`)}
    ${kpi('Meta ROAS (attributed)', mult(a.metaROAS), `break-even ${mult(u.breakEvenROAS)}`, a.metaROAS >= u.breakEvenROAS ? 'c-good' : 'c-bad')}
    ${kpi('Blended ROAS (Shopify ÷ Meta)', mult(a.blendedROAS), `target ${mult(u.targetROAS)}`, a.blendedROAS >= u.targetROAS ? 'c-good' : 'c-warn')}
    ${kpi('Ideal CPP', money(u.idealCpp), `AOV ${money(u.aov)} × ideal MER ${pct(M.goals.targetMer, 0)}`)}
    ${kpi('Contribution per order', money(u.contribPerOrder), 'before ads')}
  </div>
  <div class="section">${card('Why is my MER where it is? (CPC ÷ RPC)', `${chain}${f.diag.map((d) => `<div class="diag ${d.tone}"><b>${d.title}</b><div>${d.body}</div></div>`).join('')}`, 'Liftoff: Calculating MER + Conversion Efficiency Matrix')}</div>
  <div class="grid g2 section">
    ${card('Does more spend bring more sales?', `<div class="chart-box"><canvas id="ch-scatter"></canvas></div><p>${fitText}</p>`, fitLabel)}
    ${card('Meta on-site funnel', funnelTable)}
  </div>
  ${trafficSection(state.data)}`;
}

function attributionSection(M, state, ui) {
  const A = M.attrModel;
  if (!A?.available) return card('Attribution model', empty('Needs Shopify orders with customer journeys (connector snapshot). Ask Claude to refresh.'));
  const key = MODELS[ui.attrModel] ? ui.attrModel : 'lastNonDirect', mdl = A.models[key], be = M.unit.breakEvenROAS, mt = A.meta;
  const toggle = `<div class="seg">${Object.entries(MODELS).map(([k, m]) => `<button class="${k === key ? 'on' : ''}" data-act="attrmodel" data-v="${k}">${m.label}</button>`).join('')}</div>`;
  const rows = mdl.rows.map((r) => `<tr><td class="name"><b>${esc(r.channel)}</b></td><td class="num">${num(r.orders, r.orders % 1 ? 1 : 0)}</td>
    <td class="num"><b>${money(r.revenue)}</b></td><td class="num">${pct(r.share, 0)}</td><td class="num">${rate(r.newCustomers, r.orders)}</td>
    <td><div class="bar"><div class="mark fill" style="width:${Math.round(r.share * 100)}%"></div></div></td></tr>`).join('');
  const metaRows = [['Meta\'s own count', mt.claimedPurchases, mt.claimedValue, mt.claimedRoas], ...Object.entries(MODELS).map(([k, m]) => [m.label, mt.byModel[k].orders, mt.byModel[k].revenue, mt.byModel[k].roas])]
    .map(([l, o, v, r]) => `<tr><td>${l}</td><td class="num">${num(o, o % 1 ? 1 : 0)}</td><td class="num">${money(v)}</td><td class="num ${r >= be ? 'c-good' : 'c-bad'}"><b>${mult(r)}</b></td></tr>`).join('');
  const j = A.journey;
  const byFirst = j.byFirst.map((r) => `<tr><td class="name">${esc(r.channel)}</td><td class="num">${r.orders}</td><td class="num">${money(r.revenue)}</td><td class="num">${r.medianDays}d</td><td class="num">${r.avgVisits.toFixed(1)}</td><td class="num">${pct(r.returnedDirect, 0)}</td></tr>`).join('');
  const ads = A.ads.map((a) => `<tr><td class="name">${esc(a.name)}</td><td class="num">${a.orders}</td><td class="num">${money(a.revenue)}</td></tr>`).join('');
  const shop = A.shopifyReport.map((r) => `<tr><td>${esc(r.name === '(none)' ? 'No referrer' : r.name === 'serenityartnhome' ? 'Own site (returning visit)' : r.name)}</td><td class="num">${r.orders}</td><td class="num">${money(r.total)}</td></tr>`).join('');
  return `
  <div class="section">${card('Attribution model: which channel drove each order', `${toggle}
    <p class="small muted" style="margin:8px 0">${esc(mdl.note)}</p>
    <div class="table-wrap"><table><thead><tr><th>Channel</th><th class="num">Orders</th><th class="num">Revenue</th><th class="num">Share</th><th class="num">New customers</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="small muted">${A.orderCount} Shopify orders, ${esc(A.window.since)} → ${esc(A.window.until)} (${money(A.revenue)}). Each order's first and last visit come from Shopify's customer journey: UTM tags, referrer and landing page. ${esc(A.window.note || '')}</p>`, 'Shopify customer journeys')}</div>
  <div class="grid g2 section">
    ${card('Meta revenue by model', `<div class="table-wrap"><table><thead><tr><th>Model</th><th class="num">Orders</th><th class="num">Revenue</th><th class="num">ROAS</th></tr></thead><tbody>${metaRows}</tbody></table></div>
      <p class="small muted">Meta spend over the same days: ${money(mt.spend)}. Break-even ROAS ${mult(be)}. Meta's count includes view-through and cross-device sales journeys can't see; last click undercounts Meta because most buyers come back directly. Use the range, not one number.</p>`)}
    ${card('How long buyers take', `<div class="kpis k3">${j.buckets.map((b) => kpi(b.label, num(b.orders), pct(b.orders / Math.max(1, A.orderCount), 0) + ' of orders')).join('')}</div>
      <div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>First channel</th><th class="num">Orders</th><th class="num">Revenue</th><th class="num">Median days</th><th class="num">Visits</th><th class="num">Came back direct</th></tr></thead><tbody>${byFirst}</tbody></table></div>`)}
  </div>
  <div class="grid g2 section">
    ${card('Orders started by each ad (first click)', A.ads.length ? `<div class="table-wrap"><table><thead><tr><th>Ad (utm_content)</th><th class="num">Orders</th><th class="num">Revenue</th></tr></thead><tbody>${ads}</tbody></table></div><p class="small muted">Set beside Meta's per-ad purchases on the Ads tab. "Older ad" = an ad id no longer in the account.</p>` : empty('No Meta-tagged first visits.'))}
    ${card('Shopify\'s own channel report', `<div class="table-wrap"><table><thead><tr><th>Order referrer</th><th class="num">Orders</th><th class="num">Revenue</th></tr></thead><tbody>${shop}</tbody></table></div><p class="small muted">Shopify credits the referrer of the buying visit only (last click), which is why it shows so little social.</p>`)}
  </div>`;
}

function trafficSection(data) {
  const T = data?.traffic, P = data?.products;
  if (!T && !P) return '';
  const fun = (list) => list.filter((r) => r.sessions >= 5).map((r) => `<tr><td class="name">${esc(r.name === '(none)' || !r.name ? 'No referrer' : r.name)}</td><td class="num">${num(r.sessions)}</td><td class="num">${rate(r.carts, r.sessions)}</td><td class="num">${rate(r.checkouts, r.sessions)}</td><td class="num">${num(r.completed)}</td><td class="num"><b>${rate(r.completed, r.sessions)}</b></td></tr>`).join('');
  const head = (first) => `<thead><tr><th>${first}</th><th class="num">Sessions</th><th class="num">Add to cart</th><th class="num">Reached checkout</th><th class="num">Orders</th><th class="num">Conv. rate</th></tr></thead>`;
  return `
  ${T ? `<div class="grid g2 section">
    ${card('Traffic quality by source', `<div class="table-wrap"><table>${head('Source')}<tbody>${fun(T.referrers)}</tbody></table></div><p class="small muted">${esc(T.windows.channels || '')}. More checkouts than carts, or checkouts with no orders, usually means bots.</p>`, 'Shopify sessions')}
    ${card('Devices', `<div class="table-wrap"><table>${head('Device')}<tbody>${fun(T.devices)}</tbody></table></div>
      <div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>Country</th><th class="num">Sessions</th><th class="num">Conv. rate</th></tr></thead><tbody>${T.countries.map((c) => `<tr><td>${esc(c.name)}</td><td class="num">${num(c.sessions)}</td><td class="num">${pct(c.cr, 2)}</td></tr>`).join('')}</tbody></table></div>
      <p class="small muted">${esc(T.windows.devices || '')}</p>`, 'Shopify sessions')}
  </div>` : ''}
  ${P ? `<div class="section">${card('Top products', `<div class="table-wrap"><table><thead><tr><th>Product</th><th class="num">Orders</th><th class="num">Gross</th><th class="num">Net</th><th class="num">Discounted / refunded</th></tr></thead><tbody>
    ${P.rows.map((r) => `<tr><td class="name">${esc(r.title)}</td><td class="num">${esc(r.orders)}</td><td class="num">${money(r.gross)}</td><td class="num"><b>${money(r.net)}</b></td><td class="num ${r.gross && (r.gross - r.net) / r.gross > 0.3 ? 'c-bad' : ''}">${r.gross ? pct((r.gross - r.net) / r.gross, 0) : '—'}</td></tr>`).join('')}
    </tbody></table></div>`, esc(P.window || ''))}</div>` : ''}`;
}
conversion.mount = (M, state) => {
  const a = M.attribution;
  if (a.monthlyFit && state.history?.length) {
    const pts = state.history.filter((m) => !/\*/.test(m.month)).map((m) => ({ x: m.spend, y: m.total, label: m.month }));
    charts.scatterChart('ch-scatter', pts, a.monthlyFit, 'Monthly Meta spend', 'Monthly revenue');
  } else {
    const d = M.daily;
    const pts = [];
    for (let i = 6; i < d.length; i++) {
      const w = d.slice(i - 6, i + 1);
      pts.push({ x: w.reduce((s, r) => s + r.spend, 0), y: w.reduce((s, r) => s + r.revenue, 0), label: `7d to ${d[i].date}` });
    }
    charts.scatterChart('ch-scatter', pts, a.dailyFit, '7-day Meta spend', '7-day revenue');
  }
};

// ============================================================ CAMPAIGNS
export function campaigns(M, state) {
  const mix = M.funnelMix;
  const mixHtml = mix.total ? mix.rows.map((r) => `<div class="bench-row"><div><b>${r.funnel}</b> <span class="small muted">${money(r.spend)}</span></div>
      <div class="bar">${r.bench ? `<div class="band" style="left:${r.bench.min * 100}%;width:${(r.bench.max - r.bench.min) * 100}%"></div>` : ''}<div class="mark" style="left:${r.share * 100}%"></div></div>
      <div class="num ${r.status === 'ok' ? 'c-good' : r.status === 'info' ? '' : 'c-warn'}"><b>${pct(r.share, 0)}</b></div>
      <div class="small muted num">${r.bench ? `${pct(r.bench.min, 0)}–${pct(r.bench.max, 0)}` : '—'}</div></div>`).join('')
    + `<p class="small muted">${mix.twoTier ? 'No TOM campaign: Liftoff Module 5 small-budget split of ~70% TOF / 30% MOF (retargeting).' : 'Refresh System ideal split: TOF 30–50%, TOM 30–40%, MOF 20–30%. Max 20% budget change per campaign per day.'}</p>`
    : empty('No campaign spend in this range.');

  const rows = M.campaigns.map((c) => `<tr>
    <td class="name"><b>${esc(c.name)}</b><div class="small muted">${c.active ? 'Active' : esc(c.status || 'Off')}${c.objective ? ' · ' + esc(c.objective) : ''}</div>
      ${c.notes.length ? `<details><summary>${c.notes.length} note${c.notes.length > 1 ? 's' : ''}</summary><ul>${c.notes.map((n) => `<li class="small">${esc(n)}</li>`).join('')}</ul></details>` : ''}</td>
    <td><select data-funnel="${esc(c.id)}">${['TOF', 'TOM', 'MOF', 'BOF', 'Unassigned'].map((f) => `<option ${f === c.funnel ? 'selected' : ''}>${f}</option>`).join('')}</select></td>
    <td class="num">${c.budget ? money(c.budget) : '—'}</td>
    <td class="num">${money(c.range.spend)}</td>
    <td class="num">${cppCell(c.cw, c.band, c.cppDays)}</td>
    <td class="num"><span class="${c.freqStatus === 'high' ? 'c-bad' : c.freqStatus === 'ok' ? 'c-good' : 'c-warn'}">${freqText(c.fw)}</span><div class="small muted">${c.freqDays}d${c.acting ? ` · acts like ${c.acting}` : ''}</div></td>
    <td class="num">${num(c.fw.reach)}</td>
    <td class="num">${mult(c.range.roas)}</td>
    <td>${badge(c.assess.label, c.assess.tone)}</td>
  </tr>`).join('');

  const moves = M.budget.length ? `<div class="table-wrap"><table><thead><tr><th>Campaign</th><th>Funnel</th><th class="num">CPP</th><th class="num">Now / day</th><th class="num">Suggested</th><th>Move</th></tr></thead><tbody>
    ${M.budget.map((m) => `<tr><td class="name">${esc(m.name)}</td><td>${m.funnel}</td><td class="num">${bandDot(m.band)}${m.cpp != null ? money(m.cpp) : '—'}</td>
      <td class="num">${money(m.current)}</td><td class="num"><b>${money(m.next)}</b></td>
      <td>${badge(m.action, m.delta > 0.5 ? 'good' : m.delta < -0.5 ? 'bad' : 'muted')}</td></tr>`).join('')}
    </tbody></table></div><p class="small muted">Scenario ${M.clarity.scenario || '—'}: <b>${M.clarity.verdict.label}</b> (Clarity tab). Scale = winners +20%. Scale gently = winners +10%. Hold spend = winners +20% funded by losers in the same section. Scale down = losers −20%.</p>`
    : empty('Needs active campaigns with a daily budget (or spend in the last 4 days).');

  return `
  <div class="grid g2">
    ${card('Funnel section spend', mixHtml, 'share of spend in range')}
    ${card('Budget moves for today', moves, 'Refresh System: Optimise Campaigns')}
  </div>
  <div class="section">${card('Campaign sweep', M.campaigns.length ? `<div class="table-wrap"><table>
    <thead><tr><th>Campaign</th><th>Funnel</th><th class="num">Budget</th><th class="num">Spend</th><th class="num">CPP</th><th class="num">Frequency</th><th class="num">Reach</th><th class="num">ROAS</th><th>Assessment</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <p class="small muted">CPP judged against the funnel stage's good and bad CPP (see the Ads tab), from ideal CPP ${money(M.unit.idealCpp)}. "Acts like" = stage implied by frequency: under 2 TOF, under 3 TOM, under 5 MOF, else BOF. ≈ = approximate (summed from ad rows).</p>`
    : empty('No campaigns loaded.'))}</div>
  <div class="section">${card('Ad set summary', adsetTable(M), 'Meta Optimisation Calculator · only valid after 7+ days live')}</div>`;
}

function adsetTable(M) {
  if (!M.adsets.length) return empty('No ad sets loaded.');
  return `<div class="table-wrap"><table><thead><tr><th>Ad set</th><th>Funnel</th><th class="num">Frequency</th><th>Acting like</th><th class="num">Spend (range)</th></tr></thead><tbody>
    ${M.adsets.map((s) => `<tr><td class="name"><b>${esc(s.name)}</b><div class="small muted">${esc(s.campaignName)}</div></td><td>${s.funnel}</td>
      <td class="num">${freqText(s.fw)}<div class="small muted">${M.win.freq}d</div></td>
      <td>${s.acting ? badge(s.acting, s.mismatch ? 'warn' : 'good') : '—'}${s.mismatch ? `<div class="small c-warn">Selected ${s.funnel}, but frequency suggests ${s.acting}</div>` : ''}</td>
      <td class="num">${money(s.range.spend)}</td></tr>`).join('')}
    </tbody></table></div>`;
}

// ============================================================ ADS (Marvel Math)
const MARVEL_ORDER = ['superhero', 'hero', 'sidekick', 'civilian', 'villain', 'nodata', 'off'];
const MATRIX_ROWS = [['good', 'Good'], ['mid', 'Mid'], ['bad', 'Bad']];
const matrixTable = (type) => `<table class="matrix"><thead><tr><th></th><th>Low freq</th><th>Mid</th><th>High</th></tr></thead><tbody>
  ${MATRIX_ROWS.map(([p, l]) => `<tr><th>${l} ${p === 'good' ? 'CPP' : ''}</th>${['low', 'mid', 'high'].map((f) => { const k = MARVEL_MATRIX[type][`${f}-${p}`]; return `<td class="cell ${k}">${MARVEL[k].label}</td>`; }).join('')}</tr>`).join('')}
  </tbody></table>`;

export function ads(M, state, ui) {
  const count = (k) => M.ads.filter((a) => a.marvel.key === k).length;
  const babies = M.ads.filter((a) => a.marvel.baby).length;
  const tiles = ['hero', 'sidekick', 'civilian', 'villain'].map((k) => `<div class="cell ${k}"><h4>${MARVEL[k].label}${k === 'hero' && count('superhero') ? ` <span class="small">+ ${count('superhero')} SuperHero</span>` : ''}</h4>
    <div class="n">${count(k) + (k === 'hero' ? count('superhero') : 0)}</div><div class="small">${MARVEL[k].action}.</div></div>`).join('');
  const g = M.goals, ideal = M.unit.idealCpp, roas = state.settings.judgeBy === 'roas';
  const setup = `<div class="table-wrap"><table><thead><tr><th>Stage</th><th class="num">Good ${roas ? 'ROAS' : 'CPP'}</th><th class="num">Bad ${roas ? 'ROAS' : 'CPP'}</th><th class="num">Frequency low / high</th></tr></thead><tbody>
    ${Object.entries(FUNNEL_RULES).map(([k, r]) => `<tr><td><b>${k}</b></td>
      <td class="num">${roas ? '≥ ' + mult(safeDiv(1, g.targetMer * r.cppGood)) : '≤ ' + money(ideal * r.cppGood)}</td>
      <td class="num">${roas ? '≤ ' + mult(safeDiv(1, g.targetMer * r.cppBad)) : '≥ ' + money(ideal * r.cppBad)}</td>
      <td class="num">≤ ${r.freqLow} / ≥ ${r.freqHigh}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="small muted">Ideal CPP ${money(ideal)} = AOV ${money(M.unit.aov)} × ideal MER ${pct(g.targetMer)}. ${M.win.long ? 'Long' : 'Regular'} conversion, ${state.settings.saleMode ? 'sale' : 'non-sale'}: CPP over ${M.win.cpp} days, frequency over ${M.win.freq}.</p>`;
  const grid = `<div class="marvel-sum">${tiles}</div>
    <p class="small muted">${babies ? `✱ ${babies} baby ${babies === 1 ? 'ad has' : 'ads have'} 2 or fewer conversions: not yet a true Hero/Sidekick. ` : ''}${count('nodata') ? `${count('nodata')} with no spend or frequency in the window. ` : ''}SuperHero = Hero with reach ≥ ${state.settings.superHeroReachMultiple}× its campaign's median.</p>
    <details><summary>How ads are classified</summary><div class="grid g2" style="margin-top:8px">
      <div><div class="small muted">TOF and TOM</div>${matrixTable('standard')}</div><div><div class="small muted">MOF and BOF (warm audiences tolerate more frequency)</div>${matrixTable('mof')}</div>
    </div><p class="small muted">No purchases yet: Civilian, or bad once spend passes the bad CPP. From the Ecommerce Equation Meta Optimisation Calculator.</p></details>`;

  const camps = [...new Map(M.ads.map((a) => [a.campaignId, a.campaignName])).entries()];
  const f = ui.adsFilter || {};
  let list = M.ads.filter((a) => (!f.campaign || a.campaignId === f.campaign) && (!f.marvel || a.marvel.key === f.marvel) && (f.showOff || a.active));
  list = list.sort((x, y) => MARVEL_ORDER.indexOf(x.marvel.key) - MARVEL_ORDER.indexOf(y.marvel.key) || (y.cw.spend || 0) - (x.cw.spend || 0));

  const filters = `<div class="controls">
    <select data-adsfilter="campaign"><option value="">All campaigns</option>${camps.map(([id, n]) => `<option value="${esc(id)}" ${f.campaign === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
    <select data-adsfilter="marvel"><option value="">All assessments</option>${MARVEL_ORDER.map((k) => `<option value="${k}" ${f.marvel === k ? 'selected' : ''}>${MARVEL[k].label}</option>`).join('')}</select>
    <label class="toggle"><input type="checkbox" data-adsfilter="showOff" ${f.showOff ? 'checked' : ''}> Show paused</label></div>`;

  const rows = list.map((a) => {
    const attrs = parseName(a.name, state.naming);
    const tags = attrs ? Object.entries(attrs).slice(1).map(([, v]) => `<span class="tag">${esc(v)}</span>`).join('') : '';
    const concept = attrs ? Object.values(attrs)[0] : a.name;
    const label = (a.marvel.baby ? '✱ ' : '') + a.marvel.label;
    return `<tr>
      <td>${a.thumb ? `<img class="thumb" src="${esc(a.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<div class="thumb ph">no img</div>'}</td>
      <td class="name"><b>${esc(concept)}</b><div>${tags}</div><div class="small muted">${a.campaignName.toUpperCase().includes(a.funnel) ? '' : a.stage + ' · '}${esc(a.campaignName)}</div>
        ${a.flags.length ? `<details><summary>${a.flags.length} creative note${a.flags.length > 1 ? 's' : ''}</summary><ul>${a.flags.map((x) => `<li class="small">${esc(x.text)}</li>`).join('')}</ul></details>` : ''}</td>
      <td><span title="${esc(a.marvel.why || '')}">${badge(label, a.marvel.tone)}</span><div class="small" style="margin-top:4px">${esc(a.marvel.action)}</div></td>
      <td class="num">${cppCell(a.cw, a.band, a.cppDays)}${roas ? `<div class="small muted">${mult(a.cw.roas)} ROAS</div>` : ''}</td>
      <td class="num"><span class="${a.fBand === 'high' ? 'c-bad' : a.fBand === 'low' ? 'c-good' : 'c-warn'}">${freqText(a.fw)}</span><div class="small muted">low ≤ ${a.rule.freqLow} · high ≥ ${a.rule.freqHigh}</div></td>
      <td class="num">${num(a.fw.reach)}${a.highReach ? '<div class="small c-good">high reach</div>' : ''}</td>
      <td class="num">${pct(a.spendShare, 1)}<div class="small muted">${money(a.range.spend)} range</div></td>
      <td class="num">${pct(a.range.ctr, 2)}<div class="small muted">${a.range.hookRate != null ? 'hook ' + pct(a.range.hookRate, 0) : ''}</div></td>
    </tr>`;
  }).join('');

  return `
  <div class="grid g2">
    ${card('Marvel Math', grid, `CPP over ${M.win.cpp}d · frequency over ${M.win.freq}d`)}
    ${card('Good and bad lines by stage', setup, 'Meta Optimisation Calculator')}
  </div>
  <div class="section">${card('Refresh check', refreshTable(M), 'Refresh System: Refresh Ads')}</div>
  <div class="section">${card('Ad sweep', `${filters}<div class="table-wrap" style="margin-top:10px"><table>
    <thead><tr><th></th><th>Ad</th><th>Assessment</th><th class="num">${roas ? 'CPP / ROAS' : 'CPP'}</th><th class="num">Frequency</th><th class="num">Reach</th><th class="num">% of spend</th><th class="num">CTR</th></tr></thead>
    <tbody>${rows || `<tr><td colspan="8">${empty('No ads match.')}</td></tr>`}</tbody></table></div>`)}</div>
  ${metaBreakdownSection(state.data, M)}
  ${creativeSection(M, state)}`;
}

function metaBreakdownSection(data, M) {
  const B = data?.metaBreakdowns, O = data?.metaOpportunity, BM = data?.metaBenchmark || [];
  if (!B && !O) return '';
  const be = M.unit.breakEvenROAS;
  const row = (label, r) => `<tr><td class="name">${label}</td><td class="num">${money(r.spend)}</td><td class="num">${num(r.linkClicks)}</td><td class="num">${rate(r.atc, r.linkClicks)}</td><td class="num">${num(r.purchases)}</td><td class="num">${r.purchases ? money(r.spend / r.purchases) : '—'}</td><td class="num ${r.purchaseValue / (r.spend || 1) >= be ? 'c-good' : r.purchases ? 'c-warn' : ''}">${mult(safeDiv(r.purchaseValue, r.spend))}</td></tr>`;
  const head = (first) => `<thead><tr><th>${first}</th><th class="num">Spend</th><th class="num">Clicks</th><th class="num">Add to cart</th><th class="num">Purchases</th><th class="num">CPP</th><th class="num">ROAS</th></tr></thead>`;
  const pl = B ? [...B.placement].filter((p) => p.spend >= 1).sort((a, b) => b.spend - a.spend) : [];
  const ag = B ? [...B.ageGender].filter((r) => r.spend >= 1) : [];
  return `
  ${B ? `<div class="grid g2 section">
    ${card('Placements', `<div class="table-wrap"><table>${head('Placement')}<tbody>${pl.map((p) => row(`${esc(p.platform.replace('_', ' '))} · ${esc(p.position.replace(/_/g, ' '))}`, p)).join('')}</tbody></table></div>`, `${esc(B.window.since)} → ${esc(B.window.until)}`)}
    ${card('Age and gender', `<div class="table-wrap"><table>${head('Segment')}<tbody>${ag.map((r) => row(`${esc(r.gender)} ${esc(r.age)}`, r)).join('')}</tbody></table></div>
      <div class="table-wrap" style="margin-top:10px"><table>${head('Device')}<tbody>${B.device.map((d) => row(esc(d.device), d)).join('')}</tbody></table></div>`, 'Meta-attributed purchases')}
  </div>` : ''}
  ${O ? `<div class="section">${card(`Meta's recommendations (opportunity score ${esc(O.score)}/100)`, `${[...O.recs].sort((a, b) => b.points - a.points).map((r) => `<div class="action"><div class="p p2">+${esc(r.points)}</div><div class="area">Meta</div><div><b>${esc(r.title)}</b><div class="small muted">${esc(r.lift)} · <a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">Open in Ads Manager</a></div></div></div>`).join('')}
    ${BM.length ? `<p class="small muted" style="margin-top:10px">CTR vs similar advertisers: ${BM.map((b) => `${esc(b.name)} <b class="${b.vsBenchmark >= 0 ? 'c-good' : 'c-bad'}">${b.vsBenchmark >= 0 ? '+' : ''}${pct(b.vsBenchmark, 0)}</b>`).join(' · ')}</p>` : ''}
    <p class="small muted">Meta's suggestions favour more spend and automation. Weigh them against your MER and the Refresh System; nothing here is applied automatically.</p>`, 'from the Meta connector')}</div>` : ''}`;
}

function refreshTable(M) {
  if (!M.refresh.length) return empty('No active campaigns.');
  return `<div class="table-wrap"><table><thead><tr><th>Campaign</th><th class="num">Healthy ads</th><th class="num">Heroes</th><th>Status</th></tr></thead><tbody>
    ${M.refresh.map((r) => `<tr><td class="name">${esc(r.name)}<div class="small muted">${money(r.budget)}/day → ${r.band.min}–${r.band.max} ads</div></td>
      <td class="num">${r.survivors} / ${r.launched}</td><td class="num">${r.heroes}</td>
      <td>${r.needTopUp ? badge(`Add ${r.add}`, 'bad') : badge('OK', 'good')}<div class="small muted">${esc(r.reason)}</div></td></tr>`).join('')}
    </tbody></table></div><p class="small muted">Top up when there are no heroes and under 30% of the batch remains, or fewer ads than the budget supports. New ads reset learning, so add in batches.</p>`;
}

// ============================================================ CREATIVE
function creativeSection(M, state) {
  const cr = M.creative;
  if (!cr.ranked.length && !cr.fields.some((f) => f.rows.length)) {
    return `<div class="section">${card('Creative', empty(`Needs ads with spend. Name ads as <code>${state.naming.fields.join(state.naming.separator)}</code> to group results.`))}</div>`;
  }
  const briefEntries = Object.entries(cr.brief);
  const brief = briefEntries.length ? `<div class="kpis k3">${briefEntries.map(([k, v]) => kpi(esc(k), esc(v))).join('')}</div>
    <p class="small muted">Lowest CPP value per naming field (needs ≥ one good CPP of spend). Use this as the starting brief for the next batch, and vary the <b>${esc(state.naming.fields[0])}</b>.</p>`
    : '<p class="muted">Not enough named ads with spend to build a brief yet.</p>';

  const fieldCards = cr.fields.filter((f) => f.rows.length).map((f, i) => card(`By ${esc(f.field)}`, `
    <div class="chart-box short"><canvas id="ch-attr-${i}"></canvas></div>
    <table><thead><tr><th>${esc(f.field)}</th><th class="num">Ads</th><th class="num">Spend</th><th class="num">CPP</th><th class="num">ROAS</th><th class="num">CTR</th><th class="num">Hook</th></tr></thead><tbody>
    ${f.rows.map((r) => `<tr><td>${esc(r.value)}${f.best && r.value === f.best.value ? ' ' + badge('best', 'good') : ''}${f.worst && r.value === f.worst.value ? ' ' + badge('worst', 'bad') : ''}</td>
      <td class="num">${r.ads}</td><td class="num">${money(r.spend)}</td><td class="num">${r.cpp != null ? money(r.cpp) : '—'}</td>
      <td class="num">${mult(r.roas)}</td><td class="num">${pct(r.ctr, 2)}</td><td class="num">${r.hookRate != null ? pct(r.hookRate, 0) : '—'}</td></tr>`).join('')}
    </tbody></table>`, 'CPP, lower is better')).join('');

  const adRow = (a) => `<tr><td>${a.thumb ? `<img class="thumb" src="${esc(a.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<div class="thumb ph">—</div>'}</td>
    <td class="name">${esc(a.name)}<div class="small muted">${a.funnel}</div></td><td class="num">${a.range.cpp != null ? money(a.range.cpp) : `<span class="c-bad">0 sales</span><div class="small muted">${money(a.range.spend)} spent</div>`}</td><td class="num">${mult(a.range.roas)}</td>
    <td class="num">${pct(a.range.ctr, 2)}</td><td>${badge(a.marvel.label, a.marvel.tone)}</td></tr>`;
  const head = '<thead><tr><th></th><th>Ad</th><th class="num">CPP</th><th class="num">ROAS</th><th class="num">CTR</th><th></th></tr></thead>';

  const flagCounts = {};
  for (const a of M.ads.filter((x) => x.active)) for (const fl of a.flags) flagCounts[fl.k] = (flagCounts[fl.k] || 0) + 1;
  const FLAG_TEXT = {
    hook: 'weak hooks → rework first 3 seconds / thumbnails', hold: 'viewers drop after the hook → shorter edits, product earlier',
    ctr: 'low click intent → sharper headline, gift angle, reason to buy now', cvr: 'clicks not converting → match landing page to the ad',
    checkout: 'carts abandoned → shipping cost, delivery time, trust', fatigue: 'frequency fatigue → refresh creative',
  };
  const flagHtml = Object.keys(flagCounts).length
    ? `<ul class="steps">${Object.entries(flagCounts).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<li><b>${n} ad${n > 1 ? 's' : ''}</b>: ${FLAG_TEXT[k]}</li>`).join('')}</ul>`
    : '<p class="muted">No creative issues flagged on active ads.</p>';

  return `
  <div class="grid g2 section">
    ${card('Next creative batch: brief', brief, 'from naming convention')}
    ${card('What the creative is telling you', flagHtml + (cr.unnamed.length ? `<p class="small muted">${cr.unnamed.length} ad(s) ignored because their names don't follow the convention.</p>` : ''), 'active ads')}
  </div>
  <div class="grid g2 section">${fieldCards}</div>
  <div class="grid g2 section">
    ${card('Top creatives', `<div class="table-wrap"><table>${head}<tbody>${cr.top.map(adRow).join('')}</tbody></table></div>`, 'lowest CPP, range')}
    ${card('Bottom creatives', `<div class="table-wrap"><table>${head}<tbody>${cr.bottom.map(adRow).join('')}</tbody></table></div>`, 'highest CPP, range')}
  </div>`;
}
ads.mount = (M) => {
  M.creative.fields.filter((f) => f.rows.length).forEach((f, i) => {
    charts.barChart(`ch-attr-${i}`, f.rows.map((r) => r.value), f.rows.map((r) => r.cpp), { horizontal: true, color: '--jade' });
  });
};

// ============================================================ EMAIL (Klaviyo)
export function email(M, state) {
  const e = state.email;
  if (!e) return card('Email (Klaviyo)', empty('No Klaviyo data yet. Ask Claude to pull it through the Klaviyo connector.'));
  const flowRev = sum(e.flows, (f) => f.revenue), campRev = sum(e.campaigns, (c) => c.revenue);
  const campRecipients = sum(e.campaigns, (c) => c.recipients);
  const last = e.campaigns.map((c) => c.sendDate).sort().pop();
  const daysSince = last ? Math.round((new Date(today()) - new Date(last)) / 864e5) : null;
  const openRate = (list) => safeDiv(sum(list, (c) => c.opens), sum(list, (c) => c.delivered));

  const flags = [];
  if (daysSince > 21) flags.push({ tone: 'bad', text: `No campaign for ${daysSince} days (last sent ${last}).` });
  for (const f of e.flows.filter((x) => x.status !== 'live' && x.revenue > 0))
    flags.push({ tone: 'warn', text: `"${f.name}" is ${f.status} but made ${money(f.revenue)} from ${f.orders} orders. Check it was switched off on purpose.` });
  const sunset = e.flows.find((f) => /unengaged|sunset/i.test(f.name));
  if (sunset && sunset.status !== 'live') flags.push({ tone: 'warn', text: `"${sunset.name}" is off. Turn it on before big sends so dead addresses stop dragging down inbox placement.` });
  for (const f of e.flows.filter((x) => x.recipients >= 50 && safeDiv(x.bounces, x.recipients) > 0.02))
    flags.push({ tone: 'bad', text: `"${f.name}" bounces ${pct(safeDiv(f.bounces, f.recipients), 1)} (healthy is under 2%). The signup form may be collecting fake emails.` });
  const whole = e.campaigns.filter((c) => /whole list/i.test(c.audience)), engaged = e.campaigns.filter((c) => /engaged/i.test(c.audience));
  if (whole.length && engaged.length && openRate(whole) < openRate(engaged) * 0.7)
    flags.push({ tone: 'warn', text: `Sends to the whole list open at ${pct(openRate(whole), 0)} vs ${pct(openRate(engaged), 0)} for engaged segments. Send campaigns to engaged segments.` });

  const flowRows = [...e.flows].sort((a, b) => b.revenue - a.revenue).map((f) => `<tr>
    <td class="name"><b>${esc(f.name)}</b></td><td>${badge(f.status, f.status === 'live' ? 'good' : 'warn')}</td>
    <td class="num">${num(f.recipients)}</td><td class="num">${pct(safeDiv(f.opens, f.delivered), 0)}</td><td class="num">${pct(safeDiv(f.clicks, f.delivered), 1)}</td>
    <td class="num">${num(f.orders)}</td><td class="num"><b>${money(f.revenue)}</b></td><td class="num">${money(safeDiv(f.revenue, f.recipients), 2)}</td></tr>`).join('');
  const campRows = [...e.campaigns].sort((a, b) => b.sendDate.localeCompare(a.sendDate)).map((c) => `<tr>
    <td class="num">${esc(c.sendDate)}</td><td class="name"><b>${esc(c.name)}</b><div class="small muted">${esc(c.audience)}</div></td>
    <td class="num">${num(c.recipients)}</td><td class="num">${pct(safeDiv(c.opens, c.delivered), 0)}</td><td class="num">${pct(safeDiv(c.clicks, c.delivered), 1)}</td>
    <td class="num">${num(c.orders)}</td><td class="num">${c.revenue ? money(c.revenue) : '<span class="muted">$0</span>'}</td></tr>`).join('');

  return `
  <div class="kpis">
    ${kpi('Email revenue', money(flowRev + campRev), esc(e.period))}
    ${kpi('Flows (automated)', money(flowRev), `${pct(safeDiv(flowRev, flowRev + campRev), 0)} of email revenue`, 'c-good')}
    ${kpi('Campaigns (one-off)', money(campRev), `${money(safeDiv(campRev, campRecipients), 2)} per recipient`)}
    ${kpi('Last campaign', daysSince != null ? `${daysSince} days ago` : '—', esc(last || ''), daysSince > 21 ? 'c-bad' : '')}
  </div>
  ${flags.length ? `<div class="section">${card('What to fix', flags.map((f) => `<div class="diag ${f.tone}">${esc(f.text)}</div>`).join(''))}</div>` : ''}
  <div class="section">${card('Flows', `<div class="table-wrap"><table><thead><tr><th>Flow</th><th>Status</th><th class="num">Recipients</th><th class="num">Open</th><th class="num">Click</th><th class="num">Orders</th><th class="num">Revenue</th><th class="num">Per recipient</th></tr></thead><tbody>${flowRows}</tbody></table></div>`, 'Klaviyo, Placed Order conversions')}</div>
  <div class="section">${card('Campaigns', `<div class="table-wrap"><table><thead><tr><th class="num">Sent</th><th>Campaign</th><th class="num">Recipients</th><th class="num">Open</th><th class="num">Click</th><th class="num">Orders</th><th class="num">Revenue</th></tr></thead><tbody>${campRows}</tbody></table></div>
    <p class="small muted">Klaviyo counts an order when the buyer clicked an email first, so some of these orders Meta also claims. Open rates are inflated by Apple Mail privacy; trust clicks and revenue more.</p>`)}</div>`;
}

// ============================================================ ACTION PLAN + EXPERIMENTS
function movesCard(M, ui) {
  const done = ui.done || new Set();
  const list = M.actions.map((a) => {
    const key = a.text;
    return `<div class="action ${done.has(key) ? 'done' : ''}"><div class="p p${a.priority}">P${a.priority}</div><div class="area">${a.area}</div>
      <div><label class="t"><input type="checkbox" data-done="${esc(key)}" ${done.has(key) ? 'checked' : ''}><b>${esc(a.text)}</b></label><div class="small muted">${a.why}</div></div></div>`;
  }).join('');
  return card('Action plan: today\'s moves', list || empty('Nothing to do. Check back after more data.'), 'P1 = do today · P2 = this week · P3 = next batch');
}

function experiments(state, ui) {
  const ex = state.experiments || [];
  const exRows = ex.map((e, i) => `<tr><td>${esc(e.date)}</td><td><b>${esc(e.metric)}</b><div class="small muted">${esc(e.data)} vs ${esc(e.benchmark)}</div></td>
    <td class="small">If ${esc(e.hypothesisIf)} then ${esc(e.hypothesisThen)}<div class="muted">Action: ${esc(e.action)}</div></td>
    <td class="small">${esc(e.result || '—')}<div>${e.outcome ? badge(e.outcome, e.outcome.startsWith('Proven') ? 'good' : e.outcome.startsWith('Keep') ? 'warn' : 'bad') : ''}</div></td>
    <td><button class="btn small" data-act="ex-edit" data-i="${i}">Edit</button> <button class="btn danger small" data-act="ex-del" data-i="${i}">×</button></td></tr>`).join('');

  const e = ui.editingEx != null ? ex[ui.editingEx] : {};
  const field = (k, label, ph = '') => `<div class="form-row"><label>${label}</label><input type="text" data-ex="${k}" value="${esc(e?.[k] || '')}" placeholder="${esc(ph)}"></div>`;

  return `
  <div class="grid g2 section">
    ${card('New experiment', `
      ${field('metric', 'My metric is…', 'e.g. CTR on TOF')}
      ${field('data', 'My data', 'e.g. 0.4%')}
      ${field('benchmark', 'Benchmark', 'e.g. > 0.5%')}
      ${field('insight', 'I think it might be because…', 'e.g. images show the stone too small')}
      ${field('hypothesisIf', 'My hypothesis is that if…', 'e.g. we lead with close-up video of the jade')}
      ${field('hypothesisThen', '…then', 'e.g. CTR rises above 0.8%')}
      ${field('action', 'Action / input / duration', 'e.g. 4 new video ads, $40/day, 7 days')}
      ${field('measure', 'How I will know it worked', 'e.g. TOF CTR and CPP after 7 days')}
      ${field('result', 'Result from test', '')}
      <div class="form-row"><label>Next steps</label><select data-ex="outcome">
        ${['', 'Proven: problem solved', 'Keep hypothesis: more testing', 'Problem persists: new hypothesis'].map((o) => `<option ${e?.outcome === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
      <div style="margin-top:10px;display:flex;gap:8px"><button class="btn primary" data-act="ex-save">${ui.editingEx != null ? 'Update' : 'Save'} experiment</button>${ui.editingEx != null ? '<button class="btn" data-act="ex-cancel">Cancel</button>' : ''}</div>
      <p class="small muted">Ask: What don't I see? Am I thinking about this correctly? Is there anything else? (Liftoff: The Calibrate Session)</p>`, 'the scientific method')}
    ${card('Experiment log', ex.length ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Metric</th><th>Hypothesis</th><th>Result</th><th></th></tr></thead><tbody>${exRows}</tbody></table></div>` : empty('No experiments yet.'))}
  </div>`;
}

// ============================================================ COSTS
export function costs(M, state) {
  const c = state.costs, t = state.targets, u = M.unit, g = M.goals;
  const row = (bind, label, type, hint = '', step = 'any') => {
    const [sec, key] = bind.split('.');
    const v = state[sec][key];
    const shown = type === 'pct' ? +(v * 100).toFixed(4) : v;
    return `<div class="form-row"><label>${label}${hint ? `<span class="hint">${hint}</span>` : ''}</label>
      <div><input type="number" step="${step}" data-bind="${bind}" data-type="${type}" value="${shown}"> <span class="small muted">${type === 'pct' ? '%' : '$'}</span></div></div>`;
  };
  const list = (key, title) => `<h3 style="margin:14px 0 8px">${title}</h3>
    ${c[key].map((x, i) => `<div class="list-row"><input type="text" data-list="${key}" data-i="${i}" data-k="name" value="${esc(x.name)}">
      <input type="number" step="any" data-list="${key}" data-i="${i}" data-k="amount" value="${x.amount}">
      <button class="btn danger" data-act="list-del" data-list="${key}" data-i="${i}" title="Remove">×</button></div>`).join('')}
    <button class="btn" data-act="list-add" data-list="${key}">+ Add line</button>
    <div class="small muted" style="margin-top:6px">Total ${money(c[key].reduce((s, x) => s + (+x.amount || 0), 0))} / month</div>`;

  return `
  <div class="grid g2">
    ${card('Variable costs (per order)', `
      ${row('costs.cogsPct', 'Product cost (COGS)', 'pct', '% of net sales. Model estimate 30%. Replace with landed cost ÷ price.')}
      ${row('costs.shippingPerOrder', 'Outbound shipping', 'money', 'AusPost parcel with tracking')}
      ${row('costs.packagingPerOrder', 'Packaging', 'money', 'Box, pouch, card, filler')}
      ${row('costs.paymentPct', 'Payment processing', 'pct', 'Shopify Payments AU online: 1.75%')}
      ${row('costs.paymentFixed', 'Payment fixed fee', 'money', '$0.30 per order')}
      ${row('costs.otherPerOrder', 'Other per order', 'money', 'Pick & pack, inserts, gift with purchase')}
      ${row('costs.returnsPct', 'Extra returns cost', 'pct', 'Beyond Shopify sales reversals')}
      ${row('costs.gstPct', 'GST', 'pct', '0 if not registered. 9.09% if prices include GST.')}
      ${list('otherMarketing', 'Other marketing per month')}
    `, 'from your Financial Model')}
    ${card('Fixed costs & targets', `
      ${list('fixed', 'Fixed costs per month')}
      <h3 style="margin:18px 0 8px">Targets</h3>
      <div class="diag good">${idealMerLine(g)}<div class="small muted">Ceiling ${pct(g.merCeiling)} (profit ${pct(t.idealProfitMin, 0)}) · floor ${pct(g.merFloor)} (profit ${pct(t.idealProfitMax, 0)}) · break-even ${pct(g.breakEvenMer)}</div></div>
      ${row('targets.targetProfitPct', 'Ideal profit', 'pct', 'Profit before overheads the ideal MER is built on')}
      ${row('targets.idealProfitMin', 'Lowest acceptable profit', 'pct', 'Sets the MER ceiling (pull back above it)')}
      ${row('targets.idealProfitMax', 'Highest profit target', 'pct', 'Sets the MER floor')}
      ${row('targets.targetMerOverride', 'Ideal MER override', 'pct', '0 = use the formula above')}
      ${row('targets.monthlyRevenueTarget', 'Monthly revenue target', 'money')}
      ${row('targets.targetAOV', 'Target AOV', 'money')}
      ${row('targets.targetCR', 'Target conversion rate', 'pct', 'Orders ÷ sessions')}
      ${row('targets.idealCppOverride', 'Ideal CPP override', 'money', '0 = AOV × ideal MER')}
    `)}
  </div>
  <div class="section">${card('Unit economics (selected range)', `<div class="kpis">
    ${kpi('Revenue per order (AOV)', money(u.aov))}
    ${kpi('Variable cost + tax per order', money(u.aov - u.contribPerOrder))}
    ${kpi('Contribution per order before ads', money(u.contribPerOrder))}
    ${kpi('Break-even MER', pct(u.breakEvenMER), 'ads can take this share of revenue')}
    ${kpi('Break-even ROAS', mult(u.breakEvenROAS))}
    ${kpi('Target ROAS', mult(u.targetROAS), `= 1 ÷ ideal MER ${pct(g.targetMer, 0)}`)}
    ${kpi('Ideal CPP', money(u.idealCpp), 'AOV × ideal MER')}
    ${kpi('Profit per order after ads', money(u.profitPerOrder))}
  </div>`)}</div>`;
}

// ============================================================ SETTINGS / DATA
export function settings(M, state, ui) {
  const s = state.settings;
  const src = state.data?.source || {};
  const text = (key, label, hint = '', type = 'text') => `<div class="form-row"><label>${label}${hint ? `<span class="hint">${hint}</span>` : ''}</label>
    <input type="${type}" data-set="${key}" value="${esc(s[key])}" autocomplete="off" spellcheck="false"></div>`;

  return `
  <div class="grid g2">
    ${card('Meta Ads (live)', `
      ${text('metaToken', 'Access token', 'Needs ads_read. Stored only in this browser.', 'password')}
      ${text('metaAccountId', 'Ad account ID', 'Numbers only, without act_')}
      ${text('metaApiVersion', 'Graph API version', 'e.g. v23.0')}
      ${text('metaAttribution', 'Attribution windows', 'Blank = account default. e.g. 7d_click,1d_view')}
      <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" data-act="meta-test">Test connection</button>
        <button class="btn primary" data-act="load-live">Load live data</button>
      </div>
      <div class="status-line" id="meta-status">${ui.metaStatus || ''}</div>
      <details style="margin-top:12px"><summary>How to get a token (10 minutes, once)</summary><ol class="steps small">
        <li>Go to <b>business.facebook.com → Settings → Users → System users</b>. Add a system user (Admin).</li>
        <li><b>Assign assets</b>: the Serenity ad account, permission "View performance".</li>
        <li>Click <b>Generate token</b>, pick (or create at developers.facebook.com) an app, tick <code>ads_read</code>, expiry "Never".</li>
        <li>Paste the token above. Test connection. Load live data.</li>
      </ol></details>`, src.meta === 'api' ? 'connected' : '')}
    ${card('Shopify', `
      <p class="small muted" style="margin-top:0">Shopify blocks direct browser calls to its Admin API, so either upload exports or run the small proxy in <code>worker/</code>.</p>
      <div class="drop" data-drop="shopify">Drop Shopify CSVs here, or <label class="btn">choose files<input type="file" accept=".csv" multiple hidden data-file="shopify"></label>
        <div class="small" style="margin-top:6px">Analytics → Reports → <b>Sales over time</b> and <b>Sessions over time</b> (by day), or Orders → Export</div></div>
      <details style="margin-top:12px"><summary>Live via proxy (optional)</summary>
        ${text('shopifyProxyUrl', 'Proxy URL', 'Your Cloudflare Worker URL')}
        ${text('shopifyProxyKey', 'Proxy key', 'The DASHBOARD_KEY you set on the worker', 'password')}
        <p class="small muted">See docs/setup.md → "Live proxy". "Load live data" then pulls orders from the proxy.</p>
      </details>
      <div class="status-line" id="shop-status">${ui.shopStatus || ''}</div>`)}
  </div>
  <div class="grid g2 section">
    ${card('Imports', `
      <div class="drop" data-drop="meta">Meta Ads Manager exports (CSV) <label class="btn">choose files<input type="file" accept=".csv" multiple hidden data-file="meta"></label>
        <div class="small" style="margin-top:6px">Export the <b>Ads</b> tab twice: last ${M.win.cpp} days (CPP) and last ${M.win.freq} days (frequency), with <b>Include summary row</b> ticked. Each file is placed by its Reporting starts/ends dates. Add Campaign name and Ad set name columns to split by campaign.</div></div>
      <div class="drop" data-drop="model" style="margin-top:10px">Serenity Financial Model (.xlsx) <label class="btn">choose file<input type="file" accept=".xlsx" hidden data-file="model"></label>
        <div class="small" style="margin-top:6px">Fills costs from the Assumptions tab and monthly history from Historicals.</div></div>
      <div class="status-line" id="import-status">${ui.importStatus || ''}</div>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" data-act="load-demo">Load demo data</button>
        <button class="btn danger" data-act="clear-data">Clear loaded data</button>
      </div>`)}
    ${card('Assessment settings', `
      <div class="form-row"><label>Long consideration period<span class="hint">Art and gifts: CPP over 7 days (sale 5) instead of 4 (sale 3)</span></label><input type="checkbox" data-setbool="longConsideration" ${s.longConsideration ? 'checked' : ''}></div>
      <div class="form-row"><label>Judge ads by<span class="hint">ROAS suits a wide price range: an expensive piece counts for more</span></label><select data-set="judgeBy">${[['cpp', 'CPP'], ['roas', 'ROAS']].map(([v, l]) => `<option value="${v}" ${(s.judgeBy || 'cpp') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="form-row"><label>SuperHero reach multiple<span class="hint">Reach vs the campaign's median ad reach</span></label><input type="number" step="0.1" data-setnum="superHeroReachMultiple" value="${s.superHeroReachMultiple}"></div>
      <div class="form-row"><label>Ad naming separator</label><input type="text" data-naming="separator" value="${esc(state.naming.separator)}" style="width:80px"></div>
      <div class="form-row"><label>Ad naming fields<span class="hint">Comma separated, in order. First is the free-text concept.</span></label><input type="text" data-naming="fields" value="${esc(state.naming.fields.join(', '))}"></div>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" data-act="export-config">Export settings (no tokens)</button>
        <label class="btn">Import settings<input type="file" accept=".json" hidden data-file="config"></label>
      </div>`)}
  </div>`;
}
