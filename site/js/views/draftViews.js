// Email & SMS drafter, the Channels screen (connections, Instagram, TikTok, blog) and
// Ask Claude. The Claude and Klaviyo buttons talk to serve.py on this computer.
import { esc, safeUrl, today } from '../core/util.js';
import { plan } from '../plan/planStore.js';
import { DRAFT_KINDS, DRAFT_STATUSES, SMS_SEGMENT, daysBetween, localDay } from '../plan/planner.js';
import { card, empty, head, badge, fmtDate } from '../plan/planUi.js';

// What Claude is told about Serenity before every draft. A starting guess: edit it on the drafter.
export const DEFAULT_VOICE = 'Serenity Art & Home is an Australian online store that sells feng shui jewellery (jade, cinnabar and obsidian bracelets and necklaces), cleansing items and home pieces. Voice: warm, plain and specific, respectful of Chinese tradition, never hype. Australian spelling. No em dashes. No emojis unless the brief asks for them.';

// ============================================================ EMAIL & SMS DRAFTER
export const smsInfo = (text) => {
  const n = [...String(text || '')].length;
  return { chars: n, parts: n ? Math.ceil(n / SMS_SEGMENT) : 0 };
};
export const smsLine = (text) => {
  const { chars, parts } = smsInfo(text);
  return `${chars} character${chars === 1 ? '' : 's'} · ${parts} message${parts === 1 ? '' : 's'}${parts > 1 ? ' (each part is billed)' : ''}`;
};

function preview(d) {
  if (d.kind === 'SMS') return `<div class="phone"><div class="bubble" id="draft-preview-body">${esc(d.body || 'Your SMS will show here.')}</div></div>
    <p class="small muted" style="text-align:center;margin-top:10px">[LINK] is replaced with the real link in Klaviyo.</p>`;
  return `<div class="mail"><div class="mail-head"><b id="draft-preview-subject">${esc(d.subject || 'Subject line')}</b><span id="draft-preview-pre">${esc(d.preview || 'Preview text')}</span></div>
    <div class="mail-body" id="draft-preview-body">${esc(d.body || 'Your email will show here.')}</div></div>`;
}

export function drafter(M, state, ui) {
  const list = [...plan.drafts].sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
  const d = list.find((x) => x.id === ui.draftId) || list[0];
  const busy = ui.draftBusy;
  const field = (f, label, ctl) => `<label class="f-row"><span>${label}</span>${ctl}</label>`;
  const text = (f, rows, ph = '') => `<textarea data-pfield="${f}" data-table="drafts" data-id="${esc(d.id)}" data-live="${f}" rows="${rows}" placeholder="${esc(ph)}">${esc(d[f] || '')}</textarea>`;
  const line = (f, ph = '') => `<input type="text" data-pfield="${f}" data-table="drafts" data-id="${esc(d.id)}" data-live="${f}" value="${esc(d[f] || '')}" placeholder="${esc(ph)}">`;
  const pick = (f, opts) => `<select data-pfield="${f}" data-table="drafts" data-id="${esc(d.id)}">${opts.map((o) => `<option${o === d[f] ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;

  const form = d ? `<section class="card draft-form">
      <div class="f-grid">${field('title', 'Name (also the name in Klaviyo)', line('title', 'Cyber week BOGO'))}${field('kind', 'Type', pick('kind', DRAFT_KINDS))}</div>
      ${field('brief', 'Brief for Claude: what is it about, who is it for, what should they do?', text('brief', 4, 'Cyber week: buy one bracelet, get one free. For past customers. Ends Sunday midnight.'))}
      <div class="draft-actions"><button class="btn primary" data-pact="draft-write" data-id="${esc(d.id)}"${busy ? ' disabled' : ''}>${busy === 'writing' ? '<span class="spin"></span> Claude is writing…' : 'Draft with Claude'}</button>
        <span class="small muted">Replaces the text below. Edit it afterwards as much as you like.</span></div>
      ${d.kind === 'Email' ? field('subject', 'Subject line', line('subject')) + field('preview', 'Preview text', line('preview')) : ''}
      ${field('body', d.kind === 'SMS' ? 'SMS text' : 'Email body', text('body', d.kind === 'SMS' ? 5 : 14))}
      ${d.kind === 'SMS' ? `<div class="sms-count ${smsInfo(d.body).parts > 1 ? 'c-warn' : 'muted'}" id="sms-count">${smsLine(d.body)}</div>` : ''}
      <div class="f-grid">${field('audience', 'Klaviyo list or segment (exact name, optional)', line('audience', 'Leave empty to save a template only'))}${field('status', 'Status', pick('status', DRAFT_STATUSES))}</div>
      ${d.pushed_note ? `<div class="review-note">${esc(d.pushed_note)}</div>` : ''}
      ${ui.draftError ? `<div class="c-bad small">${esc(ui.draftError)}</div>` : ''}
      <div class="draft-actions"><button class="btn primary" data-pact="draft-push" data-id="${esc(d.id)}"${busy ? ' disabled' : ''}>${busy === 'pushing' ? '<span class="spin"></span> Saving to Klaviyo…' : 'Save to Klaviyo as a draft'}</button>
        <button class="btn danger" data-pact="draft-delete" data-id="${esc(d.id)}"${busy ? ' disabled' : ''}>Delete</button>
        <span class="small muted">Nothing is ever sent or scheduled from here. You send it from Klaviyo.</span></div>
    </section>` : `<section class="card">${empty('No drafts yet. Start an email or an SMS.')}</section>`;

  return `${head('Ads & email', 'Email & SMS drafter', 'Write it here, with or without Claude, then save it into Klaviyo as a draft.',
    `<button class="btn primary" data-pact="draft-new" data-v="Email">+ Email</button><button class="btn" data-pact="draft-new" data-v="SMS">+ SMS</button>`)}
    <details class="card voice"><summary>How Claude writes for Serenity (edit this)</summary>
      <textarea data-set="brandVoice" rows="4" aria-label="Voice notes for Claude">${esc(state.settings?.brandVoice || DEFAULT_VOICE)}</textarea>
      <p class="small muted">Claude reads this before every draft and answer. Add your offers, words to avoid, sign-off, anything it keeps getting wrong.</p></details>
    <div class="draft-wrap">
      <section class="card draft-list">${list.map((x) => `<button class="draft-line${d && x.id === d.id ? ' selected' : ''}" data-pact="draft-open" data-id="${esc(x.id)}">
        <b>${esc(x.title || 'Untitled')}</b><div class="small muted">${esc(x.kind)} · ${badge(x.status, x.status === 'In Klaviyo' ? 'good' : x.status === 'Ready' ? 'warn' : 'muted')}</div></button>`).join('') || '<div class="empty small">Nothing yet.</div>'}</section>
      ${form}
      ${d ? `<section class="card draft-preview"><header><h3>Preview</h3><div class="small muted">${esc(d.kind)}</div></header>${preview(d)}</section>` : ''}
    </div>`;
}

// ============================================================ CHANNELS
const igCode = (url) => (String(url).match(/instagram\.com\/(?:p|reel|tv)\/([^/?#]+)/) || [])[1];
const ttId = (url) => (String(url).match(/tiktok\.com\/.*\/video\/(\d+)/) || [])[1];
export const embedUrl = (url) => {
  if (igCode(url)) return `https://www.instagram.com/p/${igCode(url)}/embed/`;
  if (ttId(url)) return `https://www.tiktok.com/embed/v2/${ttId(url)}`;
  return '';
};
const since = (iso, day) => (iso ? daysBetween(localDay(iso), day) : null);
const ago = (n) => (n == null ? '' : n === 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`);
const POST_TYPE = { REELS: 'Reel', STORY: 'Story', CAROUSEL_ALBUM: 'Carousel', IMAGE: 'Post', VIDEO: 'Video' };

export function embedOverlay(ui) {
  if (!ui.embed) return '';
  return `<div class="overlay" data-pact="close-bg"><div class="sheet narrow" role="dialog" aria-modal="true" aria-label="Post preview">
    <header><h3>Preview</h3><button class="btn" data-pact="close" aria-label="Close">✕</button></header>
    <iframe class="embed" src="${esc(ui.embed.src)}" title="Post preview" loading="lazy" referrerpolicy="no-referrer"></iframe>
    <footer><span></span><a class="btn" href="${esc(safeUrl(ui.embed.link))}" target="_blank" rel="noopener noreferrer">Open the post ↗</a></footer></div></div>`;
}

export function channels(M, state, ui) {
  const day = today();
  const social = ui.social || {};
  const ig = social.instagram, blog = social.blog;
  const src = state.data?.source || {};
  const pulled = state.data?.loadedAt ? `pulled ${fmtDate(state.data.loadedAt, false)}${state.settings.pulledBy ? ` by ${esc(state.settings.pulledBy)}` : ''}` : '';
  const tiktok = state.settings.tiktokUrl || '';
  const lastIg = ig?.posts?.[0] ? since(ig.posts[0].timestamp, day) : null;
  const lastBlog = blog?.articles?.[0] ? since(blog.articles[0].date, day) : null;

  const conn = (name, ok, text, link = '', label = 'Open ↗') => `<div class="conn"><span class="dot ${ok === true ? 'green' : ok === 'part' ? 'amber' : 'bad'}"></span><b>${name}</b>
    <span class="small muted">${esc(text)}</span>${safeUrl(link) ? `<a class="small" href="${esc(safeUrl(link))}" target="_blank" rel="noopener noreferrer">${label}</a>` : '<span></span>'}</div>`;
  const connections = [
    conn('Shopify', src.shopify === 'connector', src.shopify === 'connector' ? `Sales, sessions, orders and products, ${pulled}` : 'No pull loaded yet. Press Pull data.'),
    conn('Meta Ads', src.meta === 'connector', src.meta === 'connector' ? `Campaigns, ad sets, ads and breakdowns, ${pulled}` : 'No pull loaded yet.'),
    conn('Klaviyo', !!state.email, state.email ? `Flows and campaigns, ${pulled}. Drafts go in from the Email & SMS drafter.` : 'No email data in the last pull.'),
    conn('Financial model', !!state.settings.modelStamp, state.settings.modelStamp ? 'Costs and targets load from the linked workbook.' : 'Not linked. See Costs.'),
    conn('Instagram', !!ig, ig ? `@${ig.username}: ${ig.posts.length} latest posts${lastIg != null ? `, last one ${ago(lastIg)}` : ''}` : 'Comes with the next data pull.', ig?.profile),
    conn('Blog', !!blog, blog ? `${blog.articles.length} article${blog.articles.length === 1 ? '' : 's'}${lastBlog != null ? `, last one ${ago(lastBlog)}` : ''}` : 'Comes with the next data pull.', blog?.url),
    conn('TikTok', tiktok ? 'part' : false, tiktok ? 'Profile linked. TikTok has no data connection, so posts are previewed from their links.' : 'Add the profile link below. TikTok has no data connection yet.', tiktok),
  ].join('');

  const post = (p) => {
    const kind = POST_TYPE[p.product] && p.product !== 'FEED' ? POST_TYPE[p.product] : POST_TYPE[p.type] || 'Post';
    const media = !p.mediaUrl ? '<div class="post-img ph"></div>'
      : p.type === 'VIDEO' ? `<video class="post-img" src="${esc(p.mediaUrl)}" preload="metadata" muted playsinline controls></video>`
        : `<img class="post-img" src="${esc(p.mediaUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
    return `<article class="post">${media}<div class="post-body">
      <div class="post-meta"><span>${kind}</span><span>${esc(fmtDate(p.timestamp, false))}</span><span>${Number(p.likes) || 0} likes</span><span>${Number(p.comments) || 0} comments</span></div>
      <div class="post-cap">${esc(p.caption || '')}</div>
      <div class="draft-actions"><button class="btn" data-pact="embed" data-v="${esc(p.permalink)}">Preview</button><a class="small" href="${esc(safeUrl(p.permalink))}" target="_blank" rel="noopener noreferrer">Open ↗</a></div></div></article>`;
  };
  const avg = (k) => (ig?.posts?.length ? Math.round(ig.posts.reduce((n, p) => n + (p[k] || 0), 0) / ig.posts.length) : 0);
  const stat = (label, v, cls = '') => `<div class="kpi"><div class="label">${label}</div><div class="value ${cls}">${v}</div></div>`;

  // TikTok (and any other) post links saved on content pieces and own-post research
  const linked = [...plan.items.map((i) => ({ title: i.title, link: i.link, platform: i.platform })), ...plan.research.filter((r) => r.kind === 'post').map((r) => ({ title: r.title, link: r.link, platform: r.data?.platform }))]
    .filter((x) => x.link && ttId(x.link));

  return `${head('Production', 'Channels', 'What is connected, and what Serenity has posted lately.')}
    ${card('Connections', connections, pulled)}
    ${ig ? `<div class="section"><div class="kpis">${stat('Posts shown', ig.posts.length)}${stat('Average likes', avg('likes'))}${stat('Average comments', avg('comments'))}${stat('Last post', ago(lastIg), lastIg > 14 ? 'c-bad' : '')}</div>
      ${card(`Instagram · @${esc(ig.username)}`, `<div class="post-grid">${ig.posts.map(post).join('')}</div>`, 'latest first')}</div>`
    : `<div class="section">${card('Instagram', empty('No Instagram posts in the loaded data yet. Press Pull data at the top; posts come in with it.'))}</div>`}
    <div class="grid g2 section">
      ${card('TikTok', `<div class="form-row"><label>Profile link<span class="hint">Shown under Connections</span></label><input type="text" data-set="tiktokUrl" value="${esc(tiktok)}" placeholder="https://www.tiktok.com/@…" inputmode="url"></div>
        ${linked.length ? linked.map((x) => `<div class="mini-row"><span>${esc(x.title)}</span><button class="btn" data-pact="embed" data-v="${esc(x.link)}">Preview</button></div>`).join('')
    : '<p class="small muted">Paste a TikTok post link into a content piece or a Hook bank post and it shows here with a preview.</p>'}`)}
      ${card('Blog', blog?.articles?.length ? blog.articles.map((a) => `<div class="mini-row"><div><a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener noreferrer"><b>${esc(a.title)}</b></a><div class="small muted">${esc(fmtDate(a.date, false))}</div></div></div>`).join('')
    : empty('No blog articles in the loaded data yet.'), lastBlog != null ? `last article ${ago(lastBlog)}` : '')}
    </div>${embedOverlay(ui)}`;
}

// ============================================================ ASK CLAUDE
// Ask Claude: a button at the bottom right of every page that opens a small panel.
// Answers come from Claude Code on this computer, which is signed in to the team's Claude account.
export function ask(M, state, ui) {
  const a = ui.ask || {};
  const fab = `<button class="ask-fab" data-pact="ask-toggle" aria-label="${ui.askOpen ? 'Close Ask Claude' : 'Ask Claude'}" aria-expanded="${!!ui.askOpen}" title="Ask Claude">
    <svg viewBox="0 0 24 24" aria-hidden="true">${ui.askOpen ? '<path d="M6 6l12 12M18 6L6 18"/>' : '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-6l-4.5 3.5V17H6a2 2 0 0 1-2-2z"/>'}</svg></button>`;
  if (!ui.askOpen) return fab;
  return `<section class="ask-panel" role="dialog" aria-label="Ask Claude">
      <header><h3>Ask Claude</h3><a class="small" href="https://claude.ai" target="_blank" rel="noopener noreferrer">Open claude.ai ↗</a></header>
      ${a.text ? `<div class="ask-out">${esc(a.text)}</div>` : ''}
      ${a.error ? `<p class="c-bad small">${esc(a.error)}</p>` : ''}
      <textarea id="ask-q" rows="3" aria-label="Your question" placeholder="Why is MER down this week?">${esc(a.q || '')}</textarea>
      <div class="ask-foot"><span class="small muted">${a.busy ? 'About 10 seconds' : 'Sees the numbers on this dashboard. Uses your Claude account through Claude Code on this computer'}</span>
        <button class="btn primary" data-pact="ask"${a.busy ? ' disabled' : ''}>${a.busy ? '<span class="spin"></span> Thinking' : 'Ask'}</button></div>
    </section>${fab}`;
}

// The figures Ask Claude gets: the same headline numbers and actions the tabs show
export function askContext(M, state) {
  if (!M) return 'No data loaded.';
  const money = (n) => (Number.isFinite(n) ? `$${Math.round(n).toLocaleString('en-AU')}` : 'n/a');
  const pct = (n) => (Number.isFinite(n) ? `${(n * 100).toFixed(1)}%` : 'n/a');
  const t = M.totals || {}, c = M.clarity || {};
  const sc = c.scenarios?.[c.scenario];
  const lines = [
    `Period: ${M.range?.since} to ${M.range?.until} (${M.days} days)`,
    `Shopify revenue ${money(t.total)}, orders ${t.orders}, sessions ${t.sessions}, Meta spend ${money(t.spend)}, MER (spend / revenue) ${pct(c.mer)}`,
    sc ? `Check Daily Equation: scenario ${c.scenario}, ${sc.label} (${sc.spend}). 3-day MER ${c.mer3 === Infinity ? 'no sales' : pct(c.mer3)}, month-to-date MER ${c.mtdMer === Infinity ? 'no sales' : pct(c.mtdMer)}, benchmark ${pct(c.bench)}` : '',
    'Action plan:', ...(M.actions || []).slice(0, 10).map((x) => `- P${x.priority} ${x.area}: ${x.text}. ${x.why || ''}`),
    'Campaigns:', ...(M.campaigns || []).slice(0, 8).map((x) => `- ${x.name} (${x.funnel}): spend ${money(x.range?.spend)}, purchases ${x.range?.purchases}, cost per purchase ${money(x.range?.cpp)}, frequency ${(x.range?.frequency || 0).toFixed(1)}`),
    'Ads:', ...(M.ads || []).filter((x) => x.range?.spend > 0).slice(0, 12).map((x) => `- ${x.name}: ${x.marvel?.label || x.marvel?.key || ''}, spend ${money(x.range.spend)}, purchases ${x.range.purchases}`),
    state.email ? `Email: ${(state.email.flows || []).length} Klaviyo flows and ${(state.email.campaigns || []).length} campaigns in the last year` : '',
  ];
  return lines.filter(Boolean).join('\n');
}
