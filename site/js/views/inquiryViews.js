// Customers: every open customer problem in one shared list, whoever it reached and however.
// Check email reads the shop inbox; orders not sent come from the last data pull.
import { esc, safeUrl, today } from '../core/util.js';
import { plan } from '../plan/planStore.js';
import { card, empty, head, addBtn, editBtn, badge, avatar, quickSelect } from '../plan/planUi.js';
import { daysBetween, localDay } from '../plan/planner.js';
import { INQUIRY_STATUSES, isOpen, byWaiting, untrackedOrders } from '../plan/inquiries.js';
import { loadGoogle } from '../sources/gmail.js';

const ago = (iso, day) => { const n = iso ? daysBetween(localDay(iso), day) : 0; return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; };
const old = (r, day) => r.status === 'New' && daysBetween(localDay(r.last_at || r.created_at), day) >= 3;

function problem(r, day) {
  const url = safeUrl(r.link);
  return `<article class="inq">
    <div class="inq-top">${editBtn('inquiries', r.id, r.title, 'inq-title')}<span class="small ${old(r, day) ? 'c-bad' : 'muted'}">${ago(r.last_at || r.created_at, day)}</span></div>
    <div class="small muted">${[esc(r.customer || 'No name'), esc(r.order_name || ''), esc(r.kind || ''), esc(r.source || '')].filter(Boolean).join(' · ')}</div>
    ${r.last_message && r.last_message.slice(0, 80) !== r.title ? `<p class="inq-said">${esc(r.last_message)}</p>` : ''}
    ${r.next_step ? `<p class="small"><b>Next:</b> ${esc(r.next_step)}</p>` : ''}
    <div class="inq-foot">${avatar(r.owner)}${quickSelect('inquiries', r, 'status', INQUIRY_STATUSES, `Status of ${r.title}`)}${url ? `<a class="small" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open email ↗</a>` : ''}</div>
  </article>`;
}

export function inquiries(M, state, ui) {
  const day = today(), all = plan.inquiries || [];
  const open = all.filter(isOpen).sort(byWaiting), done = all.filter((r) => r.status === 'Done').sort((a, b) => -byWaiting(a, b));
  const isOrder = (r) => r.source === 'Shopify order';
  const waiting = open.filter((r) => r.status === 'Waiting on customer');
  const people = open.filter((r) => r.status !== 'Waiting on customer' && !isOrder(r));
  // This season's orders first, oldest at the top; forgotten ones from long ago go last
  const stale = (r) => daysBetween(localDay(r.last_at || r.created_at), day) > 60;
  const unsent = open.filter((r) => r.status !== 'Waiting on customer' && isOrder(r)).sort((a, b) => stale(a) - stale(b));
  const orders = untrackedOrders(state.data?.orders, all);
  const kpi = (label, n, sub) => `<div class="kpi"><div class="label">${label}</div><div class="value">${n}</div><div class="sub">${sub}</div></div>`;
  const list = (rows, none) => rows.map((r) => problem(r, day)).join('') || empty(none);
  const track = (o) => addBtn('inquiries', 'Track it', { title: `${o.name} not sent`, order_name: o.name, kind: 'Order not sent', source: 'Shopify order', last_at: o.createdAt, owner: plan.me }, '');
  const busy = ui.inbox?.busy;
  const oldest = people[0];
  return `${head('Customers', 'Inquiries', 'Every customer waiting on us, and every order with a problem',
    `<button class="btn primary" data-pact="check-email"${busy ? ' disabled' : ''}>${busy ? 'Checking…' : 'Check email'}</button> ${addBtn('inquiries', 'Add a problem', { owner: plan.me, last_at: new Date().toISOString() }, '')}`)}
    ${busy ? `<div class="banner"><span class="spin"></span> ${esc(ui.inbox.step || 'Opening Google')}</div>` : ''}
    ${ui.inbox?.error ? `<div class="banner err">${esc(ui.inbox.error)}</div>` : ''}
    ${ui.inbox?.result ? `<div class="banner">${esc(ui.inbox.result)}</div>` : ''}
    <div class="kpis k3">${kpi('Customers to answer', people.length, oldest ? `longest wait: ${ago(oldest.last_at || oldest.created_at, day)}` : 'nobody is waiting')}
      ${kpi('Orders not sent', unsent.length + orders.length, 'to pack or sort out')}${kpi('Waiting on customer', waiting.length, 'their turn')}</div>
    ${card('Customers to answer', list(people, 'Nobody is waiting for an answer'), 'longest wait first')}
    ${card('Orders not sent', list(unsent, 'No order problems'))}
    ${card('Waiting on customer', list(waiting, 'No replies to wait for'))}
    ${orders.length ? card('Orders not sent, not tracked yet', orders.map((o) => `<div class="mini-row"><span><b>${esc(o.name)}</b> <span class="small muted">ordered ${ago(o.createdAt, day)}</span></span>${track(o)}</div>`).join(''), 'from the last data pull') : ''}
    <details class="fold" data-fold="inq-done"><summary>Done (${done.length})</summary>${done.slice(0, 50).map((r) => `<div class="mini-row"><span>${editBtn('inquiries', r.id, r.title)} <span class="small muted">${esc(r.customer || '')}</span></span>${badge('Done', 'good')}</div>`).join('') || empty('Nothing finished yet')}</details>
    <p class="small muted">Check email reads the shop inbox and website form messages, and changes nothing in Gmail. Chatty chats are added with Add a problem. Pick "Not a customer" for sales pitches and they stay away.</p>`;
}
// Google's sign-in code is fetched as the page opens, so the button's window isn't blocked
inquiries.mount = () => { loadGoogle().catch(() => {}); };
