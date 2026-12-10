// Customer inquiries and order problems: one card per customer, from the first message to done.
// Pure functions only (no page, no network), so tests/inquiries.test.js can run them.

export const INQUIRY_STATUSES = ['New', 'Working on it', 'Waiting on customer', 'Done', 'Not a customer'];
export const INQUIRY_KINDS = ['Order not sent', 'Restring or resize', 'Damaged or wrong item', 'Shipping or pickup', 'Question', 'Other'];
export const INQUIRY_SOURCES = ['Email', 'Website form', 'Chatty', 'Shopify order', 'Phone or shop', 'Social'];
export const CLOSED = ['Done', 'Not a customer'];
export const isOpen = (r) => !CLOSED.includes(r.status);

const OURS_QUIET_DAYS = 21;   // a thread we answered last is only worth a new card this long
const time = (iso) => (iso ? new Date(iso).getTime() || 0 : 0);
const lower = (s) => String(s || '').trim().toLowerCase();

// Oldest waiting customer first
export const byWaiting = (a, b) => time(a.last_at || a.created_at) - time(b.last_at || b.created_at);

export function guessKind(text) {
  const t = lower(text);
  if (/re-?str(ing|ung)|\bstring\b|resiz|too (loose|tight|big|small)|snapped/.test(t)) return 'Restring or resize';
  if (/broke|damag|wrong|missing|crack|faulty|incorrect/.test(t)) return 'Damaged or wrong item';
  if (/shipp|deliver|tracking|parcel|pick ?-?up|arriv|postage/.test(t)) return 'Shipping or pickup';
  return 'Question';
}

export const guessOrder = (text) => { const m = String(text || '').match(/(?:order\s*(?:no\.?|number)?\s*:?\s*#?|#)(\d{4,5})\b/i); return m ? `#${m[1]}` : null; };

// The customer's own words, without the email they were replying to
export function ownWords(text) {
  return String(text || '').split(/\r?\n(?=On .{5,80}\bwrote:|-{5,}|From: |Sent from my|Get Outlook for|Yahoo Mail: )|\bOn .{5,120}\bwrote:/)[0].replace(/\s+/g, ' ').trim().slice(0, 400);
}

// "Ana B <ana@example.com>" -> { name, email }
export function parseFrom(from) {
  const m = String(from || '').match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1].trim(), email: lower(m[2]) } : { name: '', email: lower(from) };
}

// Shopify emails each contact form message with the customer's details in the body
export function parseContactForm(text) {
  const t = String(text || '').replace(/\r/g, '');
  if (!/contact form/i.test(t) || /\n\s*Form:\s*\n?\s*Notify me/i.test(t)) return null;   // a back-in-stock sign-up is not a message
  const field = (f) => t.match(new RegExp(`(?:^|\\n)\\s*${f}:\\s*\\n?\\s*([^\\n]+)`, 'i'))?.[1].trim() || '';
  const email = lower(field('Email'));
  return /@/.test(email) ? { name: field('Name'), email, body: (t.match(/(?:^|\n)\s*(?:Body|Message|Comment):\s*\n?([\s\S]+)$/i)?.[1] || '').trim() } : null;
}

// "Thank you so much!" needs no answer: it doesn't open or reopen a card
export const isThanks = (text) => /thank|thx|cheers/i.test(text) && !text.includes('?') && text.split(/\s+/).filter((w) => /\w/.test(w)).length <= 8;

const ROBOT = /(^|[._+-])(no-?reply|do-?not-?reply|mailer-daemon|postmaster|notifications?|newsletter|mailer|bounces?|billing|receipts?)([._+-]|@)/i;

// One email thread -> what the customer wants, or null when it isn't from a customer.
// thread: { id, messages: [{ from, replyTo, subject, at, text, bulk }] }, oldest first
export function threadToInquiry(thread, me) {
  const domain = lower(me).split('@')[1];
  const msgs = thread.messages.map((m) => {
    const form = parseContactForm(m.text);
    if (form) return { ...m, who: form, text: form.body, form: true };
    return { ...m, who: parseFrom(m.from) };
  });
  const ours = (m) => !m.form && (m.who.email === lower(me) || (domain && !/^(gmail|outlook|yahoo|icloud|hotmail)\./.test(domain) && m.who.email.endsWith(`@${domain}`)));
  const theirs = msgs.filter((m) => !ours(m) && (m.form || (!m.bulk && !ROBOT.test(m.who.email))));
  if (!theirs.length) return null;
  const said = theirs[theirs.length - 1];
  const last = msgs.filter((m) => ours(m) || theirs.includes(m)).pop();
  const words = ownWords(said.text), all = theirs.map((m) => `${m.subject} ${ownWords(m.text)}`).join(' ');
  return {
    customer: said.who.name || said.who.email.split('@')[0], contact: said.who.email, order_name: guessOrder(all), kind: guessKind(theirs.map((m) => ownWords(m.text)).join(' ')),
    source: said.form ? 'Website form' : 'Email', title: words.slice(0, 80) || said.subject || 'Message',
    last_message: words || said.subject || '', last_from: ours(last) ? 'Us' : 'Customer', last_at: last.at,
    link: `https://mail.google.com/mail/?authuser=${encodeURIComponent(me)}#all/${thread.id}`,
  };
}

export const note = (by, text, at = new Date().toISOString()) => ({ by: by || '', at, text });

// A new status goes in the card's history
export function withInquiryStatus(rec, status, by, why = '') {
  if (rec.status === status) return rec;
  return { ...rec, status, history: [...(rec.history || []), note(by, why || `Moved to ${status}`)] };
}

// What to save after reading the inbox. Each customer keeps one card: a newer message updates
// it (and reopens it when the customer wrote), so nothing the team typed is lost.
export function mergeInbox(existing, found, now = new Date().toISOString()) {
  const newest = new Map();
  for (const f of [...found].sort((a, b) => time(a.last_at) - time(b.last_at))) newest.set(f.contact, { ...f, order_name: f.order_name || newest.get(f.contact)?.order_name || null });
  const out = [];
  for (const f of newest.values()) {
    const cards = existing.filter((r) => lower(r.contact) === f.contact).sort((a, b) => isOpen(b) - isOpen(a) || time(b.last_at) - time(a.last_at));
    const cur = cards[0], thanks = f.last_from === 'Customer' && isThanks(f.last_message);
    if (!cur && thanks) continue;
    if (!cur) {
      if (f.last_from === 'Us' && time(now) - time(f.last_at) > OURS_QUIET_DAYS * 864e5) continue;
      out.push({ ...f, status: f.last_from === 'Us' ? 'Waiting on customer' : 'New', history: [note('Email', 'Added from the inbox', now)] });
      continue;
    }
    if (cur.status === 'Not a customer') continue;
    if (time(f.last_at) <= time(cur.last_at)) { if (!cur.link) out.push({ ...cur, link: f.link }); continue; }
    let next = { ...cur, last_message: f.last_message, last_from: f.last_from, last_at: f.last_at, link: f.link, order_name: cur.order_name || f.order_name };
    if (thanks) next = { ...next, history: [...(next.history || []), note('Email', 'The customer said thanks', now)] };
    else if (f.last_from === 'Customer') next = withInquiryStatus(next, 'New', 'Email', 'The customer wrote again');
    else if (cur.status === 'New') next = withInquiryStatus(next, 'Waiting on customer', 'Email', 'We replied');
    out.push(next);
  }
  return out;
}

// Orders in the last data pull that haven't been sent and have no card yet
export function untrackedOrders(orders, existing) {
  const have = new Set(existing.map((r) => r.order_name).filter(Boolean));
  return (orders || []).filter((o) => o.ship && o.ship.status !== 'FULFILLED' && !have.has(o.name));
}
