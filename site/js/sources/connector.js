// Snapshot pulled by Claude through the Meta Ads, Shopify and Klaviyo connectors and saved
// at site/private/connector.json (git-ignored). Compact on disk, expanded here into the
// same dataset shape as the other sources.
//
// {
//   pulledAt: ISO time, today: 'YYYY-MM-DD',
//   saved: { since, days, orders },   // the history kept in store.json (see store.py), which writes this file
//   shopify: { sales: [[date, orders, gross, discounts, returns, net, shipping, taxes, total, newCustomers, returningCustomers]],
//              sessions: [[date, sessions]] },
//   meta: { campaigns: [{ id, name, status, objective, dailyBudget }], adsets: [{ id, name, campaignId, status, dailyBudget }],
//           ads: [{ id, name, campaignId, adsetId, status }],
//           windows: { range|d3|d4|d5|d7: { since, until } },
//           insights: { range|d3|…: { campaign|adset|ad: { id: METRICS } } },   // ids missing from a window spent $0 in it
//           daily: [[date, spend, impressions, linkClicks, purchases, purchaseValue]] },   // days with no spend omitted
//   shopify (extra): ordersWindow, orders: [[name, createdAt, value, isNew, daysToConversion, visits, firstVisit, lastVisit, ship]]
//                    ship (optional): [fulfilmentStatus, shippedAt, carrier, trackingNumber, trackingUrl]
//            with visit = [source, sourceType, utmSource, utmMedium, utmCampaign, utmContent, landingPath, referrerHost],
//            channels/referrers/devices: [[name, sessions, carts, checkouts, completed]], countries: [[country, sessions, cr]],
//            products: [[title, orders, gross, net]], orderReferrer: [[source, name, orders, total]]
//   meta (extra): breakdowns { window, placement, ageGender, device }, opportunity { score, recs }, benchmark
//   klaviyo: { period, flows: [[id, name, status, recipients, delivered, opens, clicks, orders, revenue, unsubscribes, bounces, spam]],
//              campaigns: [[name, sendDate, audience, recipients, delivered, opens, clicks, orders, revenue, unsubscribeRate]] },
// }
import { emptyDay } from './shopify.js';
import { addDays } from '../core/util.js';

export const METRICS = ['spend', 'impressions', 'reach', 'frequency', 'linkClicks', 'purchases', 'purchaseValue', 'atc', 'ic', 'lpv', 'video3s', 'thruplay'];
const metrics = (arr) => Object.fromEntries(METRICS.map((k, i) => [k, +arr[i] || 0]));

export function fromConnector(raw) {
  const m = raw.meta || {}, s = raw.shopify || {};

  const byDate = new Map();
  for (const [date, orders, gross, discounts, returns, net, shipping, taxes, total, newCustomers, returningCustomers] of s.sales || []) {
    byDate.set(date, { ...emptyDay(date), orders, gross, discounts, returns, net, shipping, taxes, total, newCustomers, returningCustomers });
  }
  for (const [date, sessions] of s.sessions || []) {
    byDate.set(date, { ...(byDate.get(date) || emptyDay(date)), sessions });
  }

  // Every entity gets a row in every window, so a $0 window isn't mistaken for a missing one
  const ids = { campaign: (m.campaigns || []).map((c) => c.id), adset: (m.adsets || []).map((x) => x.id), ad: (m.ads || []).map((a) => a.id) };
  const insights = {};
  for (const [key, levels] of Object.entries(m.insights || {})) {
    insights[key] = {};
    for (const lvl of ['campaign', 'adset', 'ad']) {
      insights[key][lvl] = {};
      for (const id of ids[lvl]) insights[key][lvl][id] = metrics(levels[lvl]?.[id] || []);
    }
  }

  const campName = new Map((m.campaigns || []).map((c) => [c.id, c.name]));
  const setName = new Map((m.adsets || []).map((x) => [x.id, x.name]));
  const range = m.windows?.range || { since: addDays(raw.today, -29), until: raw.today };

  return {
    dataset: {
      source: { meta: m.campaigns ? 'connector' : 'none', shopify: s.sales ? 'connector' : 'none' },
      loadedAt: raw.pulledAt,
      saved: raw.saved || null,      // what store.py has kept from every pull so far
      range,
      shopifyDaily: [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)),
      metaDaily: (m.daily || []).map(([date, spend, impressions, linkClicks, purchases, purchaseValue]) => ({ date, spend, impressions, linkClicks, purchases, purchaseValue })),
      campaigns: (m.campaigns || []).map((c) => ({ dailyBudget: null, objective: '', ...c })),
      adsets: (m.adsets || []).map((x) => ({ dailyBudget: null, ...x })),
      ads: (m.ads || []).map((a) => ({ thumb: '', body: '', title: '', ...a, campaignName: campName.get(a.campaignId) || '', adsetName: setName.get(a.adsetId) || '' })),
      insights,
      windows: m.windows || {},
      ...extras(s, m),
    },
    email: raw.klaviyo ? expandEmail(raw.klaviyo) : null,
  };
}

// Instagram posts and blog articles from the same snapshot (Channels screen)
export function expandSocial(raw) {
  const ig = raw.instagram, b = raw.blog;
  return {
    instagram: ig ? { username: ig.username || '', profile: ig.profile || '', posts: (ig.posts || []).map(([permalink, type, product, timestamp, likes, comments, caption, mediaUrl]) => ({ permalink, type, product, timestamp, likes, comments, caption, mediaUrl })) } : null,
    blog: b ? { url: b.url || '', articles: (b.articles || []).map(([title, url, date, image, summary]) => ({ title, url, date, image, summary })) } : null,
  };
}

const visit = (v) => (v ? { source: v[0], sourceType: v[1], utmSource: v[2], utmMedium: v[3], utmCampaign: v[4], utmContent: v[5], landingPath: v[6], referrer: v[7] } : null);
const funnelRows = (rows) => (rows || []).map(([name, sessions, carts, checkouts, completed]) => ({ name, sessions, carts, checkouts, completed }));

// Journeys, traffic and breakdowns used by the attribution model and insights
function extras(s, m) {
  return {
    ordersWindow: s.ordersWindow || null,
    orders: (s.orders || []).map(([name, createdAt, value, isNew, daysToConversion, visits, first, last, ship]) =>
      ({ name, createdAt, value, isNew: !!isNew, daysToConversion, visits, firstVisit: visit(first), lastVisit: visit(last),
        ship: ship ? { status: ship[0], at: ship[1] || null, company: ship[2] || '', number: ship[3] || '', url: ship[4] || '' } : null })),
    traffic: s.channels ? {
      windows: s.sessionsWindow || {}, channels: funnelRows(s.channels), referrers: funnelRows(s.referrers), devices: funnelRows(s.devices),
      countries: (s.countries || []).map(([name, sessions, cr]) => ({ name, sessions, cr })),
    } : null,
    products: s.products ? { window: s.productsWindow, rows: s.products.map(([title, orders, gross, net]) => ({ title, orders, gross, net })) } : null,
    orderReferrer: (s.orderReferrer || []).map(([source, name, orders, total]) => ({ source, name, orders, total })),
    metaBreakdowns: m.breakdowns ? {
      window: m.breakdowns.window,
      placement: (m.breakdowns.placement || []).map(([platform, position, spend, impressions, linkClicks, lpv, atc, purchases, purchaseValue]) => ({ platform, position, spend, impressions, linkClicks, lpv, atc, purchases, purchaseValue })),
      ageGender: (m.breakdowns.ageGender || []).map(([age, gender, spend, impressions, linkClicks, atc, purchases, purchaseValue]) => ({ age, gender, spend, impressions, linkClicks, atc, purchases, purchaseValue })),
      device: (m.breakdowns.device || []).map(([device, spend, impressions, linkClicks, atc, purchases, purchaseValue]) => ({ device, spend, impressions, linkClicks, atc, purchases, purchaseValue })),
    } : null,
    metaOpportunity: m.opportunity ? { score: m.opportunity.score, recs: m.opportunity.recs.map(([title, points, lift, url]) => ({ title, points, lift, url })) } : null,
    metaBenchmark: (m.benchmark || []).map(([id, name, metric, vsBenchmark]) => ({ id, name, metric, vsBenchmark })),
  };
}

function expandEmail(k) {
  const flows = (k.flows || []).map(([id, name, status, recipients, delivered, opens, clicks, orders, revenue, unsubscribes, bounces, spam]) =>
    ({ id, name, status, recipients, delivered, opens, clicks, orders, revenue, unsubscribes, bounces, spam }));
  const campaigns = (k.campaigns || []).map(([name, sendDate, audience, recipients, delivered, opens, clicks, orders, revenue, unsubscribeRate]) =>
    ({ name, sendDate, audience, recipients, delivered, opens, clicks, orders, revenue, unsubscribeRate }));
  return { period: k.period, flows, campaigns };
}
