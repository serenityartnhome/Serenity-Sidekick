// Run: node tests/engine.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAll, perfBand, freqBand, actingLike, funnelOf, parseName } from '../site/js/core/engine.js';
import { buildDemo } from '../site/js/core/demo.js';
import { parseShopifyCSV, mergeDaily } from '../site/js/sources/shopify.js';
import { parseMetaCSV, mergeMetaExport } from '../site/js/sources/metaCsv.js';
import * as views from '../site/js/views/views.js';
import { DEFAULT_COSTS, DEFAULT_TARGETS, DEFAULT_SETTINGS, DEFAULT_NAMING, FUNNEL_RULES } from '../site/js/core/config.js';

const freshState = () => ({
  costs: structuredClone(DEFAULT_COSTS), targets: structuredClone(DEFAULT_TARGETS),
  settings: structuredClone(DEFAULT_SETTINGS), naming: structuredClone(DEFAULT_NAMING),
  history: null, experiments: [],
});

test('performance bands follow the calculator multipliers per funnel stage', () => {
  const ideal = 100, mer = 0.4;
  const m = (cpp, purchases = 1) => ({ spend: cpp * purchases, purchases, cpp, roas: 0 });
  assert.equal(perfBand(m(200), ideal, mer, FUNNEL_RULES.TOF), 'good');   // TOF good ≤ 2×
  assert.equal(perfBand(m(300), ideal, mer, FUNNEL_RULES.TOF), 'mid');
  assert.equal(perfBand(m(400), ideal, mer, FUNNEL_RULES.TOF), 'bad');    // TOF bad ≥ 4×
  assert.equal(perfBand(m(100), ideal, mer, FUNNEL_RULES.MOF), 'good');   // MOF good ≤ 1×
  assert.equal(perfBand(m(200), ideal, mer, FUNNEL_RULES.MOF), 'bad');    // MOF bad ≥ 2×
  assert.equal(perfBand(m(75), ideal, mer, FUNNEL_RULES.BOF), 'good');    // BOF good ≤ 0.75×
  assert.equal(perfBand({ spend: 150, purchases: 0 }, ideal, mer, FUNNEL_RULES.TOF), null);  // no purchases yet
  assert.equal(perfBand({ spend: 400, purchases: 0 }, ideal, mer, FUNNEL_RULES.TOF), 'bad'); // spent past the bad line
  // ROAS mode: good ≥ 1 ÷ (MER × good multiple)
  assert.equal(perfBand({ spend: 100, purchases: 1, roas: 1.25 }, ideal, mer, FUNNEL_RULES.TOF, 'roas'), 'good');
  assert.equal(perfBand({ spend: 100, purchases: 1, roas: 0.6 }, ideal, mer, FUNNEL_RULES.TOF, 'roas'), 'bad');
  assert.equal(freqBand(1.4, FUNNEL_RULES.TOF), 'low');
  assert.equal(freqBand(1.6, FUNNEL_RULES.TOF), 'mid');
  assert.equal(freqBand(1.8, FUNNEL_RULES.TOF), 'high');
  assert.deepEqual([1.9, 2.5, 4.9, 5].map(actingLike), ['TOF', 'TOM', 'MOF', 'BOF']);
});

test('ideal MER = 100% − (VC% + GST% + ideal profit)', () => {
  const st = freshState();
  const M = computeAll(buildDemo(30), st);
  const g = M.goals;
  assert.ok(Math.abs(g.formulaMer - (1 - g.vcPct - g.gstPct - 0.15)) < 1e-9);
  assert.ok(g.merFloor < g.targetMer && g.targetMer < g.merCeiling);
  assert.ok(Math.abs(M.unit.idealCpp - M.unit.aov * g.targetMer) < 1e-9);
  st.targets.targetMerOverride = 0.3;
  assert.equal(computeAll(buildDemo(30), st).goals.targetMer, 0.3);
});

test('funnel stage comes from the campaign name', () => {
  assert.equal(funnelOf('TOF | Prospecting'), 'TOF');
  assert.equal(funnelOf('Serenity - MOF - Retargeting'), 'MOF');
  assert.equal(funnelOf('Broad Advantage+ Shopping'), 'TOF');
  assert.equal(funnelOf('Something else'), 'Unassigned');
  assert.equal(funnelOf('TOF | x', 'TOM'), 'TOM');
  assert.equal(funnelOf('STOFFEL sale'), 'Unassigned'); // no false match inside words
});

test('ad names parse with the Module 5 convention', () => {
  const p = parseName('Lab Puppy Green Background - Single - Image - USP - Direct - Product', DEFAULT_NAMING);
  assert.deepEqual(p, { Concept: 'Lab Puppy Green Background', Format: 'Single', Media: 'Image', Angle: 'USP', Tone: 'Direct', Focus: 'Product' });
  assert.equal(parseName('Untitled ad', DEFAULT_NAMING), null);
});

test('profit stack adds up to revenue', () => {
  const M = computeAll(buildDemo(30), freshState());
  const s = M.costs.shares;
  assert.ok(Math.abs(s.vc + s.mer + s.tax + s.profit - 1) < 1e-9);
  assert.ok(Math.abs(M.funnel.merChain - M.totals.spend / M.totals.total) < 1e-9, 'MER = CPC ÷ RPC');
});

test('demo exercises every Marvel Math class and the action plan', () => {
  const M = computeAll(buildDemo(30), freshState());
  const keys = new Set(M.ads.map((a) => a.marvel.key));
  for (const k of ['hero', 'sidekick', 'civilian', 'villain']) assert.ok(keys.has(k), `missing ${k}`);
  assert.ok(M.actions.length > 0);
  assert.ok(M.actions.every((a, i, arr) => i === 0 || arr[i - 1].priority <= a.priority), 'actions sorted by priority');
});

test('budget moves never exceed ±20% per campaign', () => {
  for (const verdictCost of [0.3, 0.6]) {
    const st = freshState();
    st.costs.cogsPct = verdictCost; // shifts the clarity verdict
    const M = computeAll(buildDemo(30), st);
    for (const m of M.budget) assert.ok(Math.abs(m.delta) <= m.current * 0.2 + 1e-6, `${m.name} ${m.delta}`);
  }
});

test('every tab renders without undefined/NaN for demo and empty data', () => {
  const empty = { source: { meta: 'none', shopify: 'none' }, shopifyDaily: [], metaDaily: [], campaigns: [], adsets: [], ads: [], insights: {}, windows: {}, range: { since: '2026-09-19', until: '2026-10-18' } };
  const ui = { adsFilter: {}, done: new Set(), editingEx: null };
  for (const data of [buildDemo(30), buildDemo(7), empty]) {
    for (const sale of [false, true]) {
      const st = freshState(); st.settings.saleMode = sale;
      const M = computeAll(data, st);
      for (const t of ['overview', 'conversion', 'campaigns', 'ads', 'email', 'costs', 'settings']) {
        const text = views[t](M, st, ui).replace(/<[^>]*>/g, ' ');
        assert.ok(!/\bundefined\b|\bNaN\b/.test(text), `${t}: ${(text.match(/.{30}(undefined|NaN).{10}/) || [])[0]}`);
      }
    }
  }
});

test('Shopify CSV formats are detected and merged', () => {
  const sales = parseShopifyCSV('Day,Orders,Gross sales,Discounts,Returns,Net sales,Shipping charges,Taxes,Total sales\n2026-10-01,2,"$500.00",-$50.00,$0.00,450.00,9.99,0,459.99\n');
  assert.equal(sales.kind, 'sales over time');
  const sess = parseShopifyCSV('Day,Online store sessions\n2026-10-01,"1,210"\n');
  assert.equal(sess.kind, 'sessions over time');
  const merged = mergeDaily(sales.daily, sess.daily);
  assert.equal(merged[0].orders, 2);
  assert.equal(merged[0].sessions, 1210);
  const orders = parseShopifyCSV('Name,Financial Status,Created at,Subtotal,Shipping,Taxes,Total,Discount Amount\n#1001,paid,2026-10-01 10:00:00 +1000,180,10,0,190,20\n#1001,,,,,,,\n');
  assert.equal(orders.kind, 'orders export');
  assert.equal(orders.daily[0].orders, 1);
  assert.equal(orders.daily[0].gross, 200);
});

test('Meta CSV: delivery status and exact frequency', () => {
  const csv = 'Campaign name,Ad set name,Ad name,Ad delivery,Amount spent (AUD),Impressions,Reach,Frequency,Link clicks,Purchases,Purchases conversion value\n'
    + 'TOF | A,Broad,Jade - Single - Video - USP - Direct - Product,active,120.5,8000,5000,1.6,90,2,410\n'
    + 'MOF | B,180D,Reviews - Single - Image - Testimonial - Direct - Product,inactive,40,2000,700,2.86,30,1,190\n';
  const m = parseMetaCSV(csv);
  assert.deepEqual(m.ads.map((a) => a.status), ['ACTIVE', 'INACTIVE']);
  assert.equal(Object.values(m.insights.ad)[1].frequency, 2.86);
});

test('Meta CSV exports slot into windows by their reporting dates', () => {
  const head = 'Reporting starts,Reporting ends,Ad name,Ad delivery,Amount spent (AUD),Impressions,Reach,Frequency,Link clicks,Results,Result indicator,Purchase ROAS (return on ad spend)\n';
  const four = head + '2026-10-16,2026-10-19,,,150,9000,6000,1.5,,,,\n'
    + '2026-10-16,2026-10-19,Jade - Single - Video - USP - Direct - Product,active,100,6000,4000,1.5,60,1,actions:offsite_conversion.fb_pixel_purchase,2.1\n'
    + '2026-10-16,2026-10-19,Agate - Single - Image - Story - Soft - Product,inactive,50,3000,2500,1.2,20,0,actions:offsite_conversion.fb_pixel_purchase,\n';
  const seven = four.replaceAll('2026-10-16', '2026-10-13').replace(',1.5,,,,', ',1.9,,,,');
  const data = { insights: {}, windows: {}, campaigns: [], adsets: [], ads: [], metaDaily: [] };
  assert.match(mergeMetaExport(data, parseMetaCSV(four)), /4-day export.*4-day window \+ range/);
  assert.match(mergeMetaExport(data, parseMetaCSV(seven)), /7-day export.*7-day window \+ range/);
  assert.equal(data.windows.range.since, '2026-10-13');
  assert.equal(data.ads.length, 2);
  const cid = data.campaigns[0].id;
  assert.equal(data.insights.d7.campaign[cid].frequency, 1.9);            // summary row: exact
  const jade = Object.values(data.insights.d4.ad)[0];
  assert.equal(jade.purchases, 1);
  assert.ok(Math.abs(jade.purchaseValue - 210) < 1e-9);                   // from ROAS × spend
  const M = computeAll({ ...data, source: { meta: 'csv', shopify: 'none' }, shopifyDaily: [], range: { since: '2026-09-20', until: '2026-10-19' } }, freshState());
  assert.equal(M.ads.find((a) => a.name.startsWith('Jade')).marvel.key !== 'nodata', true);
});

test('connector snapshot expands into a dataset and the Email tab renders', async () => {
  const { fromConnector } = await import('../site/js/sources/connector.js');
  const raw = {
    pulledAt: '2026-10-20T00:00:00+10:00', today: '2026-10-20',
    shopify: { sales: [['2026-10-19', 2, 400, 0, 0, 400, 10, 0, 410, 1, 1], ['2026-10-20', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]], sessions: [['2026-10-19', 300], ['2026-10-20', 120]] },
    meta: {
      campaigns: [{ id: 'c1', name: 'TOF | Test', status: 'ACTIVE', dailyBudget: 50 }],
      adsets: [{ id: 's1', name: 'Set', campaignId: 'c1', status: 'ACTIVE' }],
      ads: [{ id: 'a1', name: 'Ad one', campaignId: 'c1', adsetId: 's1', status: 'ACTIVE' }, { id: 'a2', name: 'Ad two', campaignId: 'c1', adsetId: 's1', status: 'ACTIVE' }],
      windows: { range: { since: '2026-09-21', until: '2026-10-20' }, d7: { since: '2026-10-14', until: '2026-10-20' } },
      insights: {
        range: { campaign: { c1: [100, 5000, 3000, 1.6, 120, 1, 410, 5, 2, 100, 0, 0] }, adset: { s1: [100, 5000, 3000, 1.6, 120, 1, 410, 5, 2, 100, 0, 0] }, ad: { a1: [90, 4500, 2800, 1.6, 110, 1, 410, 5, 2, 95, 0, 0], a2: [10, 500, 400, 1.25, 10, 0, 0, 0, 0, 5, 0, 0] } },
        d7: { campaign: { c1: [40, 2000, 1500, 1.33, 50, 1, 410, 2, 1, 45, 0, 0] }, adset: { s1: [40, 2000, 1500, 1.33, 50, 1, 410, 2, 1, 45, 0, 0] }, ad: { a1: [40, 2000, 1500, 1.33, 50, 1, 410, 2, 1, 45, 0, 0] } },
      },
      daily: [['2026-10-19', 30, 1500, 40, 1, 410]],
    },
    klaviyo: { period: 'test', flows: [['f1', 'Unengaged', 'draft', 100, 100, 10, 1, 0, 0, 0, 5, 0]], campaigns: [['Promo', '2026-08-03', 'Popup (whole list)', 1000, 990, 200, 10, 1, 150, 0.002]] },
  };
  const { dataset, email } = fromConnector(raw);
  assert.equal(dataset.source.meta, 'connector');
  assert.equal(dataset.shopifyDaily[0].sessions, 300);
  assert.equal(dataset.insights.d7.ad.a2.spend, 0);                     // no spend in the window, not missing
  assert.equal(dataset.ads[0].campaignName, 'TOF | Test');
  const st = { ...freshState(), email };
  const M = computeAll(dataset, st);
  assert.equal(M.ads.find((a) => a.id === 'a2').marvel.key, 'nodata');
  const html = views.email(M, st, {}).replace(/<[^>]*>/g, ' ');
  assert.match(html, /Unengaged/);
  assert.ok(!/\bundefined\b|\bNaN\b/.test(html));
});

test('Check Daily Equation picks the right scenario from 3-day and month-to-date MER', () => {
  const st = freshState();
  Object.assign(st.costs, { cogsPct: 0, shippingPerOrder: 0, packagingPerOrder: 0, paymentPct: 0, paymentFixed: 0 });
  st.costs.fixed = []; st.costs.otherMarketing = [];   // VC 0% → MER ceiling = 100% − 10% profit = 90%
  const run = (spendFor) => {
    const days = Array.from({ length: 30 }, (_, i) => `2026-09-${String(i + 1).padStart(2, '0')}`);
    const data = {
      source: { meta: 'csv', shopify: 'csv' }, campaigns: [], adsets: [], ads: [], insights: {}, windows: {},
      range: { since: '2026-09-01', until: '2026-09-30' },
      shopifyDaily: days.map((date) => ({ date, orders: 5, net: 1000, total: 1000, shipping: 0, taxes: 0, sessions: 500 })),
      metaDaily: days.map((date, i) => ({ date, spend: spendFor(i), impressions: 1000, linkClicks: 20 })),
    };
    return computeAll(data, st).clarity;
  };
  assert.equal(run(() => 500).scenario, 1);                          // both within → scale
  assert.equal(run((i) => (i < 27 ? 1500 : 500)).scenario, 2);       // month high, last 3 days fine
  assert.equal(run((i) => (i < 27 ? 300 : 1500)).scenario, 3);       // month fine, last 3 days high
  assert.equal(run(() => 1500).scenario, 4);                         // both high → scale down
  const c = run((i) => (i < 27 ? 300 : 1500));
  assert.equal(c.verdict.key, 'hold');
  assert.deepEqual(c.mer3Window, { since: '2026-09-28', until: '2026-09-30' });
});

test('attribution: visits map to channels and models credit them', async () => {
  const { channelOf, buildAttributionModel } = await import('../site/js/core/attribution.js');
  const v = (source, utmSource = null, utmMedium = null, utmCampaign = null, sourceType = null) => ({ source, sourceType, utmSource, utmMedium, utmCampaign, utmContent: null, landingPath: '/', referrer: null });
  assert.equal(channelOf(v('Instagram', 'facebook', 'paid', '120200000000000001')), 'Meta ads');
  assert.equal(channelOf(v('an unknown source', null, 'paid', '120200000000000001')), 'Meta ads');   // campaign id alone
  assert.equal(channelOf(v('an unknown source', 'ig', 'social')), 'Social (organic / untagged)');     // link in bio
  assert.equal(channelOf(v('https://facebook.com/')), 'Social (organic / untagged)');
  assert.equal(channelOf(v('Google', null, null, null, 'SEO')), 'Organic search');
  assert.equal(channelOf(v('email', 'Klaviyo', 'email')), 'Email');
  assert.equal(channelOf(v('ChatGPT', 'chatgpt.com')), 'AI assistants');
  assert.equal(channelOf(v('direct')), 'Direct');
  assert.equal(channelOf(null), 'No journey');

  const meta = v('Instagram', 'facebook', 'paid', '120200000000000001'), direct = v('direct'), google = v('Google', null, null, null, 'SEO');
  const o = (name, value, first, last) => ({ name, createdAt: '2026-10-01T02:00:00Z', value, isNew: true, daysToConversion: 1, visits: 2, firstVisit: first, lastVisit: last });
  const A = buildAttributionModel({
    ordersWindow: { since: '2026-09-01', until: '2026-10-20' },
    orders: [o('#1', 100, meta, direct), o('#2', 200, google, google), o('#3', 300, meta, google), o('#4', 0, meta, meta)],
    metaDaily: [{ date: '2026-10-01', spend: 100, purchases: 3, purchaseValue: 450 }], ads: [],
  });
  const rev = (model, ch) => A.models[model].rows.find((r) => r.channel === ch)?.revenue || 0;
  assert.equal(A.orderCount, 3);                         // $0 orders left out
  assert.equal(rev('first', 'Meta ads'), 400);
  assert.equal(rev('last', 'Meta ads'), 0);
  assert.equal(rev('lastNonDirect', 'Meta ads'), 100);   // #1 ended direct, so its first visit gets the credit
  assert.equal(rev('linear', 'Meta ads'), 200);          // half of #1 (50) + half of #3 (150)
  assert.equal(A.meta.byModel.first.roas, 4);
  assert.equal(A.meta.claimedRoas, 4.5);
});
