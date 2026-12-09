// Thin Chart.js wrappers. Chart.js is loaded globally from cdnjs.
const live = [];

export function destroyAll() {
  while (live.length) live.pop().destroy();
}

function css(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function baseOptions(extra = {}) {
  const ink2 = css('--ink-2'), line = css('--line');
  return {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { labels: { color: ink2, boxWidth: 12, font: { size: 12 } } },
      tooltip: { padding: 10 },
    },
    scales: {
      x: { ticks: { color: ink2, maxRotation: 0, autoSkip: true, maxTicksLimit: 10 }, grid: { display: false } },
      y: { ticks: { color: ink2 }, grid: { color: line } },
    },
    ...extra,
  };
}

function make(id, config) {
  const el = document.getElementById(id);
  if (!el || !window.Chart) return null;
  const c = new window.Chart(el, config);
  live.push(c);
  return c;
}

const shortDate = (d) => {
  const [, m, day] = d.split('-');
  return `${+day}/${+m}`;
};
const $ = (v) => '$' + Math.round(v).toLocaleString('en-AU');

// Daily Meta spend (bars) vs Shopify revenue (line) with 3-day rolling MER on a % axis
export function spendRevenueChart(id, daily, targetMer) {
  const opts = baseOptions();
  opts.scales.y.ticks.callback = $;
  // Cap the MER axis: low-revenue days spike the rolling ratio and flatten everything else
  opts.scales.y2 = { position: 'right', min: 0, max: Math.max(1, targetMer * 2), ticks: { color: css('--ink-2'), callback: (v) => Math.round(v * 100) + '%' }, grid: { display: false } };
  opts.plugins.tooltip.callbacks = {
    label: (ctx) => ctx.dataset.yAxisID === 'y2'
      ? `${ctx.dataset.label}: ${ctx.raw == null ? '—' : (ctx.raw * 100).toFixed(1) + '%'}`
      : `${ctx.dataset.label}: ${$(ctx.raw)}`,
  };
  return make(id, {
    data: {
      labels: daily.map((d) => shortDate(d.date)),
      datasets: [
        { type: 'bar', label: 'Meta spend', data: daily.map((d) => d.spend), backgroundColor: css('--cinnabar') + '99', borderRadius: 3, order: 3 },
        { type: 'line', label: 'Shopify revenue', data: daily.map((d) => d.revenue), borderColor: css('--jade'), backgroundColor: css('--jade'), tension: .3, pointRadius: 0, borderWidth: 2, order: 1 },
        { type: 'line', label: 'Meta-attributed revenue', data: daily.map((d) => d.metaRevenue), borderColor: css('--gold'), borderDash: [4, 3], tension: .3, pointRadius: 0, borderWidth: 1.5, order: 2 },
        { type: 'line', label: '3-day MER', yAxisID: 'y2', data: daily.map((d) => (d.mer3 == null ? null : Math.min(d.mer3, Math.max(1, targetMer * 2)))), borderColor: css('--ink-2'), pointRadius: 0, borderWidth: 1.5, tension: .3, order: 0 },
        { type: 'line', label: 'Target MER', yAxisID: 'y2', data: daily.map(() => targetMer), borderColor: css('--ink-3'), borderDash: [2, 4], pointRadius: 0, borderWidth: 1, order: 0 },
      ],
    },
    options: opts,
  });
}

export function profitChart(id, daily) {
  const opts = baseOptions();
  opts.scales.y.ticks.callback = $;
  opts.plugins.tooltip.callbacks = { label: (ctx) => `${ctx.dataset.label}: ${$(ctx.raw)}` };
  let run = 0;
  return make(id, {
    data: {
      labels: daily.map((d) => shortDate(d.date)),
      datasets: [
        { type: 'bar', label: 'Daily profit before overheads', data: daily.map((d) => d.profit), backgroundColor: daily.map((d) => (d.profit >= 0 ? css('--jade') : css('--cinnabar')) + 'aa'), borderRadius: 3 },
        { type: 'line', label: 'Cumulative', data: daily.map((d) => (run += d.profit)), borderColor: css('--ink-2'), pointRadius: 0, borderWidth: 1.5, tension: .3 },
      ],
    },
    options: opts,
  });
}

// Monthly history from the financial model: spend vs revenue
export function historyChart(id, history) {
  const opts = baseOptions();
  opts.scales.y.ticks.callback = $;
  opts.plugins.tooltip.callbacks = { label: (ctx) => `${ctx.dataset.label}: ${$(ctx.raw)}` };
  return make(id, {
    data: {
      labels: history.map((m) => m.month),
      datasets: [
        { type: 'bar', label: 'Meta spend', data: history.map((m) => m.spend), backgroundColor: css('--cinnabar') + '99', borderRadius: 3 },
        { type: 'line', label: 'Revenue', data: history.map((m) => m.total), borderColor: css('--jade'), pointRadius: 3, borderWidth: 2, tension: .3 },
        { type: 'line', label: 'Meta-attributed', data: history.map((m) => m.purchaseValue), borderColor: css('--gold'), borderDash: [4, 3], pointRadius: 0, borderWidth: 1.5, tension: .3 },
      ],
    },
    options: opts,
  });
}

// Spend vs revenue scatter with the fitted line
export function scatterChart(id, points, fit, xLabel, yLabel) {
  const opts = baseOptions({ interaction: { mode: 'nearest', intersect: true } });
  opts.scales.x = { type: 'linear', title: { display: true, text: xLabel, color: css('--ink-2') }, ticks: { color: css('--ink-2'), callback: $ }, grid: { color: css('--line') } };
  opts.scales.y.title = { display: true, text: yLabel, color: css('--ink-2') };
  opts.scales.y.ticks.callback = $;
  opts.plugins.tooltip.callbacks = { label: (ctx) => `${ctx.raw.label || ''} spend ${$(ctx.raw.x)} → revenue ${$(ctx.raw.y)}` };
  const xs = points.map((p) => p.x);
  const lo = Math.min(...xs), hi = Math.max(...xs);
  const ds = [{ type: 'scatter', label: 'Periods', data: points, backgroundColor: css('--jade'), pointRadius: 5 }];
  if (fit) ds.push({ type: 'line', label: 'Trend', data: [{ x: lo, y: fit.a + fit.b * lo }, { x: hi, y: fit.a + fit.b * hi }], borderColor: css('--cinnabar'), borderDash: [5, 4], pointRadius: 0, borderWidth: 1.5 });
  return make(id, { data: { datasets: ds }, options: opts });
}

export function barChart(id, labels, values, { money = true, color = '--jade', horizontal = false } = {}) {
  const opts = baseOptions({ indexAxis: horizontal ? 'y' : 'x' });
  const axis = horizontal ? 'x' : 'y';
  opts.scales[axis].ticks.callback = money ? $ : (v) => v;
  opts.plugins.legend.display = false;
  return make(id, {
    type: 'bar',
    data: { labels, datasets: [{ data: values, backgroundColor: values.map((v) => (v == null ? css('--line') : css(color) + 'bb')), borderRadius: 4 }] },
    options: opts,
  });
}
