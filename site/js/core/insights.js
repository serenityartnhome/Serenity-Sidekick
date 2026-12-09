// Ranked, data-driven findings across attribution, traffic, store, Meta breakdowns, products
// and email. Pure: (model, data, state) -> [{ area, tone, priority, title, detail }].
// Every rule checks its data exists, so demo or partial data just yields fewer insights.
import { safeDiv, sum, money, pct, mult } from './util.js';

export function buildInsights(M, data, state) {
  const out = [];
  const add = (priority, area, tone, title, detail) => out.push({ priority, area, tone, title, detail });
  const A = M.attrModel, be = M.unit.breakEvenROAS;

  // ---------------- attribution
  if (A?.available) {
    const meta = A.meta, f = meta.byModel.first, l = meta.byModel.last, lnd = meta.byModel.lastNonDirect;
    const organic = A.models.lastNonDirect.rows.find((r) => r.channel === 'Organic search');
    if (f.orders >= 3 && f.orders >= l.orders * 1.5)
      add(1, 'Attribution', 'info', `Meta ads start ${f.orders} of ${A.orderCount} orders but are the last click on only ${l.orders}`,
        `${pct(A.journey.metaFirst.returnedDirect, 0)} of Meta-first buyers came back directly and bought after ${A.journey.metaFirst.avgVisits.toFixed(1)} visits on average. Shopify's own channel report (last click) badly undercounts Meta: judge it on first click, MER and Meta's own count, not on Shopify's referrer report.`);
    if (meta.claimedPurchases && f.orders)
      add(1, 'Attribution', meta.claimedValue > f.revenue * 1.4 ? 'warn' : 'good',
        `Meta claims ${meta.claimedPurchases} purchases (${money(meta.claimedValue)}); store journeys show ${f.orders} orders (${money(f.revenue)}) started by Meta`,
        `Meta ROAS: ${mult(meta.claimedRoas)} by Meta's count, ${mult(f.roas)} by first click, ${mult(l.roas)} by last click, against break-even ${mult(be)}. The truth sits between first click and Meta's count: Meta also gets credit for view-through and cross-device sales that journeys can't see, and some "organic" homepage visits are likely people searching the brand after seeing an ad.`);
    if (organic && organic.revenue >= lnd.revenue * 0.8)
      add(1, 'Attribution', 'good', `Organic search brings as much revenue as Meta: ${money(organic.revenue)} from ${organic.orders} orders`,
        'Google organic is a major, free channel. Protect it: keep product pages and collection pages indexed, add reviews and FAQs, and watch for brand searches growing when Meta spend rises.');
    const homepage = A.orders.filter((o) => o.first === 'Organic search' && o.firstVisit?.landingPath === '/').length;
    if (homepage >= 3)
      add(2, 'Attribution', 'info', `${homepage} organic-search buyers landed on the homepage`,
        'Homepage landings from Google are usually brand searches ("Serenity Art & Home"), so some of these were probably prompted by ads, word of mouth or email. A Google Ads brand campaign or Search Console would show the search terms.');
    if (A.journey.sameDayShare >= 0.6)
      add(2, 'Attribution', 'info', `${pct(A.journey.sameDayShare, 0)} of orders are placed within a day of the first visit`,
        `Median ${A.journey.medianDays} day, but buyers make ${A.journey.all.avgVisits.toFixed(1)} visits on average and ${A.journey.buckets.filter((b) => b.label !== 'Within a day').reduce((n, b) => n + b.orders, 0)} took 2+ days. A 7-day click window covers nearly everyone.`);
    const untagged = A.orders.filter((o) => o.first === 'Social (organic / untagged)' && /facebook|instagram/i.test(o.firstVisit?.source || ''));
    if (untagged.length)
      add(3, 'Attribution', 'warn', `${untagged.length} order${untagged.length > 1 ? 's' : ''} came from Facebook/Instagram links with no UTM tags`,
        'If these were ad clicks, the tracking parameters were dropped. Check every ad has URL parameters (utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.id}}&utm_content={{ad.id}}).');
  }

  // ---------------- traffic quality
  const T = data.traffic;
  if (T) {
    const ref = (n) => T.referrers.find((r) => r.name === n);
    const fb = ref('facebook'), ig = ref('instagram'), google = ref('google');
    if (fb && ig && ig.sessions > 300 && safeDiv(ig.carts, ig.sessions) < safeDiv(fb.carts, fb.sessions) / 3)
      add(1, 'Traffic', 'bad', `Instagram sends ${ig.sessions.toLocaleString()} sessions but only ${pct(safeDiv(ig.carts, ig.sessions), 1)} add to cart (Facebook: ${pct(safeDiv(fb.carts, fb.sessions), 1)})`,
        'Much of the Instagram traffic leaves straight away: accidental taps on Reels/Stories, or organic profile visits. Meta still reports Instagram feed and Reels purchases, so compare placements on the Ads tab before cutting anything.');
    if (google && google.sessions >= 100)
      add(2, 'Traffic', 'good', `Google visitors convert at ${pct(safeDiv(google.completed, google.sessions), 1)}, the best of any source`,
        `${google.sessions} sessions → ${google.completed} orders. Social converts at ${pct(safeDiv(sum(T.channels.filter((c) => c.name === 'social'), (c) => c.completed), sum(T.channels.filter((c) => c.name === 'social'), (c) => c.sessions)), 2)} per session (it's earlier in the journey).`);
    const ghost = T.channels.find((c) => (c.name === '(none)' || c.name === '') && c.checkouts > 10 && !c.completed);
    const direct = T.channels.find((c) => c.name === 'direct');
    if (ghost || (direct && direct.checkouts > direct.carts)) {
      const spikes = sessionSpikes(data.shopifyDaily || []);
      add(2, 'Traffic', 'warn', 'Some traffic looks automated: checkouts reached without carts, and none completed',
        `${direct ? `Direct: ${direct.carts} carts but ${direct.checkouts} checkouts and ${direct.completed} orders. ` : ''}${ghost ? `${ghost.sessions} sessions with no referrer reached checkout ${ghost.checkouts} times and never bought. ` : ''}${spikes.length ? `Session spikes with no matching sales (${spikes.join(', ')}) point to bots. ` : ''}Bots inflate sessions and drag down store conversion rate, so treat CR around those days with care.`);
    }
    const mob = T.devices.find((d) => d.name === 'mobile'), desk = T.devices.find((d) => d.name === 'desktop');
    if (mob && desk && desk.sessions > 200 && safeDiv(desk.completed, desk.sessions) < safeDiv(mob.completed, mob.sessions) / 3)
      add(2, 'Store', 'warn', `Desktop is ${pct(safeDiv(desk.sessions, sum(T.devices, (d) => d.sessions)), 0)} of sessions but converts at ${pct(safeDiv(desk.completed, desk.sessions), 2)} (mobile ${pct(safeDiv(mob.completed, mob.sessions), 2)})`,
        `${plural(desk.checkouts, 'desktop checkout')} → ${plural(desk.completed, 'order')}. ${metaDesktopShare(data) < 0.05 ? `Meta spends only ${pct(metaDesktopShare(data), 1)} on desktop, so this is mostly organic, overseas or bot traffic. ` : ''}Test the desktop checkout once yourself to rule out a real problem.`);
    const au = T.countries.find((c) => c.name === 'Australia'), total = sum(T.countries, (c) => c.sessions);
    if (au && total && au.sessions / total < 0.8)
      add(3, 'Store', 'info', `${pct(1 - au.sessions / total, 0)} of sessions come from outside Australia, converting at ${pct(safeDiv(sum(T.countries.filter((c) => c.name !== 'Australia'), (c) => c.sessions * c.cr), total - au.sessions), 2)}`,
        `Australia converts at ${pct(au.cr, 2)}. If ads target Australia only, the US/Asia traffic is organic or bots. Use Australia-only conversion rate as the real benchmark.`);
  }

  // ---------------- Meta breakdowns
  const B = data.metaBreakdowns;
  if (B) {
    const pl = B.placement.map((p) => ({ ...p, name: `${cap(p.platform)} ${p.position.replace(/_/g, ' ')}` }));
    const dead = pl.filter((p) => !p.atc && p.spend > 0);
    const deadSpend = sum(dead, (p) => p.spend), totalSpend = sum(pl, (p) => p.spend);
    const big = pl.filter((p) => p.spend >= totalSpend * 0.08).map((p) => ({ ...p, roas: safeDiv(p.purchaseValue, p.spend), atcRate: safeDiv(p.atc, p.linkClicks) }));
    if (big.length >= 2) {
      const best = [...big].sort((a, b) => b.roas - a.roas)[0], worst = [...big].sort((a, b) => a.roas - b.roas)[0];
      add(2, 'Meta', 'info', `Best placement: ${best.name} (${mult(best.roas)} ROAS on ${money(best.spend)}); weakest: ${worst.name} (${mult(worst.roas)} on ${money(worst.spend)})`,
        `Across the main placements: ${big.map((p) => `${p.name} ${money(p.spend)} → ${plural(p.purchases, 'purchase')}, ${pct(p.atcRate, 0)} of clicks add to cart`).join('; ')}. Single purchases swing ROAS a lot at this volume, so read add-to-cart rate as the steadier signal.`);
    }
    if (deadSpend > 5)
      add(3, 'Meta', 'info', `${money(deadSpend)} (${pct(safeDiv(deadSpend, totalSpend), 1)}) went to placements with no add-to-carts`,
        `${dead.filter((p) => p.spend >= 1).map((p) => p.name).join(', ')}. Small, so leave Advantage+ placements on unless it grows.`);
    const g = (gender) => B.ageGender.filter((r) => r.gender === gender);
    const fem = g('female'), male = g('male');
    if (fem.length && male.length) {
      const fs = sum(fem, (r) => r.spend), ms = sum(male, (r) => r.spend), fv = sum(fem, (r) => r.purchaseValue), mv = sum(male, (r) => r.purchaseValue);
      const fAtc = safeDiv(sum(fem, (r) => r.atc), sum(fem, (r) => r.linkClicks)), mAtc = safeDiv(sum(male, (r) => r.atc), sum(male, (r) => r.linkClicks));
      add(2, 'Meta', fAtc > mAtc * 1.5 ? 'info' : 'good', `Women: ${money(fs)} spend → ${money(fv)} (${mult(safeDiv(fv, fs))}); men: ${money(ms)} → ${money(mv)} (${mult(safeDiv(mv, ms))})`,
        `Women add to cart after ${pct(fAtc, 0)} of clicks vs ${pct(mAtc, 0)} for men. ${zeroSegments(B.ageGender)}`);
    }
    const iphone = B.device.find((d) => /iphone/i.test(d.device)), android = B.device.find((d) => /android phone/i.test(d.device));
    if (iphone && android && android.spend > 50)
      add(3, 'Meta', safeDiv(android.purchaseValue, android.spend) < safeDiv(iphone.purchaseValue, iphone.spend) / 2 ? 'warn' : 'info',
        `iPhone: ${money(iphone.spend)} → ${plural(iphone.purchases, 'purchase')} (${mult(safeDiv(iphone.purchaseValue, iphone.spend))}); Android: ${money(android.spend)} → ${plural(android.purchases, 'purchase')} (${mult(safeDiv(android.purchaseValue, android.spend))})`,
        `Android takes ${pct(safeDiv(android.spend, sum(B.device, (d) => d.spend)), 0)} of spend with ${pct(safeDiv(android.atc, android.linkClicks), 0)} add-to-cart rate (iPhone ${pct(safeDiv(iphone.atc, iphone.linkClicks), 0)}). Worth watching; don't exclude on one month of data.`);
  }
  if (data.metaOpportunity?.recs?.length) {
    const top = [...data.metaOpportunity.recs].sort((a, b) => b.points - a.points)[0];
    add(2, 'Meta', 'info', `Meta opportunity score ${data.metaOpportunity.score}/100; top recommendation: ${top.title} (+${top.points} points)`,
      `${top.lift}. The full list is on the Ads tab with links to apply each one in Ads Manager.`);
  }
  const bench = (data.metaBenchmark || []).filter((b) => b.vsBenchmark < 0);
  for (const b of bench) add(3, 'Meta', 'warn', `${b.name} ${b.metric} is ${pct(-b.vsBenchmark, 0)} below similar advertisers`, 'The other ad sets beat the benchmark. Refresh this ad set\'s creative or fold it into a stronger one (Meta also suggests combining similar ad sets).');

  // ---------------- products
  const P = data.products;
  if (P?.rows?.length) {
    const net = sum(P.rows, (r) => r.net), pixiu = P.rows.filter((r) => /pixiu/i.test(r.title));
    const top3 = [...P.rows].sort((a, b) => b.net - a.net).slice(0, 3);
    add(2, 'Products', 'info', `Pixiu pieces make ${pct(safeDiv(sum(pixiu, (r) => r.net), net), 0)} of top-product sales; top 3: ${top3.map((r) => short(r.title)).join(', ')}`,
      `Top 3 = ${pct(safeDiv(sum(top3, (r) => r.net), net), 0)} of net sales among the top 15 products (${P.window}). Lead creative and catalogue sets with Pixiu bracelets; test other categories as a separate angle.`);
    for (const r of P.rows.filter((x) => x.gross > 200 && (x.gross - x.net) / x.gross > 0.3))
      add(3, 'Products', 'warn', `${short(r.title)}: ${money(r.gross)} gross but ${money(r.net)} net (${pct((r.gross - r.net) / r.gross, 0)} discounted or refunded)`,
        'Check whether this is a discount code, a refund or a pricing issue with the custom builder.');
  }

  // ---------------- customers + email
  if (A?.available)
    add(3, 'Customers', 'info', `${pct(A.journey.all.newShare, 0)} of orders are from first-time customers`,
      'Almost all revenue is new-customer revenue, so retention (post-purchase flows, a second-purchase offer) is untapped upside.');
  const E = state.email;
  if (E?.flows?.length) {
    const fr = sum(E.flows, (x) => x.revenue), cr = sum(E.campaigns, (x) => x.revenue);
    add(3, 'Email', 'info', `Email flows made ${money(fr)} vs ${money(cr)} from campaigns (${E.period})`, 'See the Email tab for what to fix before Black Friday.');
  }

  const toneRank = { bad: 0, warn: 1, info: 2, good: 3 };
  return out.sort((a, b) => a.priority - b.priority || toneRank[a.tone] - toneRank[b.tone]);
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const metaDesktopShare = (data) => { const d = data.metaBreakdowns?.device || []; return safeDiv(sum(d.filter((x) => /desktop/i.test(x.device)), (x) => x.spend), sum(d, (x) => x.spend)); };
// Days with sessions over 3× the median and no orders: likely bot visits
function sessionSpikes(days) {
  const s = days.map((d) => d.sessions || 0).filter((x) => x > 0).sort((a, b) => a - b);
  const med = s.length ? s[Math.floor(s.length / 2)] : 0;
  const fmt = (iso) => new Date(iso + 'T00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  return days.filter((d) => med && d.sessions > med * 3 && !d.orders).map((d) => fmt(d.date)).slice(0, 5);
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace('_', ' ');
const short = (t) => t.split('|')[0].trim().replace(/ Bracelet$/, '');
function zeroSegments(rows) {
  const z = rows.filter((r) => r.spend >= 50 && !r.purchases);
  return z.length ? `No purchases yet from ${z.map((r) => `${r.gender === 'male' ? 'men' : 'women'} ${r.age} (${money(r.spend)})`).join(', ')}.` : '';
}
