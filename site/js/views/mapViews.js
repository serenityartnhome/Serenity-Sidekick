// Map: how the business runs. The five Claude workflows, the nine stages from stock to
// profit (with this period's numbers filled in from the data pull), and the business stack.
// The content is business detail, so it lives in site/private/workflow-map.json (git-ignored).
import { esc, money, pct } from '../core/util.js';
import { card, empty, head } from '../plan/planUi.js';

const TABS = [['workflows', 'Workflows'], ['stock', 'Stock to profit'], ['stack', 'Stack and skills']];

// This period's numbers for the stages the data pull covers
function liveNumbers(M, state) {
  if (!M?.totals) return {};
  const t = M.totals, c = M.costs || {}, costs = state.costs || {};
  const per = `last ${M.days} days`;
  const ratio = (a, b) => (b ? a / b : null);
  const flows = state.email?.flows || [];
  const live = flows.filter((f) => /live/i.test(f.status || '')).length;
  return {
    attract: t.spend ? `${money(t.spend)} Meta spend, ${per}. CPM ${money(ratio(t.spend * 1000, t.impressions), 2)}, link CTR ${pct(ratio(t.linkClicks, t.impressions), 2)}, ${money(ratio(t.spend, t.linkClicks), 2)} a click` : '',
    convert: t.sessions ? `${t.sessions.toLocaleString('en-AU')} visits, ${pct(ratio(t.orders, t.sessions), 2)} convert, ${money(ratio(t.total, t.sessions), 2)} a visit (${per})` : '',
    sale: t.orders ? `${money(t.total)} from ${t.orders} orders, ${money(ratio(t.total, t.orders))} average order (${per})` : '',
    fulfil: costs.shippingPerOrder || costs.packagingPerOrder ? `Shipping ${money(costs.shippingPerOrder, 2)} and packaging ${money(costs.packagingPerOrder, 2)} an order (from Costs)` : 'Shipping and pack cost per order: add them on the Costs page',
    keep: flows.length ? `${live} of ${flows.length} Klaviyo flows live` : '',
    profit: t.total ? `MER ${pct(ratio(t.spend, t.total))}, break-even MER ${pct(M.unit?.breakEvenMER)}. Profit before overheads ${money(c.profitBeforeOverheads)} (${per})` : '',
  };
}

function workflows(map) {
  const flow = (w, i) => `<section class="card wf">
    <header><h3><span class="wf-n">${String(i + 1).padStart(2, '0')}</span>${esc(w.name)}</h3><div class="small muted">${esc(w.when)}</div></header>
    <ol class="wf-steps">${w.steps.map(([who, what, lands]) => `<li class="${lands ? 'lands' : ''}"><b>${esc(who)}</b><span>${esc(what)}</span></li>`).join('')}</ol>
    <div class="wf-foot small">
      ${w.does ? `<div><span class="eyebrow">Claude does</span>${esc(w.does)}</div>` : ''}
      <div><span class="eyebrow">Goal</span>${esc(w.goal)}</div>
      <div><span class="eyebrow">Coming next</span>${esc(w.next)}</div>
      <div><span class="eyebrow">Services</span>${esc(w.services)}${w.tab ? ` · <button class="linkish" data-tab="${esc(w.tab)}">Open in the dashboard</button>` : ''}</div>
    </div></section>`;
  return `${map.workflows.map(flow).join('')}
    ${map.underneath ? card('Running underneath everything', `<p class="small" style="margin:0">${esc(map.underneath)}</p>`) : ''}`;
}

function stock(map, nums) {
  const stage = (s, i) => {
    const live = s.live && nums[s.live];
    const note = live || s.note || '';
    return `<section class="card st${live ? ' has-live' : ''}">
      <header><h3><span class="wf-n">${String(i + 1).padStart(2, '0')}</span>${esc(s.name)}</h3></header>
      <p class="small muted" style="margin:0 0 10px">${esc(s.what)}</p>
      <ul class="st-steps">${s.steps.map(([a, b]) => `<li><b>${esc(a)}</b><span class="small muted">${esc(b)}</span></li>`).join('')}</ul>
      <div class="st-num small"><span class="eyebrow">${live ? 'Your numbers, live' : 'Your numbers'}</span>${note ? esc(note) : '<span class="muted">Not in the data pull yet</span>'}</div>
    </section>`;
  };
  return `<div class="st-grid">${map.stages.map(stage).join('')}</div>
    ${card('The daily equation', `<p class="small" style="margin:0 0 8px">Revenue, less variable costs (product, shipping, pick and pack, packaging, merchant fees), less ad spend, equals profit. Profit has to stay positive every month.</p>
      <p class="small muted" style="margin:0">When profit is thin, look at the attract side (CPM, CTR, cost per click), the convert side (revenue per visit, average order, conversion rate) and the margin side (price, landed cost, shipping). Keep feeds back into Attract: a returning customer costs nothing in ads.</p>`)}`;
}

function stack(map) {
  const group = (title, rows) => `<div class="sk-group"><div class="eyebrow">${esc(title)}</div>${rows.map(([n, d]) => `<div class="mini-row"><b>${esc(n)}</b><span class="small muted">${esc(d)}</span></div>`).join('')}</div>`;
  return `<div class="grid g2">
    ${card('Services and apps', Object.entries(map.stack).map(([g, r]) => group(g, r)).join(''))}
    ${card('Claude skills', Object.entries(map.skills).map(([g, r]) => group(g, r)).join(''))}
  </div>`;
}

export function workflowMap(M, state, ui) {
  const map = ui.map;
  const tab = TABS.some(([t]) => t === ui.mapTab) ? ui.mapTab : 'workflows';
  const sub = map ? `Updated ${esc(map.updated)}. Goal ${esc(map.goal)}${map.milestones?.length ? `: ${map.milestones.map(([m, v]) => `${esc(m)} ${esc(v)}`).join(', ')}` : ''}.` : '';
  const seg = `<div class="seg" role="tablist" style="margin-bottom:18px">${TABS.map(([t, l]) => `<button role="tab" aria-selected="${t === tab}" class="${t === tab ? 'on' : ''}" data-pact="map-tab" data-v="${t}">${l}</button>`).join('')}</div>`;
  if (!map) return `${head('Plan', 'Map', 'How the business runs.')}${empty('No map yet. Put workflow-map.json in site/private/ to show the workflows, the stock-to-profit stages and the stack.')}`;
  const body = tab === 'stock' ? stock(map, liveNumbers(M, state)) : tab === 'stack' ? stack(map) : workflows(map);
  return `${head('Plan', 'Map', sub)}${seg}${body}`;
}
