// Run: node --test tests/
// Exercises the Shopify proxy worker against a mocked Admin API.
import test from 'node:test';
import assert from 'node:assert/strict';

const order = (createdAt, extra = {}) => ({
  createdAt, cancelledAt: null, test: false,
  subtotalPriceSet: { shopMoney: { amount: '180.0' } },
  totalDiscountsSet: { shopMoney: { amount: '20.0' } },
  totalShippingPriceSet: { shopMoney: { amount: '10.0' } },
  totalTaxSet: { shopMoney: { amount: '0' } },
  totalPriceSet: { shopMoney: { amount: '190.0' } },
  totalRefundedSet: { shopMoney: { amount: '0' } },
  ...extra,
});

globalThis.fetch = async () => ({
  ok: true,
  json: async () => ({
    data: {
      orders: {
        pageInfo: { hasNextPage: false },
        nodes: [
          order('2026-10-01T23:30:00Z'),                                    // 2 Oct in Brisbane
          order('2026-10-02T01:00:00Z', { cancelledAt: '2026-10-02T02:00:00Z' }), // skipped
          order('2026-10-03T01:00:00Z', { test: true }),                    // skipped
        ],
      },
    },
  }),
});

const { default: worker } = await import('../worker/src/index.js');
const env = { SHOPIFY_SHOP: 'x.myshopify.com', SHOPIFY_ADMIN_TOKEN: 't', DASHBOARD_KEY: 'k', ALLOWED_ORIGINS: 'https://me.github.io' };
const req = (key, qs = '?since=2026-10-01&until=2026-10-07') =>
  new Request(`https://w.dev/${qs}`, { headers: { 'X-Dashboard-Key': key, Origin: 'https://me.github.io' } });

test('rejects a wrong dashboard key', async () => {
  const r = await worker.fetch(req('wrong'), env);
  assert.equal(r.status, 401);
});

test('rejects malformed dates', async () => {
  const r = await worker.fetch(req('k', '?since=yesterday&until=2026-10-07'), env);
  assert.equal(r.status, 400);
});

test('returns daily totals in store timezone, skipping cancelled and test orders', async () => {
  const r = await worker.fetch(req('k'), env);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://me.github.io');
  const { daily } = await r.json();
  assert.deepEqual(daily, [{ date: '2026-10-02', orders: 1, gross: 200, discounts: -20, returns: 0, net: 180, shipping: 10, taxes: 0, total: 190 }]);
});
