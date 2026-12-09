// Channel attribution from Shopify customer journeys: each order's first and last visit
// (source, UTM tags, landing page). Pure: (data) -> model. No DOM.
import { safeDiv, sum, median } from './util.js';

export const CHANNELS = ['Meta ads', 'Google ads', 'Organic search', 'Email', 'Social (organic / untagged)', 'AI assistants', 'Referral', 'Direct', 'No journey'];

// One visit -> one channel. Order matters: paid tags win over the referring site.
export function channelOf(v) {
  if (!v) return 'No journey';
  const src = (v.utmSource || '').toLowerCase(), med = (v.utmMedium || '').toLowerCase();
  const s = (v.source || '').toLowerCase(), camp = v.utmCampaign || '';
  const meta = /(facebook|^fb$|instagram|^ig$|meta)/;
  // Meta's URL parameters put the numeric campaign id in utm_campaign
  if ((/^(paid|cpc|ppc|paid_?social)$/.test(med) && (meta.test(src) || !src)) || /^\d{15,}$/.test(camp)) return 'Meta ads';
  if (/^(cpc|ppc|paid)$/.test(med) && /(google|bing)/.test(src)) return 'Google ads';
  if (med === 'email' || /klaviyo/.test(src) || s === 'email') return 'Email';
  if (/(chatgpt|perplexity|gemini|copilot|claude)/.test(`${s} ${src}`)) return 'AI assistants';
  if (v.sourceType === 'SEO' || /(google|bing|duckduckgo|yahoo|ecosia|yandex)/.test(s)) return 'Organic search';
  if (med === 'social' || meta.test(src) || /(facebook|instagram|tiktok|pinterest|reddit|threads|youtube)/.test(s)) return 'Social (organic / untagged)';
  if (s === 'direct' || s === 'an unknown source' || /admin\.shopify/.test(s)) return 'Direct';
  return 'Referral';
}

export const MODELS = {
  lastNonDirect: { label: 'Last non-direct click', note: 'The last visit gets the credit, unless it was a direct visit; then the first visit does. The usual analytics default.', credit: (o) => [[o.last === 'Direct' ? o.first : o.last, 1]] },
  first: { label: 'First click', note: 'The visit that first brought the shopper in gets all the credit. Shows which channels find new buyers.', credit: (o) => [[o.first, 1]] },
  last: { label: 'Last click', note: 'The final visit before buying gets all the credit. Close to Shopify\'s own channel report; favours direct and search.', credit: (o) => [[o.last, 1]] },
  linear: { label: 'Linear (first + last)', note: 'Half the credit to the first visit, half to the last.', credit: (o) => (o.first === o.last ? [[o.first, 1]] : [[o.first, 0.5], [o.last, 0.5]]) },
};

// Shopify timestamps are UTC; Brisbane is UTC+10 all year
const localDate = (iso) => new Date(new Date(iso).getTime() + 10 * 3600e3).toISOString().slice(0, 10);

export function buildAttributionModel(data) {
  const raw = data.orders || [];
  const win = data.ordersWindow || null;
  const adName = new Map((data.ads || []).map((a) => [a.id, a.name]));
  const orders = raw.filter((o) => o.value > 0).map((o) => ({
    ...o, date: localDate(o.createdAt), first: channelOf(o.firstVisit), last: channelOf(o.lastVisit),
    firstAd: channelOf(o.firstVisit) === 'Meta ads' ? o.firstVisit.utmContent : null,
  }));
  if (!orders.length) return { available: false };

  const revenue = sum(orders, (o) => o.value);
  const models = {};
  for (const [key, m] of Object.entries(MODELS)) {
    const by = {};
    for (const o of orders) for (const [ch, w] of m.credit(o)) {
      const r = (by[ch] = by[ch] || { channel: ch, orders: 0, revenue: 0, newCustomers: 0 });
      r.orders += w; r.revenue += o.value * w; r.newCustomers += (o.isNew ? 1 : 0) * w;
    }
    const rows = CHANNELS.filter((c) => by[c]).map((c) => ({ ...by[c], share: safeDiv(by[c].revenue, revenue) })).sort((a, b) => b.revenue - a.revenue);
    models[key] = { key, label: m.label, note: m.note, rows };
  }

  // Meta's own count over the same days, for comparison
  const inWin = (d) => !win || (d >= win.since && d <= win.until);
  const metaDays = (data.metaDaily || []).filter((d) => inWin(d.date));
  const spend = sum(metaDays, (d) => d.spend);
  const claimedPurchases = sum(metaDays, (d) => d.purchases), claimedValue = sum(metaDays, (d) => d.purchaseValue);
  const byModel = {};
  for (const key of Object.keys(MODELS)) {
    const row = models[key].rows.find((r) => r.channel === 'Meta ads') || { orders: 0, revenue: 0 };
    byModel[key] = { orders: row.orders, revenue: row.revenue, roas: safeDiv(row.revenue, spend) };
  }

  // Journeys
  const days = orders.filter((o) => o.daysToConversion != null).map((o) => o.daysToConversion);
  const buckets = [['Within a day', (d) => d <= 1], ['2–7 days', (d) => d >= 2 && d <= 7], ['8–30 days', (d) => d >= 8 && d <= 30], ['Over 30 days', (d) => d > 30]]
    .map(([label, f]) => ({ label, orders: days.filter(f).length }));
  const metaFirst = orders.filter((o) => o.first === 'Meta ads');
  const journeyOf = (list) => ({
    orders: list.length, revenue: sum(list, (o) => o.value),
    medianDays: median(list.filter((o) => o.daysToConversion != null).map((o) => o.daysToConversion)),
    avgVisits: safeDiv(sum(list, (o) => o.visits || 0), list.length),
    returnedDirect: safeDiv(list.filter((o) => o.last === 'Direct').length, list.length),
    newShare: safeDiv(list.filter((o) => o.isNew).length, list.length),
  });
  const byFirst = CHANNELS.map((c) => ({ channel: c, ...journeyOf(orders.filter((o) => o.first === c)) })).filter((r) => r.orders);

  // First-click orders per ad (utm_content holds the ad id), to set beside Meta's per-ad count
  const adCredit = {};
  for (const o of metaFirst) {
    const id = o.firstAd || '(untagged)';
    const r = (adCredit[id] = adCredit[id] || { id, name: adName.get(id) || (/^\d+$/.test(id) ? `Older ad ${id.slice(-6)}` : id), orders: 0, revenue: 0 });
    r.orders++; r.revenue += o.value;
  }

  return {
    available: true, window: win, orders, orderCount: orders.length, revenue, models,
    meta: { spend, claimedPurchases, claimedValue, claimedRoas: safeDiv(claimedValue, spend), byModel },
    journey: { buckets, medianDays: median(days), sameDayShare: safeDiv(days.filter((d) => d <= 1).length, days.length), byFirst, all: journeyOf(orders), metaFirst: journeyOf(metaFirst) },
    ads: Object.values(adCredit).sort((a, b) => b.revenue - a.revenue),
    shopifyReport: data.orderReferrer || [],
  };
}
