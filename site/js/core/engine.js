// All calculations and rules. Pure functions: (data, state) -> model. No DOM here.
import {
  PROFIT_BENCHMARKS, VC_LINE_BENCHMARKS, ATTRACT_BENCHMARKS, FUNNEL_SPEND, MAX_DAILY_BUDGET_CHANGE,
  FUNNEL_RULES, MARVEL_MATRIX, BABY_MAX_CONVERSIONS, ACTING_LIKE, WINDOWS, REFRESH, CREATIVE_BENCHMARKS,
} from './config.js';
import { safeDiv, sum, median, rolling, addDays, today, ymd, money, pct, merPct } from './util.js';
import { buildAttributionModel } from './attribution.js';
import { buildInsights } from './insights.js';

const DAYS_PER_MONTH = 30.4;

// ---------------------------------------------------------------- metrics
export function derive(m = {}) {
  const spend = m.spend || 0, impressions = m.impressions || 0, clicks = m.linkClicks || 0, p = m.purchases || 0;
  return {
    ...m,
    cpm: safeDiv(spend, impressions) * 1000,
    ctr: safeDiv(clicks, impressions),
    cpc: safeDiv(spend, clicks),
    cpp: p ? spend / p : null,
    roas: safeDiv(m.purchaseValue || 0, spend),
    cvr: safeDiv(p, clicks),
    aov: safeDiv(m.purchaseValue || 0, p),
    hookRate: m.video3s ? safeDiv(m.video3s, impressions) : null,
    holdRate: m.video3s ? safeDiv(m.thruplay || 0, m.video3s) : null,
    atcRate: safeDiv(m.atc || 0, clicks),
  };
}

export function funnelOf(name = '', override) {
  if (override) return override;
  const n = name.toUpperCase();
  for (const f of ['TOF', 'TOM', 'MOF', 'BOF']) if (new RegExp(`(^|[^A-Z])${f}([^A-Z]|$)`).test(n)) return f;
  if (/PROSPECT|COLD|BROAD|ADVANTAGE\+?|ASC/.test(n)) return 'TOF';
  if (/RETARGET|REMARKET|WARM|DPA|CATALOG/.test(n)) return 'MOF';
  return 'Unassigned';
}

// Meta Optimisation Calculator: performance vs ideal CPP scaled by funnel stage.
// Returns 'good' | 'mid' | 'bad', or null when there are no purchases yet. With no purchases,
// CPP is at least the spend, so spend past the bad line already counts as bad.
export function perfBand(m, idealCpp, mer, rule, judgeBy = 'cpp') {
  if (!rule || !idealCpp) return null;
  if (!m.purchases) return (m.spend || 0) >= idealCpp * rule.cppBad ? 'bad' : null;
  if (judgeBy === 'roas' && mer > 0) {
    const good = 1 / (mer * rule.cppGood), bad = 1 / (mer * rule.cppBad);
    return m.roas >= good ? 'good' : m.roas <= bad ? 'bad' : 'mid';
  }
  return m.cpp <= idealCpp * rule.cppGood ? 'good' : m.cpp >= idealCpp * rule.cppBad ? 'bad' : 'mid';
}

export function freqBand(f, rule) {
  if (!f || !rule) return null;
  return f <= rule.freqLow ? 'low' : f >= rule.freqHigh ? 'high' : 'mid';
}

// Which funnel stage an ad set or campaign behaves like, from its frequency
export function actingLike(f) {
  return f ? ACTING_LIKE.find((a) => f < a.below).funnel : null;
}
const STAGES = ['TOF', 'TOM', 'MOF', 'BOF'];

// ---------------------------------------------------------------- profit
function costsFor(t, costs, days) {
  const otherMktMonthly = sum(costs.otherMarketing || [], (x) => +x.amount);
  const fixedMonthly = sum(costs.fixed || [], (x) => +x.amount);
  const product = t.net * costs.cogsPct;
  const shipping = t.orders * costs.shippingPerOrder;
  const packaging = t.orders * costs.packagingPerOrder;
  const payment = t.total * costs.paymentPct + t.orders * costs.paymentFixed;
  const other = t.orders * (costs.otherPerOrder || 0) + t.net * (costs.returnsPct || 0);
  const vc = product + shipping + packaging + payment + other;
  const tax = Math.max(t.taxes, t.total * (costs.gstPct || 0));
  const marketing = t.spend + otherMktMonthly * (days / DAYS_PER_MONTH);
  const fixed = fixedMonthly * (days / DAYS_PER_MONTH);
  const pbo = t.total - vc - marketing - tax;
  return {
    product, shipping, packaging, payment, other, vc, tax, marketing, fixed,
    otherMarketing: marketing - t.spend, fixedMonthly, otherMktMonthly,
    profitBeforeOverheads: pbo,
    operatingProfit: pbo - fixed,
    shares: {
      vc: safeDiv(vc, t.total), mer: safeDiv(marketing, t.total), tax: safeDiv(tax, t.total), profit: safeDiv(pbo, t.total),
      product: safeDiv(product, t.total), shipping: safeDiv(shipping, t.total), packaging: safeDiv(packaging, t.total),
    },
  };
}

function totalsOf(shop, meta) {
  const t = {
    orders: sum(shop, (d) => d.orders), gross: sum(shop, (d) => d.gross), discounts: sum(shop, (d) => d.discounts),
    returns: sum(shop, (d) => d.returns), net: sum(shop, (d) => d.net), shipping: sum(shop, (d) => d.shipping),
    taxes: sum(shop, (d) => d.taxes), total: sum(shop, (d) => d.total), sessions: sum(shop, (d) => d.sessions),
    newCustomers: sum(shop, (d) => d.newCustomers),
    spend: sum(meta, (d) => d.spend), impressions: sum(meta, (d) => d.impressions), linkClicks: sum(meta, (d) => d.linkClicks),
    purchases: sum(meta, (d) => d.purchases), purchaseValue: sum(meta, (d) => d.purchaseValue),
  };
  if (!t.total && t.net) t.total = t.net + t.shipping + t.taxes;
  return t;
}

// ---------------------------------------------------------------- main
export function computeAll(data, state) {
  const { costs, targets, settings, naming } = state;
  const range = data.range;
  const days = Math.max(1, Math.round((new Date(range.until) - new Date(range.since)) / 864e5) + 1);
  const shop = (data.shopifyDaily || []).filter((d) => d.date >= range.since && d.date <= range.until);
  const meta = (data.metaDaily || []).filter((d) => d.date >= range.since && d.date <= range.until);

  const t = totalsOf(shop, meta);
  const c = costsFor(t, costs, days);
  const aov = safeDiv(t.total, t.orders) || targets.targetAOV;
  // Contribution per order before ads. Without orders in range, estimate from cost settings.
  const contribPerOrder = t.orders
    ? aov - (c.vc + c.tax) / t.orders
    : aov * (1 - costs.cogsPct - costs.paymentPct - (costs.gstPct || 0)) - costs.shippingPerOrder - costs.packagingPerOrder - costs.paymentFixed - (costs.otherPerOrder || 0);
  const breakEvenMER = safeDiv(contribPerOrder, aov);
  const goals = buildGoals(t, c, costs, targets);
  const idealCpp = targets.idealCppOverride || aov * goals.targetMer;
  const unit = {
    aov, contribPerOrder, breakEvenMER, breakEvenROAS: safeDiv(1, breakEvenMER),
    targetROAS: safeDiv(1, goals.targetMer), idealCpp,
    blendedCPA: safeDiv(t.spend, t.orders), nCAC: safeDiv(c.marketing, t.newCustomers),
    profitPerOrder: safeDiv(c.profitBeforeOverheads, t.orders),
  };

  const daily = buildDaily(data, range, costs);
  const clarity = buildClarity(t, c, data, daily, costs, targets, goals, range);
  const monthly = buildMonthly(data, costs, state.history);
  const funnel = buildAttractConvert(t, targets, goals);
  const attribution = buildAttribution(t, daily, state.history);

  const win = { ...WINDOWS[settings.longConsideration ? 'long' : 'regular'][settings.saleMode ? 'sale' : 'normal'], long: !!settings.longConsideration };
  const ctx = { data, settings, idealCpp, mer: goals.targetMer, judgeBy: settings.judgeBy || 'cpp', win };
  const campaigns = buildCampaigns(ctx);
  const adsets = buildAdsets(ctx, campaigns);
  const ads = buildAds(ctx, campaigns);
  const funnelMix = buildFunnelMix(campaigns);
  const budget = buildBudgetMoves(campaigns, clarity.verdict.key);
  const refresh = buildRefresh(campaigns, ads);
  const creative = buildCreative(ads, naming, idealCpp);
  const actions = buildActions({ clarity, funnel, campaigns, ads, funnelMix, budget, refresh, creative, c, unit, t });
  const attrModel = buildAttributionModel(data);

  const model = {
    days, range, totals: t, costs: c, unit, goals, daily, monthly, clarity, funnel, attribution,
    campaigns, adsets, ads, funnelMix, budget, refresh, creative, actions, win,
    attrModel,
    hasMeta: !!(data.metaDaily?.length || data.ads?.length), hasShop: shop.length > 0,
  };
  model.insights = buildInsights(model, data, state);
  return model;
}

// ---------------------------------------------------------------- ideal MER
// Liftoff: Ideal MER = 100% − (VC% + GST% + ideal profit %), ideal profit 10–20%.
// VC% and GST% are this period's shares of revenue; with no Shopify sales loaded they are
// estimated from the cost settings at the target AOV.
function buildGoals(t, c, costs, targets) {
  let vcPct, gstPct, basis;
  if (t.total > 0 && t.orders > 0) {
    vcPct = c.shares.vc; gstPct = c.shares.tax; basis = 'actual';
  } else {
    const aov = targets.targetAOV || 1;
    const vc = aov * (costs.cogsPct + costs.paymentPct + (costs.returnsPct || 0))
      + costs.shippingPerOrder + costs.packagingPerOrder + costs.paymentFixed + (costs.otherPerOrder || 0);
    vcPct = vc / aov; gstPct = costs.gstPct || 0; basis = 'estimate';
  }
  const at = (profit) => Math.max(0, 1 - vcPct - gstPct - profit);
  const formulaMer = at(targets.targetProfitPct);
  const targetMer = targets.targetMerOverride || formulaMer;
  return {
    vcPct, gstPct, basis, profitPct: targets.targetProfitPct, formulaMer, targetMer, overridden: !!targets.targetMerOverride,
    merCeiling: Math.max(targetMer, at(targets.idealProfitMin)),   // profit falls below the ideal range above this
    merFloor: Math.min(targetMer, at(targets.idealProfitMax)),
    breakEvenMer: at(0),
  };
}

// ---------------------------------------------------------------- daily + clarity
function buildDaily(data, range, costs) {
  const shopBy = new Map((data.shopifyDaily || []).map((d) => [d.date, d]));
  const metaBy = new Map((data.metaDaily || []).map((d) => [d.date, d]));
  const rows = [];
  for (let d = range.since; d <= range.until; d = addDays(d, 1)) {
    const s = shopBy.get(d) || {}, m = metaBy.get(d) || {};
    const revenue = s.total || (s.net || 0) + (s.shipping || 0);
    const spend = m.spend || 0;
    const orders = s.orders || 0;
    const vc = dayVC(s.net || 0, revenue, orders, costs);
    const tax = Math.max(s.taxes || 0, revenue * (costs.gstPct || 0));
    rows.push({
      date: d, revenue, orders, spend, sessions: s.sessions || 0, newCustomers: s.newCustomers || 0,
      metaRevenue: m.purchaseValue || 0, metaPurchases: m.purchases || 0, linkClicks: m.linkClicks || 0,
      vc, tax, profit: revenue - vc - tax - spend,
      aov: orders ? revenue / orders : null, cr: s.sessions ? orders / s.sessions : null, mer: revenue ? spend / revenue : null,
    });
  }
  // 3-day rolling MER ending on each day (that day and the two before), as in the Daily Equation
  const sumBack = (i, k) => sum(rows.slice(Math.max(0, i - 2), i + 1), (r) => r[k]);
  const shopBefore = (d) => { const x = shopBy.get(d); return x ? x.total || (x.net || 0) + (x.shipping || 0) : 0; };
  const metaBefore = (d) => metaBy.get(d)?.spend || 0;
  rows.forEach((r, i) => {
    // The first two rows look back before the range so their rolling value is complete
    const extra = [addDays(range.since, -1), addDays(range.since, -2)].slice(0, Math.max(0, 2 - i));
    const rev = sumBack(i, 'revenue') + sum(extra, shopBefore), sp = sumBack(i, 'spend') + sum(extra, metaBefore);
    r.mer3 = rev ? sp / rev : null;
  });
  return rows;
}

function dayVC(net, revenue, orders, costs) {
  return net * costs.cogsPct + orders * (costs.shippingPerOrder + costs.packagingPerOrder + (costs.otherPerOrder || 0))
    + revenue * costs.paymentPct + orders * costs.paymentFixed + net * (costs.returnsPct || 0);
}

// Monthly Daily Equation: months fully covered by daily data come from it; earlier months from
// the financial model's Historicals when imported.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function buildMonthly(data, costs, history) {
  const months = new Map();
  const get = (key) => months.get(key) || months.set(key, { key, revenue: 0, orders: 0, sessions: 0, spend: 0, net: 0, taxes: 0, days: new Set(), source: 'daily' }).get(key);
  for (const s of data.shopifyDaily || []) {
    const m = get(s.date.slice(0, 7));
    m.revenue += s.total || (s.net || 0) + (s.shipping || 0); m.orders += s.orders || 0; m.sessions += s.sessions || 0;
    m.net += s.net || 0; m.taxes += s.taxes || 0; m.days.add(s.date);
  }
  for (const d of data.metaDaily || []) { const m = get(d.date.slice(0, 7)); m.spend += d.spend || 0; m.days.add(d.date); }
  const fromFirst = (m) => m.days.has(`${m.key}-01`);
  const lastOf = (key) => { const [y, mo] = key.split('-').map(Number); return `${key}-${String(new Date(y, mo, 0).getDate()).padStart(2, '0')}`; };
  for (const h of history || []) {
    const match = /^([A-Za-z]{3})-(\d{2})/.exec(h.month || '');
    if (!match) continue;
    const key = `20${match[2]}-${String(MON.indexOf(match[1]) + 1).padStart(2, '0')}`;
    if (months.has(key) && fromFirst(months.get(key))) continue;
    months.set(key, { key, revenue: h.total || 0, orders: h.orders || 0, sessions: h.sessions || 0, spend: h.spend || 0, net: h.net || 0, taxes: 0, days: new Set(), source: 'model' });
  }
  return [...months.values()].sort((a, b) => b.key.localeCompare(a.key)).map((m) => {
    const vc = dayVC(m.net, m.revenue, m.orders, costs);
    const tax = Math.max(m.taxes, m.revenue * (costs.gstPct || 0));
    const [y, mo] = m.key.split('-');
    return {
      key: m.key, label: `${MON[+mo - 1]} ${y}`, source: m.source, partial: m.source === 'daily' && (!fromFirst(m) || !m.days.has(lastOf(m.key))),
      revenue: m.revenue, orders: m.orders, sessions: m.sessions, spend: m.spend, vc, profit: m.revenue - vc - tax - m.spend,
      aov: safeDiv(m.revenue, m.orders) || null, cr: m.sessions ? m.orders / m.sessions : null, mer: m.revenue ? m.spend / m.revenue : null,
    };
  });
}

// Check Daily Equation (Refresh System 6.1.3): 3-day rolling MER (the three days up to yesterday)
// against month-to-date MER. "Within benchmark" = at or under the MER ceiling (ideal MER at the
// lowest acceptable profit). Each of the four scenarios sets spend, optimisation and evaluation.
const SCENARIOS = {
  1: { key: 'harder', label: 'Scale', tone: 'good', spend: 'Scale +20% a day (the most without resetting learning)', optimise: 'Light: only turn off obvious losers. If it ain\'t broke, don\'t fix it.', evaluate: 'Not needed' },
  2: { key: 'harder-light', label: 'Scale gently', tone: 'good', spend: 'Scale +10–20% a day, tentatively', optimise: 'Light to regular: keep a close eye on ads and campaigns', evaluate: 'Yes, for the month to date: find what went wrong earlier' },
  3: { key: 'hold', label: 'Hold spend', tone: 'warn', spend: 'Maintain total spend; move budget between campaigns', optimise: 'Regular: turn off losers, scale down weak campaigns, lean into winners', evaluate: 'Yes, for the recent days only (stock-outs, sale hangover, competitor sale, burnt-out ad?)' },
  4: { key: 'pull', label: 'Scale down', tone: 'bad', spend: 'Scale down about 20% a day until 3-day MER recovers', optimise: 'Regular to aggressive: turn off losers, cut weak campaigns', evaluate: 'Yes, for the recent period and month to date' },
};

function buildClarity(t, c, data, daily, costs, targets, goals, range) {
  const mer = safeDiv(c.marketing, t.total);
  // Three complete days: the day of the pull (or today) is partial, so it is left out
  const pulled = data.loadedAt ? ymd(new Date(data.loadedAt)) : today();
  const upTo = range.until >= today() || range.until >= pulled ? addDays(range.until, -1) : range.until;
  const shopAll = data.shopifyDaily || [], metaAll = data.metaDaily || [];
  const between = (list, from, to, f) => sum(list.filter((d) => d.date >= from && d.date <= to), f);
  const revOf = (d) => d.total || (d.net || 0) + (d.shipping || 0);
  const from3 = addDays(upTo, -2);
  // Spend with no sales is not a 0% MER: it is as bad as it gets
  const merOf = (spend, rev) => (rev ? spend / rev : spend ? Infinity : 0);
  const mer3 = merOf(between(metaAll, from3, upTo, (d) => d.spend), between(shopAll, from3, upTo, revOf));
  const monthStart = `${range.until.slice(0, 7)}-01`;
  const mtdRevenue = between(shopAll, monthStart, range.until, revOf), mtdSpend = between(metaAll, monthStart, range.until, (d) => d.spend);
  const mtdMer = merOf(mtdSpend, mtdRevenue);
  const bench = goals.merCeiling;
  const profitPct = c.shares.profit;
  const days = daily.length;
  const revTarget = targets.monthlyRevenueTarget * (days / DAYS_PER_MONTH);
  const revStatus = t.total >= revTarget * 1.05 ? 'above' : t.total >= revTarget * 0.95 ? 'on' : 'below';
  const merStatus = !t.spend ? 'none' : mer3 > goals.merCeiling ? 'above' : mer3 < goals.merFloor ? 'below' : 'within';
  const profitStatus = profitPct >= targets.targetProfitPct ? 'within' : profitPct >= 0 ? 'below' : 'loss';

  let verdict, scenario = null;
  if (!t.spend) verdict = { key: 'none', label: 'No ad spend in range', tone: 'muted', why: 'Turn campaigns on or widen the date range.' };
  else {
    const mtdOk = mtdMer <= bench, d3Ok = mer3 <= bench;
    scenario = mtdOk && d3Ok ? 1 : !mtdOk && d3Ok ? 2 : mtdOk ? 3 : 4;
    const sc = SCENARIOS[scenario];
    const state = (v) => (v <= bench ? 'within' : 'above');
    verdict = { ...sc, why: `3-day MER ${merPct(mer3)} (${from3} → ${upTo}) is ${state(mer3)} and month-to-date MER ${merPct(mtdMer)} is ${state(mtdMer)} your ${pct(bench)} benchmark. ${sc.spend}.` };
  }

  const vcLines = [
    { key: 'product', label: 'Product (COGS)', share: c.shares.product, max: VC_LINE_BENCHMARKS.product, fix: 'Material, supplier/manufacturer, product mix' },
    { key: 'shipping', label: 'Shipping', share: c.shares.shipping, max: VC_LINE_BENCHMARKS.shipping, fix: 'Raise AOV (bundles), renegotiate carrier' },
    { key: 'packaging', label: 'Packaging', share: c.shares.packaging, max: VC_LINE_BENCHMARKS.packaging, fix: 'Trim luxury inclusions' },
  ];

  return {
    mer, mer3, mer3Window: { since: from3, until: upTo }, mtdMer, mtdRevenue, mtdSpend, monthStart, bench, scenario, scenarios: SCENARIOS,
    roasBlended: safeDiv(t.total, c.marketing), profitPct, revTarget, revStatus, merStatus, profitStatus, verdict, vcLines,
    stack: Object.entries(PROFIT_BENCHMARKS).map(([k, b]) => ({ key: k, ...b, value: c.shares[k] })),
  };
}

// ---------------------------------------------------------------- attract / convert (MER = CPC ÷ RPC)
function buildAttractConvert(t, targets, goals) {
  const cpm = safeDiv(t.spend, t.impressions) * 1000;
  const ctr = safeDiv(t.linkClicks, t.impressions);
  const cpc = safeDiv(t.spend, t.linkClicks);
  const crClick = safeDiv(t.orders, t.linkClicks);           // blended: Shopify orders per Meta link click
  const aov = safeDiv(t.total, t.orders);
  const clicksPerOrder = safeDiv(1, crClick);
  const rpc = safeDiv(t.total, t.linkClicks);
  const merChain = safeDiv(cpc, rpc);
  const crStore = safeDiv(t.orders, t.sessions);
  const rpv = safeDiv(t.total, t.sessions);
  const targetRPV = targets.targetCR * targets.targetAOV;      // per store session
  // What each side must be to hit target MER, holding the other side constant
  const maxCPC = rpc * goals.targetMer;
  const neededRPC = safeDiv(cpc, goals.targetMer);

  const merHigh = merChain > goals.targetMer;
  // Attract is judged by the Liftoff flags (CTR < 0.5%, CPM > $35); convert by store RPV vs target
  const attractItems = [];
  if (ctr < ATTRACT_BENCHMARKS.lowCtr) attractItems.push(`CTR ${pct(ctr, 2)} is below 0.5%: change <b>creative, messaging, offer</b>.`);
  if (cpm > ATTRACT_BENCHMARKS.highCpm) attractItems.push(`CPM ${money(cpm, 2)} is above $35: change <b>audience, structure, exclusions</b>.`);
  const rpvLow = t.sessions ? rpv < targetRPV : false;
  const convertCard = (tone) => {
    const cr = t.sessions ? crStore : crClick;
    const crLow = cr < targets.targetCR;
    const aovLow = aov < targets.targetAOV;
    const cell = crLow && aovLow ? 'Change the <b>offer and product</b> being advertised.'
      : crLow ? 'AOV is fine but people do not buy: change <b>destination URL, website, offer, nurture, product</b>.'
      : aovLow ? 'People buy but spend little: add <b>upsells, cross-sells, bundles, gift with purchase</b>.'
      : 'CR and AOV are both at target; recheck targets on the Costs tab.';
    return { tone, title: `${tone === 'bad' ? 'Convert problem' : 'Conversion upside'}: store RPV ${money(rpv, 2)} vs target ${money(targetRPV, 2)}`,
      body: `Store CR ${pct(cr, 2)} (target ${pct(targets.targetCR, 2)}), AOV ${money(aov)} (target ${money(targets.targetAOV)}).<br>${cell}` };
  };
  const diag = [];
  if (!t.spend || !t.linkClicks) {
    diag.push({ tone: 'muted', title: 'No ad data yet', body: 'Connect Meta or import an Ads Manager export.' });
  } else if (!merHigh) {
    diag.push({ tone: 'good', title: 'MER is inside target', body: `Clicks cost ${money(cpc, 2)} and each click returns ${money(rpc, 2)}. Keep the system running and scale winners.` });
    if (attractItems.length) diag.push({ tone: 'warn', title: 'Attract upside', body: attractItems.join('<br>') });
    if (rpvLow) diag.push(convertCard('warn'));
  } else {
    if (attractItems.length) diag.push({ tone: 'bad', title: `Attract problem: CPC ${money(cpc, 2)} (needs ≤ ${money(maxCPC, 2)} at today's RPC)`, body: attractItems.join('<br>') });
    if (rpvLow) diag.push(convertCard('bad'));
    if (!attractItems.length && !rpvLow) diag.push({ tone: 'warn', title: 'MER is high but CTR, CPM and store RPV are inside benchmark', body: 'Likely temporary (stock-outs, competitor sales) or spend sitting on campaigns with no purchases: check the Campaigns tab before changing creative.' });
  }
  return { cpm, ctr, cpc, crClick, clicksPerOrder, aov, rpc, merChain, crStore, rpv, targetRPV, maxCPC, neededRPC, diag };
}

// ---------------------------------------------------------------- ads -> revenue attribution
function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = sum(xs) / n, my = sum(ys) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}
function ols(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = sum(xs) / n, my = sum(ys) / n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
  if (!sxx) return null;
  const b = sxy / sxx;
  return { a: my - b * mx, b, r: pearson(xs, ys) };
}

function buildAttribution(t, daily, history) {
  const metaShare = safeDiv(t.purchaseValue, t.total);
  // 7-day rolling sums smooth out day-to-day noise and the click-to-purchase lag
  const r7 = (k) => rolling(daily.map((d) => d[k]), 7, (a) => sum(a));
  const sp7 = r7('spend'), rv7 = r7('revenue');
  const pairs = sp7.map((s, i) => [s, rv7[i]]).filter(([s, r]) => s != null && r != null);
  const dailyFit = ols(pairs.map((p) => p[0]), pairs.map((p) => p[1]));
  let monthlyFit = null;
  if (history?.length) {
    const full = history.filter((m) => !/\*/.test(m.month));
    monthlyFit = ols(full.map((m) => m.spend), full.map((m) => m.total));
  }
  return {
    metaRevenue: t.purchaseValue, metaPurchases: t.purchases, metaShare,
    metaROAS: safeDiv(t.purchaseValue, t.spend), blendedROAS: safeDiv(t.total, t.spend),
    dailyFit, monthlyFit,
  };
}

// ---------------------------------------------------------------- campaigns
function getWin(data, key, level, id) {
  return winWithDays(data, key, level, id).row;
}

// The window's metrics, falling back to d7 then the whole range when a short window is
// missing, with the number of days the returned numbers actually cover
function winWithDays(data, key, level, id) {
  const ins = data.insights || {};
  const span = (w) => (w?.since && w?.until ? Math.round((new Date(w.until) - new Date(w.since)) / 864e5) + 1 : null);
  const days = (k) => span(data.windows?.[k]) || (k === 'range' ? span(data.range) || 30 : Number(k.slice(1)));
  for (const k of key === 'range' ? ['range'] : [key, 'd7', 'range']) {
    const row = ins[k]?.[level]?.[id];
    if (row) return { row, days: days(k) };
  }
  return { row: null, days: days(key) };
}

function campaignBudget(data, camp, w) {
  if (camp.dailyBudget) return camp.dailyBudget;
  const sets = (data.adsets || []).filter((s) => s.campaignId === camp.id && s.dailyBudget && /^ACTIVE$/.test(s.status || ''));
  if (sets.length) return sum(sets, (s) => s.dailyBudget);
  return w?.spend && w.days ? w.spend / w.days : 0; // fall back to average spend over the CPP window
}

// Funnel stage whose rules apply. Unassigned campaigns are judged as the stage their frequency suggests.
const ruleStage = (funnel, acting) => (FUNNEL_RULES[funnel] ? funnel : acting || 'TOF');

function stageNotes(funnel, acting, f) {
  const notes = [];
  if (!acting || !FUNNEL_RULES[funnel] || acting === funnel) return notes;
  const deeper = STAGES.indexOf(acting) > STAGES.indexOf(funnel);
  if (funnel === 'TOF') notes.push(`Frequency ${f.toFixed(2)}: acting like ${acting}. This TOF is reaching engaged people. Refresh with colder creative, rename it ${acting} and launch a new TOF, or harshen exclusions (14D → 30D).`);
  else if (funnel === 'TOM' && deeper) notes.push(`Frequency ${f.toFixed(2)}: acting like ${acting}. Rename to ${acting} and launch a new TOM if budget allows.`);
  else if (funnel === 'TOM') notes.push(`Frequency ${f.toFixed(2)}: acting like TOF. Rename to TOF and create a true MOF.`);
  else if (deeper) notes.push(`Frequency ${f.toFixed(2)}: acting like ${acting}. The warm audience is saturating. Refresh creative or widen the inclusion window.`);
  else notes.push(`Frequency ${f.toFixed(2)}: acting like ${acting}. The audience may be too broad for ${funnel}. Check the inclusions.`);
  return notes;
}

function buildCampaigns({ data, settings, idealCpp, mer, judgeBy, win }) {
  const out = [];
  for (const camp of data.campaigns || []) {
    const range = derive(getWin(data, 'range', 'campaign', camp.id) || {});
    const active = /^ACTIVE$/.test(camp.status || '');
    if (!range.spend && !active) continue;
    const funnel = funnelOf(camp.name, settings.funnelOverrides?.[camp.id]);
    const cwin = winWithDays(data, `d${win.cpp}`, 'campaign', camp.id);
    const cw = derive(cwin.row || {});
    const fw = derive(getWin(data, `d${win.freq}`, 'campaign', camp.id) || {});
    const f = fw.frequency || 0;
    const acting = actingLike(f);
    const stage = ruleStage(funnel, acting);
    const rule = FUNNEL_RULES[stage];
    const band = perfBand(cw, idealCpp, mer, rule, judgeBy);
    const freqStatus = !acting ? 'none' : acting === stage ? 'ok' : STAGES.indexOf(acting) > STAGES.indexOf(stage) ? 'high' : 'low';

    let assess;
    if (!band) assess = { key: 'data', label: cw.spend ? 'No purchases yet' : 'Not enough data', tone: 'muted' };
    else if (band === 'good' && freqStatus !== 'high' && f && f <= rule.freqLow) assess = { key: 'star', label: 'Could be a star', tone: 'good' };
    else if (band !== 'bad' && freqStatus !== 'high') assess = { key: 'good', label: 'Looking good', tone: 'good' };
    else assess = { key: 'rehab', label: 'Needs rehab', tone: band === 'bad' ? 'bad' : 'warn' };

    const notes = stageNotes(funnel, acting, f);
    if (funnel === 'Unassigned') notes.push(`Add TOF / TOM / MOF / BOF to the campaign name, or set the stage in this table. Judged as ${stage}${acting ? ' (from its frequency)' : ''} until then.`);

    out.push({
      ...camp, funnel, stage, rule, active, range, cw: { ...cw, days: cwin.days }, fw, cppDays: cwin.days, freqDays: win.freq,
      band, acting, freqStatus, budget: campaignBudget(data, camp, { spend: cw.spend, days: cwin.days }), assess, notes,
    });
  }
  return out.sort((a, b) => (b.range.spend || 0) - (a.range.spend || 0));
}

// Calculator "Ad Set Summary": which stage each ad set acts like (only valid after 7+ days live)
function buildAdsets({ data, win }, campaigns) {
  const campBy = new Map(campaigns.map((c) => [c.id, c]));
  const out = [];
  for (const set of data.adsets || []) {
    const camp = campBy.get(set.campaignId);
    if (!camp) continue;
    const range = derive(getWin(data, 'range', 'adset', set.id) || {});
    const active = /^ACTIVE$/.test(set.status || '');
    if (!range.spend && !active) continue;
    const fw = derive(getWin(data, `d${win.freq}`, 'adset', set.id) || {});
    const acting = actingLike(fw.frequency);
    out.push({
      ...set, campaignName: camp.name, funnel: camp.funnel, active, range, fw, acting,
      mismatch: !!(acting && FUNNEL_RULES[camp.funnel] && acting !== camp.funnel),
    });
  }
  return out.sort((a, b) => (b.range.spend || 0) - (a.range.spend || 0));
}

function buildFunnelMix(campaigns) {
  const total = sum(campaigns, (c) => c.range.spend);
  const by = {};
  for (const c of campaigns) by[c.funnel] = (by[c.funnel] || 0) + (c.range.spend || 0);
  const present = Object.keys(by).filter((k) => by[k] > 0);
  // Liftoff Module 5: without a TOM campaign (small budgets), aim for 70% TOF / 30% MOF
  const twoTier = present.includes('TOF') && !present.includes('TOM');
  const bench = twoTier ? { TOF: { min: 0.65, max: 0.75 }, MOF: { min: 0.25, max: 0.35 } } : FUNNEL_SPEND;
  const rows = ['TOF', 'TOM', 'MOF', 'BOF', 'Unassigned'].filter((k) => by[k] || bench[k]).map((k) => {
    const share = safeDiv(by[k] || 0, total);
    const b = bench[k];
    const status = !b ? 'info' : share < b.min ? 'under' : share > b.max ? 'over' : 'ok';
    return { funnel: k, spend: by[k] || 0, share, bench: b, status };
  });
  return { total, rows, twoTier };
}

function buildBudgetMoves(campaigns, verdict) {
  const moves = [];
  const sections = {};
  for (const c of campaigns.filter((c) => c.active && c.budget)) (sections[c.funnel] = sections[c.funnel] || []).push(c);
  for (const [funnel, list] of Object.entries(sections)) {
    const winners = list.filter((c) => c.band === 'good' || (c.band === 'mid' && c.assess.key !== 'rehab'));
    const losers = list.filter((c) => c.band === 'bad');
    const plan = new Map(list.map((c) => [c.id, c.budget]));
    if (verdict === 'harder' || verdict === 'harder-light') {
      const step = verdict === 'harder' ? MAX_DAILY_BUDGET_CHANGE : MAX_DAILY_BUDGET_CHANGE / 2;
      winners.forEach((c) => plan.set(c.id, c.budget * (1 + step)));
    } else if (verdict === 'pull') {
      // Scale down: losers first; a section with no losers trims everything that isn't winning
      const cut = losers.length ? losers : list.filter((c) => !winners.includes(c));
      cut.forEach((c) => plan.set(c.id, c.budget * (1 - MAX_DAILY_BUDGET_CHANGE)));
    } else if (winners.length && losers.length) {
      // Hold the line: winners +20%, funded by losers so the section total stays the same
      const add = sum(winners, (c) => c.budget * MAX_DAILY_BUDGET_CHANGE);
      const pool = sum(losers, (c) => c.budget);
      const take = Math.min(add, pool * MAX_DAILY_BUDGET_CHANGE);   // no campaign moves more than 20% a day
      winners.forEach((c) => plan.set(c.id, c.budget + take * safeDiv(c.budget, sum(winners, (w) => w.budget))));
      losers.forEach((c) => plan.set(c.id, c.budget - take * safeDiv(c.budget, pool)));
    }
    for (const c of list) {
      const nb = plan.get(c.id);
      const delta = nb - c.budget;
      moves.push({
        id: c.id, name: c.name, funnel, cpp: c.cw.cpp, band: c.band, current: c.budget, next: nb, delta,
        action: Math.abs(delta) < 0.5 ? 'Hold' : delta > 0 ? `Increase ${pct(delta / c.budget, 0)}` : `Decrease ${pct(-delta / c.budget, 0)}`,
      });
    }
  }
  return moves;
}

// ---------------------------------------------------------------- ads: Marvel Math
export const MARVEL = {
  superhero: { label: 'SuperHero', action: 'Scale spend towards this ad and make variations', tone: 'good' },
  hero:      { label: 'Hero', action: 'Scale spend towards this ad', tone: 'good' },
  sidekick:  { label: 'Sidekick', action: 'Keep active, support Heroes', tone: 'warn' },
  civilian:  { label: 'Civilian', action: 'Monitor closely', tone: 'warn' },
  villain:   { label: 'Villain', action: 'Turn off', tone: 'bad' },
  nodata:    { label: 'No data', action: 'No spend or frequency in the window', tone: 'muted' },
  off:       { label: 'Off', action: 'Paused', tone: 'muted' },
};

function buildAds({ data, settings, idealCpp, mer, judgeBy, win }, campaigns) {
  const campBy = new Map(campaigns.map((c) => [c.id, c]));
  const rows = [];
  for (const ad of data.ads || []) {
    const camp = campBy.get(ad.campaignId);
    const range = derive(getWin(data, 'range', 'ad', ad.id) || {});
    const active = /^ACTIVE$/.test(ad.status || '');
    if (!range.spend && !active) continue;
    const funnel = camp?.funnel || funnelOf(ad.campaignName, settings.funnelOverrides?.[ad.campaignId]);
    const stage = camp?.stage || ruleStage(funnel, null);
    const rule = FUNNEL_RULES[stage];
    const cwin = winWithDays(data, `d${win.cpp}`, 'ad', ad.id);
    const cw = derive(cwin.row || {});
    const fw = derive(getWin(data, `d${win.freq}`, 'ad', ad.id) || {});
    const band = perfBand(cw, idealCpp, mer, rule, judgeBy);
    rows.push({ ...ad, funnel, stage, rule, active, range, cw, fw, cppDays: cwin.days, band, fBand: freqBand(fw.frequency, rule), campaign: camp });
  }

  const windowSpend = sum(rows, (r) => r.cw.spend || 0);
  // Reach relative to siblings in the same campaign (SuperHero = high reach hero)
  const reachByCamp = {};
  for (const r of rows) (reachByCamp[r.campaignId] = reachByCamp[r.campaignId] || []).push(r.fw.reach || 0);
  for (const r of rows) {
    const med = median(reachByCamp[r.campaignId].filter((x) => x > 0));
    r.highReach = med > 0 && (r.fw.reach || 0) >= med * settings.superHeroReachMultiple && reachByCamp[r.campaignId].length > 2;
    r.spendShare = safeDiv(r.cw.spend || 0, windowSpend);
    r.marvel = classify(r, win);
    r.flags = creativeFlags(r);
  }
  return rows.sort((a, b) => (b.cw.spend || 0) - (a.cw.spend || 0));
}

function classify(r, win) {
  const as = (key, extra = {}) => ({ key, ...MARVEL[key], ...extra });
  if (!r.active) return as('off');
  if (!r.cw.spend || !r.fBand) return as('nodata');
  if (!r.band) return as('civilian', { action: 'Monitor closely (no purchases yet)' });
  let key = MARVEL_MATRIX[r.rule.matrix][`${r.fBand}-${r.band}`];
  if (key === 'hero' && r.highReach) key = 'superhero';
  // With regular conversion, 2 or fewer purchases isn't enough to cement a Hero or Sidekick
  const baby = !win.long && ['hero', 'superhero', 'sidekick'].includes(key) && (r.cw.purchases || 0) <= BABY_MAX_CONVERSIONS;
  return as(key, baby ? { baby: true, why: `Only ${r.cw.purchases || 0} conversion${r.cw.purchases === 1 ? '' : 's'}: not enough to cement itself as a true ${MARVEL[key].label} yet` } : {});
}

function creativeFlags(r) {
  const m = r.range, flags = [];
  if (!m.impressions) return flags;
  if (m.hookRate != null && m.hookRate < CREATIVE_BENCHMARKS.hookRate)
    flags.push({ k: 'hook', text: `Hook ${pct(m.hookRate, 0)} (< 25%): rework the first 3 seconds and thumbnail. Lead with the stone in motion or a face.` });
  if (m.hookRate != null && m.hookRate >= CREATIVE_BENCHMARKS.hookRate && m.holdRate != null && m.holdRate < CREATIVE_BENCHMARKS.holdRate)
    flags.push({ k: 'hold', text: `Hold ${pct(m.holdRate, 0)} (< 10%): good hook but viewers leave. Cut length, show the product earlier, add captions.` });
  if (m.ctr < CREATIVE_BENCHMARKS.ctr && m.impressions > 1000)
    flags.push({ k: 'ctr', text: `Link CTR ${pct(m.ctr, 2)} (< 1%): weak click intent. Test a sharper headline, a clearer reason to buy now, or a gift angle.` });
  if (m.ctr >= CREATIVE_BENCHMARKS.ctr && m.linkClicks > 40 && m.cvr < 0.005)
    flags.push({ k: 'cvr', text: `Clicks convert at ${pct(m.cvr, 2)}: the ad promises something the page doesn't deliver. Check the destination URL matches the product shown.` });
  if (m.atc > 4 && m.purchases / m.atc < 0.15)
    flags.push({ k: 'checkout', text: `${Math.round(m.atc)} add-to-carts but few purchases: check shipping cost, delivery times and trust badges at checkout.` });
  if (r.fBand === 'high') flags.push({ k: 'fatigue', text: `Frequency ${r.fw.frequency.toFixed(2)} is at or above ${r.rule.freqHigh} for ${r.stage}: creative fatigue. Prepare a refresh.` });
  return flags;
}

// ---------------------------------------------------------------- refresh
function buildRefresh(campaigns, ads) {
  return campaigns.filter((c) => c.active).map((c) => {
    const list = ads.filter((a) => a.campaignId === c.id);
    const activeAds = list.filter((a) => a.active);
    const heroes = activeAds.filter((a) => ['hero', 'superhero'].includes(a.marvel.key));
    const villains = activeAds.filter((a) => a.marvel.key === 'villain');
    const survivors = activeAds.length - villains.length;
    const launched = list.length || 1;
    const remaining = survivors / launched;
    const band = REFRESH.bands.find((b) => c.budget <= b.maxSpend);
    const needTopUp = (!heroes.length && remaining < REFRESH.remainingThreshold) || survivors < band.min;
    const add = needTopUp ? Math.max(band.min - survivors, 1) : 0;
    return {
      id: c.id, name: c.name, funnel: c.funnel, budget: c.budget, launched: list.length, active: activeAds.length,
      heroes: heroes.length, villains: villains.length, survivors, remaining, band, needTopUp, add,
      reason: needTopUp
        ? (survivors < band.min ? `Only ${survivors} healthy ad${survivors === 1 ? '' : 's'}; ${money(c.budget)}/day supports ${band.min}–${band.max}.` : `No heroes and only ${pct(remaining, 0)} of the batch left.`)
        : heroes.length ? `${heroes.length} hero ad${heroes.length > 1 ? 's' : ''} carrying the campaign.` : 'Enough ads still live.',
    };
  });
}

// ---------------------------------------------------------------- creative attribute analysis
export function parseName(name, naming) {
  const parts = String(name || '').split(naming.separator).map((s) => s.trim());
  if (parts.length < 2) return null;
  const o = {};
  naming.fields.forEach((f, i) => { if (parts[i]) o[f] = parts[i]; });
  return o;
}

function buildCreative(ads, naming, idealCpp) {
  const withSpend = ads.filter((a) => a.range.spend > 0);
  const parsed = withSpend.map((a) => ({ a, attrs: parseName(a.name, naming) }));
  const unnamed = parsed.filter((p) => !p.attrs).map((p) => p.a.name);
  const tot = derive(withSpend.reduce((t, a) => { for (const k of ['spend', 'impressions', 'linkClicks', 'purchases', 'purchaseValue', 'video3s', 'thruplay']) t[k] = (t[k] || 0) + (a.range[k] || 0); return t; }, {}));
  const fields = naming.fields.slice(1).map((field) => { // skip the free-text concept field
    const groups = {};
    for (const { a, attrs } of parsed) {
      if (!attrs?.[field]) continue;
      const g = (groups[attrs[field]] = groups[attrs[field]] || { value: attrs[field], ads: 0 });
      g.ads++;
      for (const k of ['spend', 'impressions', 'linkClicks', 'purchases', 'purchaseValue', 'video3s', 'thruplay']) g[k] = (g[k] || 0) + (a.range[k] || 0);
    }
    const rows = Object.values(groups).map(derive).sort((x, y) => (x.cpp ?? Infinity) - (y.cpp ?? Infinity));
    const judged = rows.filter((r) => r.spend >= idealCpp && r.cpp != null);   // only rows with purchases have a CPP to compare
    return { field, rows, best: judged[0] || null, worst: judged.length > 1 ? judged[judged.length - 1] : null };
  });

  // Top creatives by efficiency (min spend = one ideal CPP)
  const ranked = withSpend.filter((a) => a.range.spend >= idealCpp)
    .sort((x, y) => (x.range.cpp ?? Infinity) - (y.range.cpp ?? Infinity));
  const brief = {};
  for (const f of fields) if (f.best && f.rows.length > 1) brief[f.field] = f.best.value;
  return { fields, unnamed, ranked, top: ranked.slice(0, 5), bottom: ranked.slice(Math.max(5, ranked.length - 5)).reverse(), brief, total: tot };
}

// ---------------------------------------------------------------- action plan
function buildActions({ clarity, funnel, campaigns, ads, funnelMix, budget, refresh, creative, c, unit, t }) {
  const A = [];
  const push = (priority, area, text, why) => A.push({ priority, area, text, why });

  push(1, 'Clarity', clarity.scenario ? `Scenario ${clarity.scenario}: ${clarity.verdict.label}` : clarity.verdict.label, clarity.verdict.why);
  if (clarity.scenario && clarity.scenario > 1) push(2, 'Clarity', `Run the Ecommerce Evaluation: ${clarity.verdict.evaluate.split(':')[0].replace(/^Yes, /, '')}`, clarity.verdict.evaluate);
  for (const ad of ads.filter((a) => a.marvel.key === 'villain'))
    push(1, 'Ads', `Turn off "${ad.name}"`, `CPP ${ad.cw.cpp ? money(ad.cw.cpp) : 'no purchases'} on ${money(ad.cw.spend)} over ${ad.cppDays} days; frequency ${ad.fw.frequency?.toFixed(2) || '—'}.`);
  for (const m of budget.filter((m) => m.action !== 'Hold'))
    push(1, 'Budget', `${m.action} "${m.name}": ${money(m.current)} → ${money(m.next)}/day`, `CPP ${m.cpp ? money(m.cpp) : '—'} (${m.band || 'no purchases'}). Max change 20% a day to avoid resetting learning.`);
  for (const r of refresh.filter((r) => r.needTopUp))
    push(1, 'Refresh', `Add ${r.add} new ad${r.add > 1 ? 's' : ''} to "${r.name}"`, r.reason);
  for (const f of funnelMix.rows.filter((r) => r.status === 'under' || r.status === 'over'))
    push(2, 'Funnel', `${f.funnel} spend is ${pct(f.share, 0)} (${f.status === 'under' ? 'below' : 'above'} ${pct(f.bench.min, 0)}–${pct(f.bench.max, 0)})`, 'Rebalance budget across funnel sections over the next few days.');
  for (const cp of campaigns) for (const n of cp.notes) push(2, 'Campaign', `"${cp.name}": ${n.split(':')[0]}`, n);
  for (const d of funnel.diag.filter((d) => d.tone === 'bad')) push(2, 'Conversion', d.title, d.body.replace(/<[^>]+>/g, ''));
  for (const l of clarity.vcLines.filter((l) => l.share > l.max && t.total))
    push(3, 'Costs', `${l.label} is ${pct(l.share)} of revenue (benchmark < ${pct(l.max, 0)})`, l.fix);
  const briefParts = Object.entries(creative.brief).map(([k, v]) => `${k}: ${v}`);
  if (briefParts.length) push(3, 'Creative', `Next batch brief: ${briefParts.join(' · ')}`, 'Built from the lowest-CPP value in each naming field (min spend = one ideal CPP).');
  if (creative.unnamed.length) push(3, 'Creative', `${creative.unnamed.length} ad(s) don't follow the naming convention`, 'Rename as "Concept - Format - Media - Angle - Tone - Focus" so creative analysis can group them.');
  return A.sort((a, b) => a.priority - b.priority);
}
