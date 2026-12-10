// Reads the shop inbox from this browser, read-only, when someone presses Check email.
// Google asks which account and for permission; the key it gives back lasts an hour, stays in
// memory and is never saved. Only the customer cards made from it go to Supabase.
import { GMAIL } from '../core/config.js';
import { threadToInquiry } from '../plan/inquiries.js';

const GSI = 'https://accounts.google.com/gsi/client';
const API = 'https://gmail.googleapis.com/gmail/v1/users/me/';
const HINT_KEY = 'serenity-inbox';   // which inbox was used last, on this browser only
let token = null;   // { value, until }

let loading = null;
export function loadGoogle() {
  loading ||= new Promise((ok, bad) => {
    const s = Object.assign(document.createElement('script'), { src: GSI, async: true });
    s.onload = ok; s.onerror = () => { loading = null; bad(new Error('Could not reach Google. Check the connection and try again.')); };
    document.head.append(s);
  });
  return loading;
}

async function getToken() {
  if (token && token.until > Date.now()) return token.value;
  await loadGoogle();
  let hint = '';
  try { hint = localStorage.getItem(HINT_KEY) || ''; } catch { /* unavailable */ }
  return new Promise((ok, bad) => {
    google.accounts.oauth2.initTokenClient({
      client_id: GMAIL.clientId, scope: 'https://www.googleapis.com/auth/gmail.readonly', login_hint: hint || undefined,
      callback: (r) => {
        if (r.error) return bad(new Error(r.error === 'access_denied' ? 'Google was not given permission to read the inbox.' : r.error_description || r.error));
        token = { value: r.access_token, until: Date.now() + (r.expires_in - 60) * 1000 };
        ok(token.value);
      },
      error_callback: (e) => bad(new Error(e.type === 'popup_failed_to_open' ? 'The Google window was blocked. Allow pop-ups for this page and press Check email again.' : 'The Google window was closed before it finished.')),
    }).requestAccessToken();
  });
}

async function get(path) {
  const res = await fetch(API + path, { headers: { Authorization: `Bearer ${await getToken()}` } });
  if (res.ok) return res.json();
  const why = (await res.json().catch(() => null))?.error?.message || `error ${res.status}`;
  if (res.status === 401) token = null;
  throw new Error(`Gmail: ${why}`);
}

const decode = (data) => new TextDecoder().decode(Uint8Array.from(atob(data.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
// The plain text of a message; an HTML-only one has its tags removed
export function bodyText(part) {
  const find = (p, type) => (p.mimeType === type && p.body?.data ? p : (p.parts || []).map((x) => find(x, type)).find(Boolean));
  const plain = find(part, 'text/plain');
  if (plain) return decode(plain.body.data);
  const html = find(part, 'text/html');
  return html ? new DOMParser().parseFromString(decode(html.body.data).replace(/<(br|\/p|\/div|\/tr|\/h\d)\b[^>]*>/gi, '$&\n'), 'text/html').body.textContent : '';
}

export async function readInbox(onStep = () => {}) {
  const me = (await get('profile')).emailAddress;
  try { localStorage.setItem(HINT_KEY, me); } catch { /* ignore */ }
  const list = [];
  let page = '';
  do {
    const r = await get(`threads?maxResults=100&q=${encodeURIComponent(`in:inbox newer_than:${GMAIL.days}d -category:promotions -category:social`)}${page ? `&pageToken=${page}` : ''}`);
    list.push(...(r.threads || []));
    page = r.nextPageToken || '';
  } while (page && list.length < 500);
  const found = [];
  for (let i = 0; i < list.length; i += 10) {
    onStep(`Reading ${Math.min(i + 10, list.length)} of ${list.length} conversations`);
    const threads = await Promise.all(list.slice(i, i + 10).map((t) => get(`threads/${t.id}?format=full`)));
    for (const t of threads) {
      const messages = (t.messages || []).filter((m) => !(m.labelIds || []).includes('DRAFT')).map((m) => {
        const h = Object.fromEntries((m.payload.headers || []).map((x) => [x.name.toLowerCase(), x.value]));
        return { from: h.from, subject: h.subject || '', at: new Date(+m.internalDate).toISOString(), text: bodyText(m.payload) || m.snippet || '',
          bulk: !!h['list-unsubscribe'] || (!!h['auto-submitted'] && h['auto-submitted'] !== 'no') };
      });
      const q = threadToInquiry({ id: t.id, messages }, me);
      if (q) found.push(q);
    }
  }
  return found;
}
