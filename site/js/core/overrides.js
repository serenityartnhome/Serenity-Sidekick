// Manual per-day inputs from the Daily profit sheet's "Edit daily inputs" panel. The pulled
// data stays the source of truth: a field only changes when an override is typed in, and
// clearing the field goes back to the automated value.
//
// state.overrides = { 'YYYY-MM-DD': { revenue, exTax, orders, newOrders, items, sessions,
//                                     meta, google, other, product, shipping, note } }

export const FIELDS = {
  revenue: 'Revenue', exTax: 'Revenue ex tax', orders: 'Orders', newOrders: 'New customer orders',
  items: 'Items sold', sessions: 'Store sessions', meta: 'Meta ad spend', google: 'Google ad spend',
  other: '(Additional paid channel)', product: 'Product cost', shipping: 'Shipping cost',
};

const has = (o, k) => o && Number.isFinite(o[k]);

// Shopify / Meta day rows with the overrides that the engine understands patched in, so
// every tab follows them. Cost overrides and extra ad channels are read by the profit sheet.
export function withOverrides(data, overrides) {
  if (!data || !overrides || !Object.keys(overrides).length) return data;
  const shop = new Map((data.shopifyDaily || []).map((d) => [d.date, d]));
  const meta = new Map((data.metaDaily || []).map((d) => [d.date, d]));
  for (const [date, o] of Object.entries(overrides)) {
    if (['revenue', 'orders', 'newOrders', 'sessions'].some((k) => has(o, k))) {
      const s = { date, orders: 0, gross: 0, discounts: 0, returns: 0, net: 0, shipping: 0, taxes: 0, total: 0, sessions: 0, newCustomers: 0, returningCustomers: 0, ...shop.get(date) };
      if (has(o, 'revenue')) {
        // Scale net sales with revenue so product cost (a % of net) follows the override
        s.net = s.total ? s.net * (o.revenue / s.total) : o.revenue;
        s.total = o.revenue;
      }
      if (has(o, 'orders')) s.orders = o.orders;
      if (has(o, 'newOrders')) s.newCustomers = o.newOrders;
      if (has(o, 'sessions')) s.sessions = o.sessions;
      shop.set(date, s);
    }
    if (has(o, 'meta')) meta.set(date, { date, impressions: 0, linkClicks: 0, purchases: 0, purchaseValue: 0, ...meta.get(date), spend: o.meta });
  }
  const sorted = (m) => [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
  return { ...data, shopifyDaily: sorted(shop), metaDaily: sorted(meta) };
}

export const isSet = has;
