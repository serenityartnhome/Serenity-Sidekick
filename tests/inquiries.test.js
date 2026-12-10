// Customer cards from the inbox. All people and addresses here are made up.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { threadToInquiry, mergeInbox, guessOrder, guessKind, untrackedOrders, withInquiryStatus, INQUIRY_STATUSES } from '../site/js/plan/inquiries.js';
import { readFileSync } from 'node:fs';

const ME = 'shop@example.com', NOW = '2026-12-10T00:00:00Z';
const msg = (from, text, at, extra = {}) => ({ from, text, at, subject: 'Re: A shipment from order #1001 is on the way', ...extra });

test('a customer asking for string becomes a new restring card', () => {
  const q = threadToInquiry({ id: 't1', messages: [msg('Ana B <Ana@mail.test>', 'Could I get another string?\n\nOn Tue, 14 Apr 2026 at 8:38 pm, Shop <shop@example.com> wrote:\nbroken', '2026-12-04T03:00:00Z')] }, ME);
  assert.equal(q.contact, 'ana@mail.test'); assert.equal(q.customer, 'Ana B'); assert.equal(q.order_name, '#1001');
  assert.equal(q.kind, 'Restring or resize'); assert.equal(q.last_from, 'Customer'); assert.equal(q.last_message, 'Could I get another string?');
  assert.equal(mergeInbox([], [q], NOW)[0].status, 'New');
});

test('a website form message takes the customer from the body', () => {
  const q = threadToInquiry({ id: 't2', messages: [msg('Shop (Shopify) <mailer@shopify.com>', "You received a new message from your online store's contact form.\n\nCountry Code:\nAU\n\nName:\nBen C\n\nEmail:\nben@mail.test\n\nBody:\nMy box arrived broken", '2026-12-09T00:00:00Z')] }, ME);
  assert.equal(q.customer, 'Ben C'); assert.equal(q.contact, 'ben@mail.test'); assert.equal(q.source, 'Website form'); assert.equal(q.kind, 'Damaged or wrong item');
});

test('newsletters, robots and our own mail are left out', () => {
  assert.equal(threadToInquiry({ id: 'a', messages: [msg('News <hi@brand.test>', 'Sale', NOW, { bulk: true })] }, ME), null);
  assert.equal(threadToInquiry({ id: 'b', messages: [msg('App <no-reply@app.test>', 'Receipt', NOW)] }, ME), null);
  assert.equal(threadToInquiry({ id: 'c', messages: [msg('Shop <shop@example.com>', 'Hello', NOW)] }, ME), null);
});

test('our reply moves a new card to waiting; a customer reply reopens a done one; typed work is kept', () => {
  const card = { id: '1', contact: 'Ana@mail.test', status: 'New', next_step: 'Post string', last_at: '2026-12-04T03:00:00+00:00', history: [] };
  const f = { contact: 'ana@mail.test', last_message: 'x', last_at: '2026-12-05T03:00:00Z', link: 'l', order_name: null };
  const [a] = mergeInbox([card], [{ ...f, last_from: 'Us' }], NOW);
  assert.equal(a.status, 'Waiting on customer'); assert.equal(a.next_step, 'Post string'); assert.equal(a.id, '1');
  const [b] = mergeInbox([{ ...card, status: 'Done' }], [{ ...f, last_from: 'Customer' }], NOW);
  assert.equal(b.status, 'New'); assert.equal(b.history.length, 1);
  assert.equal(mergeInbox([{ ...card, status: 'Not a customer' }], [{ ...f, last_from: 'Customer' }], NOW).length, 0);
  assert.equal(mergeInbox([{ ...card, status: 'Done', link: 'l' }], [{ ...f, last_at: card.last_at, last_from: 'Customer' }], NOW).length, 0, 'checking again changes nothing');
});

test('a thank-you neither opens nor reopens a card; a stock alert sign-up is not a message', () => {
  const f = { contact: 'ana@mail.test', last_message: 'Thankyou . Kind Regards, Ana B', last_from: 'Customer', last_at: '2026-12-05T00:00:00Z' };
  assert.equal(mergeInbox([], [f], NOW).length, 0);
  assert.equal(mergeInbox([{ id: '1', contact: f.contact, status: 'Done', last_at: '2026-12-01T00:00:00Z' }], [f], NOW)[0].status, 'Done');
  const alert = "You received a new message from your online store's contact form.\n\nForm:\nNotify me\n\nEmail:\nana@mail.test";
  assert.equal(threadToInquiry({ id: 'n', messages: [msg('Shop <mailer@shopify.com>', alert, NOW)] }, ME), null);
});

test('two threads from one customer make one card', () => {
  const f = (at) => ({ contact: 'ana@mail.test', last_from: 'Customer', last_at: at, last_message: at });
  const rows = mergeInbox([], [f('2026-12-05T00:00:00Z'), f('2026-12-01T00:00:00Z')], NOW);
  assert.equal(rows.length, 1); assert.equal(rows[0].last_message, '2026-12-05T00:00:00Z');
});

test('order numbers and kinds are read from the text', () => {
  assert.equal(guessOrder('Order no: 1425'), '#1425'); assert.equal(guessOrder('order #1623 is'), '#1623'); assert.equal(guessOrder('in 2026 I paid 1500'), null);
  assert.equal(guessKind('when can I pick up'), 'Shipping or pickup'); assert.equal(guessKind('hello'), 'Question');
});

test('unsent orders without a card are listed', () => {
  const o = (name, status) => ({ name, ship: { status } });
  assert.deepEqual(untrackedOrders([o('#1', 'UNFULFILLED'), o('#2', 'FULFILLED'), o('#3', 'UNFULFILLED')], [{ order_name: '#3' }]).map((x) => x.name), ['#1']);
});

test('status changes are logged, and the database allows every status', () => {
  const r = withInquiryStatus({ status: 'New', history: [] }, 'Done', 'Ana');
  assert.equal(r.history[0].by, 'Ana'); assert.equal(withInquiryStatus(r, 'Done', 'Ana'), r);
  const sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8').split('public.inquiries (')[1].split(');\n\n')[0];
  for (const s of INQUIRY_STATUSES) assert.ok(sql.includes(`'${s}'`), s);
});

test('the page puts people before orders and escapes what customers wrote', async () => {
  const { plan } = await import('../site/js/plan/planStore.js');
  const { inquiries } = await import('../site/js/views/inquiryViews.js');
  const was = plan.inquiries;
  plan.inquiries = [
    { id: '1', title: '#1 not sent', source: 'Shopify order', status: 'New', last_at: '2026-01-01T00:00:00Z' },
    { id: '2', title: 'Wants string', source: 'Email', status: 'New', last_at: '2026-12-04T00:00:00Z', last_message: '<img src=x onerror=alert(1)>', link: 'javascript:alert(1)' },
  ];
  const html = inquiries({}, { data: null }, {});
  plan.inquiries = was;
  assert.ok(html.indexOf('Wants string') < html.indexOf('#1 not sent'));
  assert.ok(!html.includes('<img src=x') && !html.includes('javascript:alert') && !/undefined|NaN/.test(html));
});
