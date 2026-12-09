// Meta Marketing API (Graph API) — called straight from the browser.
// graph.facebook.com allows CORS for GET requests carrying an access_token,
// so no server is needed. The token lives only in this browser's localStorage.
import { windowDays, today } from '../core/util.js';

const INSIGHT_FIELDS = [
  'campaign_id', 'campaign_name', 'adset_id', 'adset_name', 'ad_id', 'ad_name',
  'spend', 'impressions', 'reach', 'frequency', 'inline_link_clicks',
  'actions', 'action_values', 'video_thruplay_watched_actions',
].join(',');

// Window lengths: Refresh System CPP 3/4/5 days, frequency 5/7 days; 14 days for low-spend ads
export const WINDOW_LENGTHS = [3, 4, 5, 7, 14];

function pickAction(list, types) {
  if (!Array.isArray(list)) return 0;
  for (const t of types) {
    const hit = list.find((a) => a.action_type === t);
    if (hit) return parseFloat(hit.value) || 0;
  }
  return 0;
}
const PURCHASE = ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase', 'onsite_web_purchase'];
const ATC = ['omni_add_to_cart', 'add_to_cart', 'offsite_conversion.fb_pixel_add_to_cart'];
const IC = ['omni_initiated_checkout', 'initiate_checkout', 'offsite_conversion.fb_pixel_initiate_checkout'];
const LPV = ['omni_landing_page_view', 'landing_page_view'];
const VIDEO_3S = ['video_view'];

export function normaliseInsight(r) {
  return {
    spend: parseFloat(r.spend) || 0,
    impressions: parseInt(r.impressions, 10) || 0,
    reach: parseInt(r.reach, 10) || 0,
    frequency: parseFloat(r.frequency) || 0,
    linkClicks: parseInt(r.inline_link_clicks, 10) || 0,
    purchases: pickAction(r.actions, PURCHASE),
    purchaseValue: pickAction(r.action_values, PURCHASE),
    atc: pickAction(r.actions, ATC),
    ic: pickAction(r.actions, IC),
    lpv: pickAction(r.actions, LPV),
    video3s: pickAction(r.actions, VIDEO_3S),
    thruplay: pickAction(r.video_thruplay_watched_actions, ['video_view']),
  };
}

async function graphGetAll(url) {
  const out = [];
  let next = url;
  let guard = 0;
  while (next && guard++ < 50) {
    const res = await fetch(next);
    const body = await res.json();
    if (body.error) {
      const e = body.error;
      throw new Error(`Meta API: ${e.message}${e.code === 190 ? ' (token expired or invalid — generate a new one in Settings)' : ''}`);
    }
    out.push(...(body.data || []));
    next = body.paging?.next || null;
  }
  return out;
}

function base(settings) {
  const id = String(settings.metaAccountId).replace(/^act_/, '');
  return {
    root: `https://graph.facebook.com/${settings.metaApiVersion}`,
    act: `act_${id}`,
    tok: encodeURIComponent(settings.metaToken),
  };
}

function insightsUrl(settings, level, range, extra = '') {
  const { root, act, tok } = base(settings);
  const tr = encodeURIComponent(JSON.stringify({ since: range.since, until: range.until }));
  const attr = settings.metaAttribution
    ? `&action_attribution_windows=${encodeURIComponent(JSON.stringify(settings.metaAttribution.split(',')))}`
    : '';
  return `${root}/${act}/insights?level=${level}&fields=${INSIGHT_FIELDS}&time_range=${tr}&limit=500${attr}${extra}&access_token=${tok}`;
}

async function insightsByLevel(settings, level, range) {
  const rows = await graphGetAll(insightsUrl(settings, level, range));
  const key = level === 'campaign' ? 'campaign_id' : level === 'adset' ? 'adset_id' : 'ad_id';
  return Object.fromEntries(rows.map((r) => [r[key], normaliseInsight(r)]));
}

export async function testMeta(settings) {
  const { root, act, tok } = base(settings);
  const res = await fetch(`${root}/${act}?fields=name,currency,timezone_name,account_status&access_token=${tok}`);
  const body = await res.json();
  if (body.error) throw new Error(body.error.message);
  return body;
}

export async function fetchMeta(settings, range, onProgress = () => {}) {
  const { root, act, tok } = base(settings);
  onProgress('Meta: campaigns, ad sets and ads');
  const [campaigns, adsets, ads] = await Promise.all([
    graphGetAll(`${root}/${act}/campaigns?fields=id,name,effective_status,daily_budget,lifetime_budget,objective&limit=500&access_token=${tok}`),
    graphGetAll(`${root}/${act}/adsets?fields=id,name,campaign_id,effective_status,daily_budget,lifetime_budget&limit=500&access_token=${tok}`),
    graphGetAll(`${root}/${act}/ads?fields=id,name,campaign_id,adset_id,effective_status,created_time,creative{thumbnail_url,image_url,body,title}&limit=500&access_token=${tok}`),
  ]);

  onProgress('Meta: daily account totals');
  const dailyRows = await graphGetAll(insightsUrl(settings, 'account', range, '&time_increment=1'));
  const metaDaily = dailyRows.map((r) => ({ date: r.date_start, ...normaliseInsight(r) }));

  const insights = {};
  const windows = { range };
  onProgress('Meta: selected range by campaign / ad set / ad');
  const [rc, ra, rd] = await Promise.all(['campaign', 'adset', 'ad'].map((l) => insightsByLevel(settings, l, range)));
  insights.range = { campaign: rc, adset: ra, ad: rd };

  for (const n of WINDOW_LENGTHS) {
    onProgress(`Meta: ${n}-day assessment window`);
    const w = windowDays(n, today());
    windows[`d${n}`] = w;
    const [c, a, d] = await Promise.all(['campaign', 'adset', 'ad'].map((l) => insightsByLevel(settings, l, w)));
    insights[`d${n}`] = { campaign: c, adset: a, ad: d };
  }

  const campName = Object.fromEntries(campaigns.map((c) => [c.id, c.name]));
  const setName = Object.fromEntries(adsets.map((s) => [s.id, s.name]));
  return {
    metaDaily,
    campaigns: campaigns.map((c) => ({
      id: c.id, name: c.name, status: c.effective_status, objective: c.objective,
      dailyBudget: c.daily_budget ? c.daily_budget / 100 : null,
    })),
    adsets: adsets.map((s) => ({
      id: s.id, name: s.name, campaignId: s.campaign_id, status: s.effective_status,
      dailyBudget: s.daily_budget ? s.daily_budget / 100 : null,
    })),
    ads: ads.map((a) => ({
      id: a.id, name: a.name, campaignId: a.campaign_id, campaignName: campName[a.campaign_id] || '',
      adsetId: a.adset_id, adsetName: setName[a.adset_id] || '', status: a.effective_status,
      createdTime: a.created_time,
      thumb: a.creative?.thumbnail_url || a.creative?.image_url || '',
      body: a.creative?.body || '', title: a.creative?.title || '',
    })),
    insights,
    windows,
  };
}
