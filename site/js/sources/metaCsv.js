// Meta Ads Manager CSV exports -> the same shape as fetchMeta().
// Ads Manager > Ads (or Ad sets / Campaigns) > Reports > Export table data.
// Several exports can be loaded: each is slotted by its "Reporting starts/ends" span, so a
// 4-day and a 7-day export give the CPP and frequency windows, like the Meta Optimisation
// Calculator. The longest export also becomes the selected range.
// Useful columns: Campaign name, Ad set name, Ad name, Ad delivery, Amount spent, Impressions,
// Reach, Frequency, Link clicks, Purchases (or Results), Purchases conversion value (or
// Purchase ROAS), 3-second video plays, ThruPlays. Tick "Include summary row" for exact
// ad set frequency. Add a "Day" breakdown for the daily spend chart.
import { parseCSV, pickCol, toNum, parseAnyDate } from '../core/util.js';
import { WINDOW_LENGTHS } from './meta.js';

const slug = (s) => 'csv_' + String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 80);
const NO_CAMPAIGN = 'All ads (Meta export)';
const dayDiff = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5) + 1;

function addTo(t, m) {
  for (const k of Object.keys(m)) t[k] = (t[k] || 0) + m[k];
}

export function parseMetaCSV(text) {
  const rows = parseCSV(text);
  if (!rows.length) throw new Error('CSV is empty');
  const H = Object.keys(rows[0]);
  const c = {
    campaign: pickCol(H, ['Campaign name']),
    adset: pickCol(H, ['Ad set name']),
    ad: pickCol(H, ['Ad name']),
    campaignId: pickCol(H, ['Campaign ID']),
    adsetId: pickCol(H, ['Ad set ID']),
    adId: pickCol(H, ['Ad ID']),
    day: pickCol(H, ['Day', 'Date']),
    starts: pickCol(H, ['Reporting starts']),
    ends: pickCol(H, ['Reporting ends']),
    status: pickCol(H, ['Ad delivery', 'Ad set delivery', 'Campaign delivery', 'Delivery status', 'Delivery']),
    spend: pickCol(H, ['Amount spent (AUD)', 'Amount spent']),
    impressions: pickCol(H, ['Impressions']),
    reach: pickCol(H, ['Reach']),
    frequency: pickCol(H, ['Frequency']),
    linkClicks: pickCol(H, ['Link clicks']),
    purchases: pickCol(H, ['Purchases', 'Website purchases']),
    results: pickCol(H, ['Results']),
    resultType: pickCol(H, ['Result indicator', 'Result type']),
    purchaseValue: pickCol(H, ['Purchases conversion value', 'Website purchases conversion value', 'Purchase conversion value']),
    roas: pickCol(H, ['Purchase ROAS (return on ad spend)', 'Website purchase ROAS (return on advertising spend)', 'Purchase ROAS']),
    atc: pickCol(H, ['Adds to cart', 'Website adds to cart']),
    ic: pickCol(H, ['Checkouts initiated', 'Website checkouts initiated']),
    lpv: pickCol(H, ['Landing page views', 'Website landing page views']),
    video3s: pickCol(H, ['3-second video plays']),
    thruplay: pickCol(H, ['ThruPlays']),
  };
  if (!c.spend) throw new Error('No "Amount spent" column found. Is this a Meta Ads Manager export?');
  const level = c.ad ? 'ad' : c.adset ? 'adset' : c.campaign ? 'campaign' : null;
  if (!level) throw new Error('Export from the Ads, Ad sets or Campaigns tab, with the name column included.');
  const nameCol = c[level];

  const campaigns = new Map(), adsets = new Map(), ads = new Map();
  const ins = { campaign: {}, adset: {}, ad: {} };
  const exact = { campaign: {}, adset: {}, ad: {} };   // frequency read straight from a row
  const daily = new Map();
  let summaryFreq = null, since = null, until = null;

  for (const r of rows) {
    const name = r[nameCol];
    if (!name || /^total/i.test(name)) {
      // Summary row: frequency for everything in the export
      if (c.frequency && toNum(r[c.spend])) summaryFreq = toNum(r[c.frequency]);
      continue;
    }
    for (const col of [c.starts, c.ends, c.day]) {
      const d = col && parseAnyDate(r[col]);
      if (d) { if (!since || d < since) since = d; if (!until || d > until) until = d; }
    }
    const cName = (c.campaign && r[c.campaign]) || NO_CAMPAIGN;
    const cId = (c.campaignId && r[c.campaignId]) || slug(cName);
    const sName = c.adset ? r[c.adset] : null;
    const sId = sName != null ? (c.adsetId && r[c.adsetId]) || slug(cName + '|' + sName) : null;
    const aName = level === 'ad' ? r[c.ad] : null;
    const aId = aName != null ? (c.adId && r[c.adId]) || slug(cName + '|' + (sName || '') + '|' + aName) : null;
    const status = c.status ? (/^\s*active/i.test(r[c.status]) ? 'ACTIVE' : (r[c.status] || '').toUpperCase()) : 'ACTIVE';

    campaigns.set(cId, { id: cId, name: cName, status: campaigns.get(cId)?.status === 'ACTIVE' || level !== 'campaign' && status === 'ACTIVE' ? 'ACTIVE' : status, dailyBudget: null });
    if (sId) adsets.set(sId, { id: sId, name: sName, campaignId: cId, status: adsets.get(sId)?.status === 'ACTIVE' ? 'ACTIVE' : status, dailyBudget: null });
    if (aId) ads.set(aId, { id: aId, name: aName, campaignId: cId, campaignName: cName, adsetId: sId, adsetName: sName || '', status, thumb: '', body: '', title: '' });

    const spend = toNum(r[c.spend]);
    const isPurchaseResult = c.results && (!c.resultType || /purchase/i.test(r[c.resultType] || ''));
    const purchases = c.purchases ? toNum(r[c.purchases]) : isPurchaseResult ? toNum(r[c.results]) : 0;
    const m = {
      spend, impressions: toNum(r[c.impressions]), reach: toNum(r[c.reach]),
      linkClicks: toNum(r[c.linkClicks]), purchases,
      purchaseValue: c.purchaseValue ? toNum(r[c.purchaseValue]) : toNum(r[c.roas]) * spend,
      atc: toNum(r[c.atc]), ic: toNum(r[c.ic]), lpv: toNum(r[c.lpv]), video3s: toNum(r[c.video3s]), thruplay: toNum(r[c.thruplay]),
    };
    const ids = [['campaign', cId], ['adset', sId], ['ad', aId]].filter(([, id]) => id);
    for (const [lvl, id] of ids) {
      ins[lvl][id] = ins[lvl][id] || {};
      addTo(ins[lvl][id], m);
      // One row per item at the export's own level (no Day breakdown) carries an exact frequency
      if (lvl === level && !c.day && c.frequency) exact[lvl][id] = toNum(r[c.frequency]);
    }
    if (c.day) {
      const date = parseAnyDate(r[c.day]);
      if (date) {
        const d = daily.get(date) || { date };
        addTo(d, { spend: m.spend, impressions: m.impressions, linkClicks: m.linkClicks, purchases: m.purchases, purchaseValue: m.purchaseValue });
        daily.set(date, d);
      }
    }
  }

  // The summary row is exact for the ad set or campaign when the export covers only one
  if (summaryFreq) {
    if (adsets.size === 1) exact.adset[[...adsets.keys()][0]] = summaryFreq;
    if (campaigns.size === 1) exact.campaign[[...campaigns.keys()][0]] = summaryFreq;
  }
  for (const lvl of Object.keys(ins)) {
    for (const [id, t] of Object.entries(ins[lvl])) {
      if (exact[lvl][id]) t.frequency = exact[lvl][id];
      else {
        // Reach doesn't add across ads or days, so summed rows give a lower bound
        t.frequency = t.reach ? t.impressions / t.reach : 0;
        t.approxFrequency = true;
      }
    }
  }

  const days = since && until ? dayDiff(since, until) : null;
  return {
    level, since, until, days,
    metaDaily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)),
    campaigns: [...campaigns.values()],
    adsets: [...adsets.values()],
    ads: [...ads.values()],
    insights: ins,
  };
}

// Slot one parsed export into the dataset. Returns a short description of where it went.
export function mergeMetaExport(data, p) {
  data.insights = data.insights || {};
  data.windows = data.windows || {};
  const keys = [];
  if (p.days && WINDOW_LENGTHS.includes(p.days)) keys.push(`d${p.days}`);
  const rangeDays = data.windows.range ? dayDiff(data.windows.range.since, data.windows.range.until) : 0;
  if (!p.days || p.days >= rangeDays) keys.push('range');

  for (const key of keys) {
    const slot = (data.insights[key] = data.insights[key] || { campaign: {}, adset: {}, ad: {} });
    for (const lvl of ['campaign', 'adset', 'ad']) Object.assign(slot[lvl], p.insights[lvl]);
    if (p.since) data.windows[key] = { since: p.since, until: p.until };
  }
  const merge = (list, items) => {
    const by = new Map((list || []).map((x) => [x.id, x]));
    for (const x of items) by.set(x.id, { ...by.get(x.id), ...x });
    return [...by.values()];
  };
  data.campaigns = merge(data.campaigns, p.campaigns);
  data.adsets = merge(data.adsets, p.adsets);
  data.ads = merge(data.ads, p.ads);
  if (p.metaDaily.length) {
    const by = new Map((data.metaDaily || []).map((d) => [d.date, d]));
    for (const d of p.metaDaily) by.set(d.date, d);
    data.metaDaily = [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
  }
  const span = p.days ? `${p.days}-day export (${p.since} → ${p.until})` : 'export with no date columns';
  const slots = keys.map((k) => (k === 'range' ? 'range' : `${k.slice(1)}-day window`)).join(' + ');
  return `${span}, ${p.level} level → ${slots}`;
}
