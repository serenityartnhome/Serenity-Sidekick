// Packing and tracking: the orders still to pack and the ones already sent, with their
// tracking links. Shipped status and tracking come from the data pull (Shopify, read-only);
// nothing here changes an order.
import { esc, safeUrl, money, today, addDays } from '../core/util.js';
import { card, empty, head } from '../plan/planUi.js';
import { localDay, daysBetween } from '../plan/planner.js';

const SHIPPED = ['FULFILLED'];
const PART = ['PARTIALLY_FULFILLED', 'IN_PROGRESS'];
const dayOf = (iso) => (iso ? localDay(iso) : '');
const nice = (d) => (d ? new Date(d + 'T00:00').toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }) : '—');
const ago = (d, day) => { const n = daysBetween(d, day); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; };

export function orders(M, state) {
  const day = today();
  const all = [...(state.data?.orders || [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const costs = state.costs || {};
  const kpi = (label, value, sub = '', cls = '') => `<div class="kpi"><div class="label">${label}</div><div class="value ${cls}">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
  const title = head('Fulfil', 'Packing and tracking', 'Orders to pack, orders sent and their tracking links');
  if (!all.length) return `${title}${empty('No orders loaded yet. Press Pull data to fetch them from Shopify')}`;

  const known = all.filter((o) => o.ship);
  const who = (o) => (o.isNew ? 'New customer' : 'Returning customer');
  const row = (o, right) => `<div class="mini-row ord"><span><b>${esc(o.name)}</b><span class="small muted"> · ${money(o.value)} · ${who(o)}</span></span>${right}</div>`;
  const costKpis = `${kpi('Shipping an order', money(costs.shippingPerOrder, 2), 'from Costs')}${kpi('Packaging an order', money(costs.packagingPerOrder, 2), 'from Costs')}`;

  if (!known.length) {
    return `${title}
      <div class="banner">Packed and shipped status, and tracking links, arrive with the next data pull. Press <b>Pull data</b> to fetch them. Until then this is the list of recent orders.</div>
      <div class="kpis">${kpi('Orders, last 7 days', all.filter((o) => dayOf(o.createdAt) >= addDays(day, -6)).length)}${costKpis}</div>
      ${card('Recent orders', all.slice(0, 20).map((o) => row(o, `<span class="small muted">${nice(dayOf(o.createdAt))}</span>`)).join(''), 'newest first')}`;
  }

  const toPack = known.filter((o) => !SHIPPED.includes(o.ship.status)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));   // oldest first: pack these first
  const sent = known.filter((o) => SHIPPED.includes(o.ship.status)).sort((a, b) => (b.ship.at || b.createdAt).localeCompare(a.ship.at || a.createdAt));
  const week = sent.filter((o) => dayOf(o.ship.at || o.createdAt) >= addDays(day, -6));
  const noTrack = week.filter((o) => !o.ship.number);
  const waited = (o) => { const d = dayOf(o.createdAt), n = daysBetween(d, day); return `<span class="small ${n >= 3 ? 'c-bad' : 'muted'}">${PART.includes(o.ship.status) ? 'Part sent · ' : ''}ordered ${ago(d, day)}</span>`; };
  const track = (o) => {
    const url = safeUrl(o.ship.url), label = [o.ship.company, o.ship.number].filter(Boolean).join(' ');
    return `<span class="small"><span class="muted">sent ${nice(dayOf(o.ship.at))}</span>${label ? ` · ${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>` : esc(label)}` : ' · <span class="c-warn">no tracking number</span>'}</span>`;
  };

  return `${title}
    <div class="kpis">${kpi('To pack', toPack.length, toPack.length ? `oldest ordered ${ago(dayOf(toPack[0].createdAt), day)}` : 'all sent', toPack.length ? '' : 'c-good')}
      ${kpi('Sent, last 7 days', week.length, noTrack.length ? `${noTrack.length} without tracking` : 'all with tracking')}${costKpis}</div>
    ${card('To pack', toPack.map((o) => row(o, waited(o))).join('') || empty('Nothing to pack. Every order has been sent'), 'oldest first')}
    ${card('Sent', sent.slice(0, 25).map((o) => row(o, track(o))).join('') || empty('No sent orders in the last 60 days'), sent.length > 25 ? `latest 25 of ${sent.length}` : 'latest first')}
    <p class="small muted">As of the last data pull. Orders are packed and marked as sent in Shopify; this page only reads them. Cancelled orders are left out.</p>`;
}
