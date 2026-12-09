// Research & strategy screens: Research home, Outlier library, Trend radar, Question bank,
// Hook bank, Account audit, Brainstorm board and Strategy. (model, state, ui) -> HTML string.
import { esc, today, addDays } from '../core/util.js';
import { plan } from '../plan/planStore.js';
import {
  KINDS, PILLARS, OUTLIER_FORMATS, OUTLIER_TAGS, TREND_STATES, QUESTION_STATUSES, STALE_DAYS,
  rdata, outlierScore, isOneInTen, linkedIdeas, staleResearch, ideasByKind, trendState, researchHours, hookRows,
  auditSummary, brainstormMonth, upcomingDates, ageDays, weekOf,
} from '../plan/planner.js';
import {
  card, empty, addBtn, editBtn, head, badge, chip, avatar, shortDate, monthLabel, compact, quickSelect,
  exampleBanner, sourceChip,
} from '../plan/planUi.js';
import { STRATEGY_PROMPTS } from '../plan/planSeed.js';

const banners = () => exampleBanner();
const live = (kind) => plan.research.filter((r) => r.kind === kind && !r.archived);
const toIdea = (r, label = 'Turn into idea') => `<button class="btn" data-pact="research-to-idea" data-id="${esc(r.id)}">${label}</button>`;
const addResearch = (kind, label, cls = 'primary') => addBtn('research', label, { kind, owner: plan.me }, cls);
const bar = (n, max) => `<div class="progress"><span class="p-live" style="width:${max ? Math.min(100, (n / max) * 100) : 0}%"></span></div>`;

// ============================================================ RESEARCH HOME
export function research(M, state, ui) {
  const day = today();
  const wk = weekOf(day);
  const newOutliers = live('outlier').filter((r) => ageDays(r.created_at, day) <= 7).length;
  const useNow = live('trend').filter((r) => trendState(r, day).state === 'Use now').length;
  const open = live('question').filter((r) => rdata(r).q_status !== 'Answered').length;
  const soon = upcomingDates(plan.key_dates, day, 42).length;
  const stale = staleResearch(plan.research, plan.ideas, day);
  const { counts, unsourced } = ideasByKind(plan.ideas, plan.research);
  const maxCount = Math.max(1, ...Object.values(counts));
  const hours = researchHours(plan.research, plan.team, day);
  const totalH = hours.reduce((n, h) => n + h.hours, 0), totalCap = hours.reduce((n, h) => n + h.cap, 0);

  const stat = (label, n, sub, tab) => `<button class="kpi kpi-btn" data-tab="${tab}"><div class="label">${label}</div><div class="value">${n}</div><div class="sub">${sub} →</div></button>`;
  const quickAdd = `<div class="quick-add">${[['outlier', '+ Outlier'], ['trend', '+ Trend'], ['question', '+ Question'], ['search', '+ Search insight'], ['competitor', '+ Competitor'], ['post', '+ Own post']]
    .map(([k, l]) => addResearch(k, l, '')).join('')}</div>`;
  const examples = plan.research.length || plan.ideas.length ? '' : card('New here?', empty('Every screen is empty until you save research. Load a set of Serenity examples to see how it all connects, then remove them with one click.',
    '<button class="btn primary" data-pact="load-examples">Load examples</button>'));

  return `${banners()}${head('Research & strategy', 'Good ideas start here.', 'Research with a purpose. Turn useful findings into next month\'s content.', '<button class="btn primary" data-tab="brainstorm">Open brainstorm →</button>')}
    ${examples}
    <div class="kpis">${stat('New outliers', newOutliers, 'saved in the last 7 days', 'outliers')}${stat('Trends to use now', useNow, 'before they expire', 'trends')}
      ${stat('Open questions', open, 'not answered yet', 'questions')}${stat('Key dates ahead', soon, 'next 6 weeks', 'calendar')}</div>
    ${quickAdd}
    <div class="two-col"><div class="grid">
      ${card('Research that became ideas', `${Object.entries(KINDS).map(([k, v]) => `<div class="rbar"><span>${v.label}</span>${bar(counts[k], maxCount)}<b>${counts[k]}</b></div>`).join('')}
        <div class="small muted" style="margin-top:8px">One idea counts once, against its source. ${unsourced} idea${unsourced === 1 ? ' has' : 's have'} no source linked.</div>`, `${plan.ideas.length} ideas`)}
      ${card(`Stale research <span class="badge muted">${stale.length}</span>`, stale.length ? `<div class="p-list">${stale.map((r) => `<div class="mini-row"><div>${editBtn('research', r.id, r.title)}
          <div class="small muted">${KINDS[r.kind].one} · ${esc(r.owner || 'no owner')} · saved ${ageDays(r.created_at, day)} days ago</div></div>
          <div style="display:flex;gap:6px"><button class="btn" data-pact="archive" data-id="${esc(r.id)}">Archive</button>${toIdea(r)}</div></div>`).join('')}</div>`
        : empty('No stale research. Everything older than 30 days has become an idea or been archived.'), `over ${STALE_DAYS} days old, no idea linked`)}
    </div><div class="side-col">
      ${card("This week's research", `${hours.map((h) => `<div class="hour-row"><div class="kv">${avatar(h.name)} <span style="flex:1;margin-left:8px">${esc(h.name)}</span><b>${h.hours}/${h.cap} h</b></div>${bar(h.hours, h.cap)}
        <div class="small muted">${h.cap && h.hours >= h.cap ? 'Weekly cap reached' : `${Math.max(0, h.cap - h.hours)} h left`}</div></div>`).join('')}`, `${shortDate(wk.start)} – ${shortDate(wk.end)} · ${totalH} of ${totalCap} h`)}
      <section class="card"><div class="eyebrow">The rule</div><h3 class="serif" style="font-size:22px;margin:4px 0">Evidence → idea → content</h3>
        <p class="small muted">Every idea links to the research it came from. Every piece of research becomes an idea or gets archived within ${STALE_DAYS} days.</p></section>
    </div></div>`;
}

// ============================================================ OUTLIER LIBRARY
export function outliers(M, state, ui) {
  const day = today();
  const f = ui.rFilter;
  const list = live('outlier').filter((r) => (!f.pillar || r.pillar === f.pillar) && (!f.format || rdata(r).format === f.format) && (!f.tag || rdata(r).tag === f.tag)
    && (!f.saved || ageDays(r.created_at, day) <= +f.saved)).sort((a, b) => outlierScore(b) - outlierScore(a));
  const sel = (k, label, opts) => `<select data-rfilter="${k}" aria-label="${label}"><option value="">${label}: all</option>${opts.map(([v, t]) => `<option value="${v}"${f[k] === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  const pairs = (a) => a.map((x) => [x, x]);
  const filters = `<div class="filters">${sel('pillar', 'Pillar', pairs(PILLARS))}${sel('format', 'Format', pairs(OUTLIER_FORMATS))}${sel('tag', 'Source', pairs(OUTLIER_TAGS))}${sel('saved', 'Saved', [['7', 'Last 7 days'], ['30', 'Last 30 days']])}
    <button class="btn" data-pact="reset-rfilter">Reset</button><span class="small muted" style="margin-left:auto">${list.length} references · 1/10 = 100K+ views from under 50K followers</span></div>`;
  const icon = { TikTok: '♪', Instagram: '◎' };
  const cards = list.map((r) => {
    const d = rdata(r);
    return `<button class="outlier-card" data-pact="edit" data-table="research" data-id="${esc(r.id)}">
      <div class="o-thumb"><span>${esc(d.platform || 'Video')}</span><b>${esc(d.format || '')}</b></div>
      <div class="o-body"><div class="small muted">${icon[d.platform] || '◉'} ${esc(d.platform || '')} · ${esc(d.account || '')}</div><h3>${esc(r.title)}</h3>
        <div class="o-score"><b>${outlierScore(r) ? `${Math.round(outlierScore(r))}×` : '—'}</b><span class="small muted">${compact(d.views)} views<br>${compact(d.followers)} followers</span>${isOneInTen(r) ? badge('1/10', 'good') : ''}</div>
        <div>${chip(r.pillar)}${chip(d.tag)}${d.stars ? (() => { const n = Math.max(0, Math.min(5, Math.round(+d.stars) || 0)); return `<span class="small stars">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>`; })() : ''}</div>
        <div class="small muted" style="margin-top:8px">${linkedIdeas(plan.ideas, r.id).length} linked ideas · ${shortDate(r.created_at)}</div></div></button>`;
  }).join('');
  return `${banners()}${head('Research & strategy', 'Outlier library', 'Small accounts doing unusually big things. Score = views ÷ followers.', addResearch('outlier', '+ Save link'))}
    ${filters}${list.length ? `<div class="outlier-grid">${cards}</div>` : card('', empty('No outliers saved yet. When you see a post from a small account with huge views, save it here with what made it work.', addResearch('outlier', '+ Save link')))}`;
}

// ============================================================ TREND RADAR
export function trends(M, state, ui) {
  const day = today();
  const list = live('trend').map((r) => ({ r, ...trendState(r, day) }));
  const cols = TREND_STATES.map((s) => {
    const inCol = list.filter((t) => t.state === s).sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999));
    return `<section class="trend-col${s === 'Expired' ? ' expired' : ''}"><div class="sub-head"><b>${s}</b><span class="badge muted">${inCol.length}</span></div>
      ${inCol.map(({ r, daysLeft }) => {
        const d = rdata(r);
        const left = daysLeft == null ? 'No use-by date' : daysLeft < 0 ? 'Expired' : daysLeft <= 1 ? `Use by ${daysLeft ? 'tomorrow' : 'today'}` : `${daysLeft} days left`;
        return `<div class="card trend-card${daysLeft != null && daysLeft <= 1 && daysLeft >= 0 ? ' urgent' : ''}">
          <div>${chip(d.trend_type)} ${badge(left, daysLeft != null && daysLeft <= 1 && daysLeft >= 0 ? 'bad' : s === 'Use now' ? 'good' : 'muted')}</div>
          <h3>${editBtn('research', r.id, r.title)}</h3>
          <div class="small muted">${esc(d.trend_source || '')}${d.first_seen ? `<br>First seen ${shortDate(d.first_seen)}` : ''}${d.use_by ? ` · use by ${shortDate(d.use_by)}` : ''}</div>
          ${r.notes ? `<p class="small">${esc(r.notes)}</p>` : ''}
          <div class="trend-actions">${quickSelect('research', r, 'data.state', TREND_STATES, 'Trend status')}${toIdea(r, linkedIdeas(plan.ideas, r.id).length ? 'Another idea' : 'Create idea')}</div></div>`;
      }).join('') || '<div class="small muted p-none">Nothing here.</div>'}</section>`;
  }).join('');
  return `${banners()}${head('Research & strategy', 'Trend radar', 'A little timing goes a long way. Decide what to watch, use or leave behind.', addResearch('trend', '+ Add trend'))}
    <div class="trend-cols">${cols}</div>
    <div class="small muted" style="margin-top:12px">A trend moves to Expired by itself once its use-by date passes.</div>`;
}

// ============================================================ QUESTION BANK
export function questions(M, state, ui) {
  const list = live('question').sort((a, b) => (Number(rdata(b).times) || 0) - (Number(rdata(a).times) || 0));
  const open = list.filter((r) => rdata(r).q_status !== 'Answered').length;
  const tone = { Concerned: 'warn', 'Needs clarity': 'warn', Curious: 'muted' };
  const table = `<div class="table-wrap"><table><thead><tr><th>Question</th><th>Source</th><th class="num">Asked</th><th>Sentiment</th><th>Status</th><th></th></tr></thead><tbody>
    ${list.map((r) => {
      const d = rdata(r);
      const ideas = linkedIdeas(plan.ideas, r.id);
      return `<tr><td class="name">${editBtn('research', r.id, r.title)}<div class="small muted">${ideas.length ? ideas.map((i) => esc(i.title)).join(', ') : 'No idea linked'}</div></td>
        <td>${esc(d.q_source || '—')}</td><td class="num"><b>${esc(d.times || 0)}×</b></td><td>${d.sentiment ? badge(d.sentiment, tone[d.sentiment]) : '—'}</td>
        <td>${quickSelect('research', r, 'data.q_status', QUESTION_STATUSES, 'Question status')}</td><td>${toIdea(r, 'Create idea →')}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  return `${banners()}${head('Research & strategy', 'Question bank', 'Listen first. Turn the questions people keep asking into useful content.', `${badge(`${open} open`, open ? 'warn' : 'good')}${addResearch('question', '+ Add question')}`)}
    ${card('Questions from comments, DMs and reviews', list.length ? table : empty('Copy questions from comments, DMs and reviews here. The ones asked most often make the best content.', addResearch('question', '+ Add question')), 'most asked first')}`;
}

// ============================================================ HOOK BANK
export function hooks(M, state, ui) {
  const win = ui.hookWindow || '7d';
  const rows = hookRows(plan.research, win);
  const v = (x, s = '') => (x === undefined || x === null || x === '' ? '—' : `${esc(x)}${s}`);
  const table = `<div class="table-wrap"><table><thead><tr><th>Hook</th><th>Format</th><th class="num">3-sec hold</th><th class="num">Avg watch</th><th class="num">Saves</th><th class="num">Shares</th><th>Result</th></tr></thead><tbody>
    ${rows.map(({ r, m }, n) => `<tr><td class="name"><span class="muted">${n + 1}.</span> ${editBtn('research', r.id, r.title)}<div class="small muted">${esc(rdata(r).platform || '')} · ${shortDate(rdata(r).posted_on)}</div></td>
      <td>${esc(rdata(r).format || '—')}</td><td class="num"><b>${v(m.hold, '%')}</b></td><td class="num">${v(m.watch, 's')}</td><td class="num">${v(m.saves)}</td><td class="num">${v(m.shares)}</td>
      <td>${rdata(r).result ? badge(rdata(r).result) : '—'}</td></tr>`).join('')}</tbody></table></div>`;

  // A/B pairs: each pair once, winner on the right
  const seen = new Set();
  const pairs = plan.research.filter((r) => r.kind === 'post' && rdata(r).ab_pair).map((r) => {
    const o = plan.research.find((x) => x.id === rdata(r).ab_pair);
    if (!o || seen.has(r.id) || seen.has(o.id)) return null;
    seen.add(r.id); seen.add(o.id);
    const hold = (x) => Number(rdata(x)[win]?.hold) || 0;
    return hold(r) >= hold(o) ? [o, r] : [r, o];
  }).filter(Boolean);
  const abCard = (r, label, win2) => `<section class="card ab${label === 'Winner' ? ' winner' : ''}"><div class="eyebrow">${label === 'Winner' ? 'Variant B · winner' : 'Variant A · control'}</div>
    <h3>${esc(r.title)}</h3><div class="small muted">${esc(rdata(r).format || '')} · ${shortDate(rdata(r).posted_on)}</div>
    <div class="ab-metric">${v(rdata(r)[win2]?.hold, '%')}<span class="small muted"> 3-second hold</span></div>
    ${label === 'Winner' ? `<button class="btn" data-pact="research-to-idea" data-id="${esc(r.id)}">Use this learning →</button>` : ''}</section>`;

  return `${banners()}${head('Research & strategy', 'Hook bank', 'What our own posts taught us. Compare like-for-like windows after posting.',
    `<div class="seg">${[['48h', '48 h'], ['7d', '7 d']].map(([k, l]) => `<button class="${win === k ? 'on' : ''}" data-pact="hook-window" data-v="${k}">${l}</button>`).join('')}</div>${addResearch('post', '+ Log a post')}`)}
    ${card(`Ranked by 3-second hold`, rows.length ? table : empty('Log your own posts 48 hours and 7 days after posting: 3-second hold, average watch time, saves and shares. Instagram Insights shows all four.', addResearch('post', '+ Log a post')), `${win === '48h' ? '48 hours' : '7 days'} after posting`)}
    ${pairs.map(([a, b]) => `<h3 style="margin:18px 0 10px">A/B hook test</h3><div class="grid g2">${abCard(a, 'Control', win)}${abCard(b, 'Winner', win)}</div>`).join('')}
    ${pairs.length ? '<div class="small muted">Same body edit and length, different opening. Treat a result as a signal, not proof.</div>' : ''}`;
}

// ============================================================ ACCOUNT AUDIT
export function audit(M, state, ui) {
  const day = today();
  const a = auditSummary(plan.research, day);
  const comps = live('competitor').sort((x, y) => (Number(rdata(y).views) || 0) - (Number(rdata(x).views) || 0));
  const maxAvg = Math.max(1, ...a.formats.map((f) => f.avg));
  const postRow = (r) => `<div class="mini-row"><div>${editBtn('research', r.id, r.title)}<div class="small muted">${esc(rdata(r).format || '')} · ${shortDate(rdata(r).posted_on)}</div></div><b>${compact(Number(rdata(r).views))}</b></div>`;
  return `${banners()}${head('Research & strategy', 'Account audit', "Learn from Serenity's strongest posts, and the ones that missed.", addResearch('competitor', '+ Add competitor', ''))}
    <div class="banner">Built from the posts logged in the Hook bank over the last 90 days (${a.posts.length} posts). Log more posts there to sharpen this.</div>
    <div class="grid g2">
      ${card('Top 3 posts', a.top.length ? a.top.map(postRow).join('') : empty('No posts logged yet.'), 'by views')}
      ${card('Bottom 3 posts', a.bottom.length ? a.bottom.map(postRow).join('') : empty('Needs at least 4 logged posts.'), 'by views')}
      ${card('Performance by format', a.formats.length ? a.formats.map((f) => `<div class="rbar"><span>${esc(f.format)} <span class="small muted">(${f.posts})</span></span>${bar(f.avg, maxAvg)}<b>${compact(Math.round(f.avg))}</b></div>`).join('') : empty('No posts logged yet.'), 'average views per post')}
      ${card('Best-performing hooks', a.hooks.length ? a.hooks.map((r, n) => `<div class="mini-row"><b>${n + 1}. ${esc(r.title)}</b></div>`).join('') + '<button class="btn" data-tab="hooks" style="margin-top:8px">Open hook bank →</button>' : empty('Mark winning posts as "Winner" in the Hook bank.'), 'marked Winner')}
    </div>
    ${card(`Competitor watchlist <span class="badge muted">${comps.length}</span>`, comps.length ? comps.map((r) => `<div class="mini-row">${avatar(rdata(r).account?.replace('@', '') || r.title)}
        <div style="flex:1"><b>${esc(rdata(r).account || '')}</b> ${editBtn('research', r.id, r.title)}<div class="small muted">Top post: ${esc(rdata(r).top_post || '—')}</div></div><b>${compact(Number(rdata(r).views))} views</b></div>`).join('')
      : empty('Add up to 5 accounts to watch: other feng shui, crystal and jewellery brands.', addResearch('competitor', '+ Add competitor')), 'latest top post each')}`;
}

// ============================================================ BRAINSTORM BOARD
export function brainstorm(M, state, ui) {
  const day = today();
  const months = [0, 1, 2].map((n) => addDays(`${day.slice(0, 7)}-15`, n * 30).slice(0, 7));
  const month = ui.ideaMonth || months[1];
  const bm = brainstormMonth(plan.ideas, plan.targets, month);
  const cardFor = (i) => `<div class="card idea-card"><div class="small muted">${esc(i.format || '')}</div><h3>${editBtn('ideas', i.id, i.title)}</h3>
    ${sourceChip(i.source_id)}
    <div class="kv" style="margin-top:8px">${avatar(i.owner)}${badge(i.status)}</div>
    ${i.status === 'In review' ? `<button class="btn" style="width:100%" data-pact="approve-idea" data-id="${esc(i.id)}">Approve</button>`
      : i.status === 'Approved' ? `<button class="btn primary" style="width:100%" data-pact="idea-to-production" data-id="${esc(i.id)}">Move to production →</button>`
      : i.status === 'In production' && i.item_id ? `<button class="btn" style="width:100%" data-pact="open-item" data-id="${esc(i.item_id)}">Open in production ↗</button>` : ''}</div>`;
  const sendable = bm.list.filter((i) => i.source_id && ['Draft', 'Ready for check'].includes(i.status)).length;
  return `${banners()}${head('Research & strategy', 'Brainstorm board', 'Build a month of content from evidence, not an empty page.',
    `<select data-pact-change="idea-month" aria-label="Month">${months.map((m) => `<option value="${m}"${m === month ? ' selected' : ''}>${monthLabel(m)}</option>`).join('')}</select>
     ${addBtn('ideas', '+ Add idea', { month, owner: plan.me }, '')}<button class="btn primary" data-pact="send-check" data-v="${month}"${sendable ? '' : ' disabled'}>Send ${sendable} for check</button>`)}
    <section class="card planbar"><div><b>${bm.total} of ${bm.target} ideas</b><div class="small muted">${monthLabel(month)} · targets from Monthly plan</div></div>
      <div class="plan-mix">${bm.mix.map((m) => `<div><b>${m.count}<span class="muted"> / ${m.target}</span></b><span class="small muted">${esc(m.format)}</span></div>`).join('')}</div>
      <button class="btn" data-tab="monthly">Edit targets</button></section>
    <div class="small muted" style="margin:8px 0 12px">Only ideas with a source go for check. Approved ideas move to production once.</div>
    <div class="idea-cols">${PILLARS.map((p) => {
      const list = bm.list.filter((i) => i.pillar === p);
      return `<section class="idea-col"><div class="sub-head"><b>${p}</b><span class="badge muted">${list.length}</span></div>${list.map(cardFor).join('') || '<div class="small muted p-none">No ideas yet.</div>'}
        ${addBtn('ideas', '+ add', { month, pillar: p, owner: plan.me }, 'lc-add')}</section>`;
    }).join('')}</div>`;
}

// ============================================================ STRATEGY
export function strategy(M, state, ui) {
  const list = [...plan.strategy].sort((a, b) => (a.position ?? 99) - (b.position ?? 99));
  const approved = list.filter((s) => s.status === 'Approved').length;
  return `${banners()}${head('Research & strategy', 'Strategy', "Serenity's brand and content strategy, one section at a time. The team drafts, the owner approves.",
    `${badge(`${approved} / ${list.length} approved`, approved === list.length && list.length ? 'good' : 'muted')}${addBtn('strategy', '+ Section', { position: list.length }, '')}`)}
    <div class="strategy-grid">${list.map((s) => `<button class="card strategy-card" data-pact="edit" data-table="strategy" data-id="${esc(s.id)}">
      <div class="kv"><h3>${esc(s.title)}</h3>${badge(s.status)}</div>
      <p class="small ${s.body ? '' : 'muted'}">${esc((s.body || STRATEGY_PROMPTS[s.title] || 'Click to write this section.').slice(0, 160))}${(s.body || '').length > 160 ? '…' : ''}</p>
      <div class="kv small">${avatar(s.owner)} <span class="muted" style="flex:1;margin-left:6px">${esc(s.owner || 'No owner')}</span></div></button>`).join('')}</div>`;
}
