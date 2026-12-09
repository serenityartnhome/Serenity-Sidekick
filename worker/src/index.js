// Cloudflare Worker: Shopify Admin API -> daily order totals for the dashboard.
// The browser can't call the Shopify Admin API directly (CORS + the token must stay secret),
// so this worker holds the credentials and returns only daily aggregates.
//
// Secrets / vars (Cloudflare dashboard > Worker > Settings > Variables, or `wrangler secret put`):
//   SHOPIFY_SHOP          <store>.myshopify.com
//   SHOPIFY_ADMIN_TOKEN   Admin API access token (shpat_...)          — option A
//   SHOPIFY_CLIENT_ID     app client ID      } client credentials     — option B
//   SHOPIFY_CLIENT_SECRET app client secret  } (Dev Dashboard apps)
//   DASHBOARD_KEY         any long random string; paste the same value in the dashboard
//   ALLOWED_ORIGINS       https://<you>.github.io  (comma separated)
//   TIMEZONE              Australia/Brisbane (store timezone, for daily buckets)
// Required app scope: read_orders (read_all_orders for history older than 60 days).

const API_VERSION = '2025-07';

const ORDERS_QUERY = `query Orders($q: String!, $after: String) {
  orders(first: 250, after: $after, query: $q, sortKey: CREATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      createdAt
      cancelledAt
      test
      subtotalPriceSet { shopMoney { amount } }
      totalDiscountsSet { shopMoney { amount } }
      totalShippingPriceSet { shopMoney { amount } }
      totalTaxSet { shopMoney { amount } }
      totalPriceSet { shopMoney { amount } }
      totalRefundedSet { shopMoney { amount } }
    }
  }
}`;

let cachedToken = null; // { value, expires }

async function getToken(env) {
  if (env.SHOPIFY_ADMIN_TOKEN) return env.SHOPIFY_ADMIN_TOKEN;
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.value;
  const res = await fetch(`https://${env.SHOPIFY_SHOP}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: env.SHOPIFY_CLIENT_ID, client_secret: env.SHOPIFY_CLIENT_SECRET }),
  });
  if (!res.ok) throw new Error(`token exchange failed: HTTP ${res.status}`);
  const body = await res.json();
  cachedToken = { value: body.access_token, expires: Date.now() + (body.expires_in || 3600) * 1000 };
  return cachedToken.value;
}

const amt = (set) => parseFloat(set?.shopMoney?.amount || '0') || 0;

function json(body, status, cors) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors } });
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] || 'null',
      'Access-Control-Allow-Headers': 'X-Dashboard-Key',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Vary': 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (!env.DASHBOARD_KEY || req.headers.get('X-Dashboard-Key') !== env.DASHBOARD_KEY) return json({ error: 'unauthorised' }, 401, cors);

    const url = new URL(req.url);
    const since = url.searchParams.get('since');
    const until = url.searchParams.get('until');
    const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
    if (!isDate(since) || !isDate(until)) return json({ error: 'since and until must be YYYY-MM-DD' }, 400, cors);

    try {
      const token = await getToken(env);
      const tz = env.TIMEZONE || 'Australia/Brisbane';
      const toDay = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
      const days = new Map();
      let after = null;
      for (let page = 0; page < 40; page++) {
        const res = await fetch(`https://${env.SHOPIFY_SHOP}/admin/api/${API_VERSION}/graphql.json`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
          body: JSON.stringify({ query: ORDERS_QUERY, variables: { q: `created_at:>=${since} created_at:<=${until}T23:59:59`, after } }),
        });
        const body = await res.json();
        if (body.errors) throw new Error(body.errors.map((e) => e.message).join('; '));
        const { nodes, pageInfo } = body.data.orders;
        for (const o of nodes) {
          if (o.test || o.cancelledAt) continue;
          const date = toDay.format(new Date(o.createdAt));
          if (date < since || date > until) continue;
          const d = days.get(date) || { date, orders: 0, gross: 0, discounts: 0, returns: 0, net: 0, shipping: 0, taxes: 0, total: 0 };
          const subtotal = amt(o.subtotalPriceSet), disc = amt(o.totalDiscountsSet), refunded = amt(o.totalRefundedSet);
          d.orders += 1;
          d.gross += subtotal + disc;
          d.discounts -= disc;
          d.returns -= refunded;
          d.net += subtotal - refunded;
          d.shipping += amt(o.totalShippingPriceSet);
          d.taxes += amt(o.totalTaxSet);
          d.total += amt(o.totalPriceSet) - refunded;
          days.set(date, d);
        }
        if (!pageInfo.hasNextPage) break;
        after = pageInfo.endCursor;
      }
      const daily = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
      return json({ daily }, 200, cors);
    } catch (e) {
      return json({ error: e.message }, 502, cors);
    }
  },
};
