// Synthetic demo dataset so the dashboard renders before any account is connected.
// Numbers are made up (shaped loosely on Serenity's scale) and clearly flagged as DEMO in the UI.
import { addDays, today, windowDays } from './util.js';
import { emptyDay } from '../sources/shopify.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const CAMPAIGNS = [
  { id: 'demo_c1', name: 'TOF | Prospecting | Jade & Cinnabar', budget: 45 },
  { id: 'demo_c2', name: 'TOM | Broad + Engaged | Best Sellers', budget: 45 },
  { id: 'demo_c3', name: 'MOF | Retargeting 180D | Catalogue', budget: 15 },
];
// [campaign, name, cpm, ctr, cvr (purchase/click), aov, hook, hold, freq7, reachScale, spendWeight]
const ADS = [
  ['demo_c1', 'Jade Bi-Disc Red Cord - Single - Image - Story - Soft - Product', 18, 0.016, 0.022, 205, 0, 0, 1.25, 1.9],
  ['demo_c1', 'Cinnabar Zodiac Unboxing - Single - Video - Testimonial - Casual - Lifestyle', 16, 0.019, 0.019, 190, 0.34, 0.14, 1.3, 1.0],
  ['demo_c1', 'Hulu Gourd Gift - Carousel - Image - Gift - Direct - Product', 21, 0.011, 0.012, 240, 0, 0, 1.5, 0.9],
  ['demo_c1', 'Shanshui Tablet Desk - Single - Video - Story - Calm - Lifestyle', 24, 0.007, 0.007, 220, 0.18, 0.06, 1.95, 0.8],
  ['demo_c1', 'New Year Red - Single - Image - Offer - Direct - Product', 19, 0.012, 0.010, 160, 0, 0, 1.35, 1.0],
  ['demo_c1', 'Amitabha Pendant Close-up - Single - Video - USP - Direct - Product', 22, 0.009, 0.006, 230, 0.21, 0.08, 1.9, 0.9],
  ['demo_c2', 'Jade Bangle Light Play - Single - Video - USP - Soft - Product', 20, 0.015, 0.024, 215, 0.31, 0.12, 2.1, 1.0],
  ['demo_c2', 'Wealth God Talisman - Carousel - Image - Story - Direct - Product', 23, 0.012, 0.016, 198, 0, 0, 2.6, 1.0],
  ['demo_c2', 'Founder Story Crafted in AU - Single - Video - Story - Casual - Lifestyle', 17, 0.010, 0.008, 210, 0.27, 0.05, 2.3, 1.0],
  ['demo_c2', 'Gift Guide Under 150 - Carousel - Image - Gift - Direct - Product', 25, 0.008, 0.020, 140, 0, 0, 2.8, 1.0, 6],
  ['demo_c2', 'Red Thread Bracelet Hands - Single - Image - USP - Soft - Lifestyle', 20, 0.013, 0.017, 175, 0, 0, 1.9, 1.0],
  ['demo_c3', 'Catalogue Best Sellers - Carousel - Image - Offer - Direct - Product', 28, 0.022, 0.040, 220, 0, 0, 3.4, 1.0],
  ['demo_c3', 'Reviews 5 Star - Single - Image - Testimonial - Direct - Product', 30, 0.017, 0.030, 205, 0, 0, 2.2, 1.0],
  ['demo_c3', 'Free Restringing For Life - Single - Video - USP - Calm - Product', 27, 0.012, 0.014, 210, 0.29, 0.11, 4.6, 1.0],
];

export function buildDemo(days = 90) {
  const r = rng(20261018);
  const end = today();
  const start = addDays(end, -(days - 1));
  const dates = [];
  for (let d = start; d <= end; d = addDays(d, 1)) dates.push(d);

  // Daily ad rows
  const perAdDaily = {};
  ADS.forEach((a, i) => {
    const [cid, , cpm, ctr, cvr, aov, hook, hold] = a;
    const camp = CAMPAIGNS.find((c) => c.id === cid);
    const weights = ADS.filter((x) => x[0] === cid).map((x) => x[10] || 1);
    const share = (a[10] || 1) / weights.reduce((t, w) => t + w, 0);
    perAdDaily[`demo_a${i}`] = dates.map((date, di) => {
      const fatigue = 1 - 0.25 * (di / days) * (a[8] > 2 ? 1 : 0.3);
      const spend = camp.budget * share * (0.6 + r() * 0.8);
      const impressions = (spend / cpm) * 1000;
      const linkClicks = impressions * ctr * fatigue * (0.8 + r() * 0.4);
      let purchases = 0;
      const exp = linkClicks * cvr;
      for (let k = 0; k < Math.ceil(exp * 3); k++) if (r() < exp / Math.ceil(exp * 3)) purchases++;
      const video3s = hook ? impressions * hook : 0;
      return {
        date, spend, impressions, linkClicks, purchases, purchaseValue: purchases * aov * (0.85 + r() * 0.3),
        atc: linkClicks * cvr * 3.2, ic: linkClicks * cvr * 1.8, lpv: linkClicks * 0.82,
        video3s, thruplay: video3s * hold,
      };
    });
  });

  const sumRows = (rows) => rows.reduce((t, x) => {
    for (const k of Object.keys(x)) if (k !== 'date') t[k] = (t[k] || 0) + x[k];
    return t;
  }, {});
  const freqFor = (f7, n) => 1 + (f7 - 1) * Math.pow(n / 7, 0.7);

  function window(range, n) {
    const ins = { campaign: {}, adset: {}, ad: {} };
    ADS.forEach((a, i) => {
      const id = `demo_a${i}`;
      const rows = perAdDaily[id].filter((x) => x.date >= range.since && x.date <= range.until);
      const t = sumRows(rows);
      const f = freqFor(a[8], n);
      t.frequency = f;
      t.reach = t.impressions / f;
      ins.ad[id] = t;
      for (const [lvl, key] of [['campaign', a[0]], ['adset', a[0] + '_s']]) {
        const c = (ins[lvl][key] = ins[lvl][key] || {});
        for (const k of Object.keys(t)) c[k] = (c[k] || 0) + t[k];
      }
    });
    for (const lvl of ['campaign', 'adset']) {
      for (const c of Object.values(ins[lvl])) c.frequency = c.reach ? c.impressions / (c.reach * 0.8) : 0;
    }
    return ins;
  }

  const range = { since: start, until: end };
  const insights = { range: window(range, Math.min(days, 30)) };
  const windows = { range };
  for (const n of [3, 4, 5, 7, 14]) {
    windows[`d${n}`] = windowDays(n, end);
    insights[`d${n}`] = window(windows[`d${n}`], n);
  }
  // Give the first ad unusually wide reach (SuperHero candidate)
  for (const k of Object.keys(insights)) {
    const ad = insights[k].ad.demo_a0;
    ad.reach *= ADS[0][9]; ad.frequency /= 1.15;
  }

  const metaDaily = dates.map((date) => {
    const rows = Object.values(perAdDaily).map((rows) => rows.find((x) => x.date === date));
    return { date, ...sumRows(rows) };
  });

  const shopifyDaily = metaDaily.map((m) => {
    const d = emptyDay(m.date);
    const organicOrders = r() < 0.35 ? 1 : 0;
    d.orders = Math.round(m.purchases * 1.25) + organicOrders;
    d.gross = d.orders * (200 + r() * 80);
    d.discounts = -d.gross * 0.11;
    d.returns = r() < 0.04 ? -150 : 0;
    d.net = d.gross + d.discounts + d.returns;
    d.shipping = d.orders * 4.8;
    d.total = d.net + d.shipping;
    d.sessions = Math.round(m.linkClicks * 0.85 + 90 + r() * 60);
    d.newCustomers = Math.round(d.orders * 0.8);
    d.returningCustomers = d.orders - d.newCustomers;
    return d;
  });

  return {
    source: { meta: 'demo', shopify: 'demo' },
    loadedAt: new Date().toISOString(),
    range,
    shopifyDaily,
    metaDaily,
    campaigns: CAMPAIGNS.map((c) => ({ id: c.id, name: c.name, status: 'ACTIVE', dailyBudget: c.budget })),
    adsets: CAMPAIGNS.map((c) => ({ id: c.id + '_s', name: c.name.split('|')[1].trim(), campaignId: c.id, status: 'ACTIVE', dailyBudget: null })),
    ads: ADS.map((a, i) => ({
      id: `demo_a${i}`, name: a[1], campaignId: a[0], campaignName: CAMPAIGNS.find((c) => c.id === a[0]).name,
      adsetId: a[0] + '_s', adsetName: '', status: 'ACTIVE', thumb: '', body: '', title: '',
    })),
    insights,
    windows,
  };
}
