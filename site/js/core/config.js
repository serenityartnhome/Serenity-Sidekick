// Defaults and benchmarks.
// Costs come from the Serenity Art & Home Financial Model (Assumptions tab, 9 Oct 2026).
// Benchmarks come from Ecommerce Equation: Liftoff (Profit Evaluation, Calculating MER,
// Calibration) and The Meta Ads Refresh System (2026).
// Everything here is editable in the Costs and Settings tabs; edits are saved in the browser.

export const DEFAULT_COSTS = {
  currency: 'AUD',
  // Variable, per order
  cogsPct: 0.30,            // product cost as % of net sales (placeholder; set your own)
  shippingPerOrder: 10,     // outbound shipping cost
  packagingPerOrder: 2.5,
  paymentPct: 0.0175,       // Shopify Payments AU online card rate
  paymentFixed: 0.30,
  otherPerOrder: 0,         // pick & pack, inserts, gifts with purchase
  returnsPct: 0,            // extra returns cost beyond Shopify sales reversals
  // Tax: default 0 (not GST registered).
  // Set to 0.0909 (1/11) if you are GST registered and prices include GST.
  gstPct: 0,
  // Other marketing spend per month (Meta spend is pulled automatically)
  otherMarketing: [
    { name: 'Google Ads', amount: 0 },
    { name: 'Influencers / UGC', amount: 0 },
    { name: 'Agency retainer', amount: 0 },
  ],
  // Fixed costs per month
  fixed: [
    { name: 'Shopify Basic plan', amount: 56 },
    { name: 'Klaviyo', amount: 60 },
    { name: 'Other apps & subscriptions', amount: 50 },
    { name: 'Contractors', amount: 0 },
    { name: 'Owner pay / drawings', amount: 0 },
  ],
};

export const DEFAULT_TARGETS = {
  // Ideal MER = 100% − (VC% + GST% + ideal profit %), ideal profit 10–20% (Liftoff).
  targetProfitPct: 0.15,    // profit before overheads the target MER is built on
  idealProfitMin: 0.10,     // MER ceiling = ideal MER at this profit (above it: pull back)
  idealProfitMax: 0.20,     // MER floor = ideal MER at this profit
  targetMerOverride: 0,     // 0 = use the Ideal MER formula
  targetCR: 0.006,          // orders ÷ sessions. Serenity peak months ran 0.5–0.7%
  targetAOV: 200,           // placeholder; set your own in Data & settings
  idealCppOverride: 0,      // 0 = AOV × ideal MER
  monthlyRevenueTarget: 10000,
};

// The Profit Evaluation: % of revenue
export const PROFIT_BENCHMARKS = {
  vc:     { min: 0.30, max: 0.50, label: 'Variable costs' },
  mer:    { min: 0.20, max: 0.45, label: 'Marketing (MER)' },   // shown against your Ideal MER band instead
  tax:    { min: 0.10, max: 0.10, label: 'GST' },
  profit: { min: 0.10, max: 0.20, label: 'Profit before overheads' },
};

// Variable cost line benchmarks (% of revenue) from "Why are my Variable Costs too high?"
export const VC_LINE_BENCHMARKS = { product: 0.40, shipping: 0.15, packaging: 0.10 };

// Attract benchmarks from the MER-exceeds-benchmark slide
export const ATTRACT_BENCHMARKS = { lowCtr: 0.005, highCpm: 35 };

// Funnel section spend share (Refresh System p13/p34)
export const FUNNEL_SPEND = {
  TOF: { min: 0.30, max: 0.50 },
  TOM: { min: 0.30, max: 0.40 },
  MOF: { min: 0.20, max: 0.30 },
};
export const MAX_DAILY_BUDGET_CHANGE = 0.20; // "20% max per campaign"

// The Meta Optimisation Calculator (Ecommerce Equation members area).
// Ideal CPP = AOV × ideal MER. Each funnel stage scales it: CPP ≤ ideal × cppGood is good,
// CPP ≥ ideal × cppBad is bad, in between is mid. ROAS mode uses 1 ÷ (MER × multiplier).
// Frequency over the frequency window: ≤ freqLow is low, ≥ freqHigh is high.
export const FUNNEL_RULES = {
  TOF: { cppGood: 2,    cppBad: 4,   freqLow: 1.4, freqHigh: 1.8, matrix: 'standard' },
  TOM: { cppGood: 1.5,  cppBad: 3,   freqLow: 1.8, freqHigh: 2.0, matrix: 'standard' },
  MOF: { cppGood: 1,    cppBad: 2,   freqLow: 2.0, freqHigh: 2.4, matrix: 'mof' },
  BOF: { cppGood: 0.75, cppBad: 1.5, freqLow: 2.4, freqHigh: 3.0, matrix: 'mof' },
};

// Classification by `${frequency}-${performance}`. Warm audiences (MOF/BOF) tolerate more frequency.
export const MARVEL_MATRIX = {
  standard: {
    'low-good': 'hero',     'low-mid': 'sidekick', 'low-bad': 'civilian',
    'mid-good': 'sidekick', 'mid-mid': 'civilian', 'mid-bad': 'villain',
    'high-good': 'civilian', 'high-mid': 'villain', 'high-bad': 'villain',
  },
  mof: {
    'low-good': 'hero',     'low-mid': 'sidekick', 'low-bad': 'villain',
    'mid-good': 'hero',     'mid-mid': 'civilian', 'mid-bad': 'villain',
    'high-good': 'sidekick', 'high-mid': 'civilian', 'high-bad': 'civilian',
  },
};

// A Hero/Sidekick with this many conversions or fewer is a "baby" (regular conversion only)
export const BABY_MAX_CONVERSIONS = 2;

// Ad set / campaign "acting like": frequency over the frequency window (calculator, 7+ days live)
export const ACTING_LIKE = [
  { funnel: 'TOF', below: 2 },
  { funnel: 'TOM', below: 3 },
  { funnel: 'MOF', below: 5 },
  { funnel: 'BOF', below: Infinity },
];

// Assessment windows in days, including today. Long = long consideration period.
export const WINDOWS = {
  regular: { normal: { cpp: 4, freq: 7 }, sale: { cpp: 3, freq: 5 } },
  long:    { normal: { cpp: 7, freq: 7 }, sale: { cpp: 5, freq: 5 } },
};

// Refresh rules (p37 + Liftoff Module 5)
export const REFRESH = {
  bands: [
    { maxSpend: 50,  min: 4,  max: 5 },
    { maxSpend: 100, min: 4,  max: 8 },
    { maxSpend: 500, min: 8,  max: 12 },
    { maxSpend: Infinity, min: 12, max: 15 },
  ],
  remainingThreshold: 0.30,
};

// Creative diagnostics (industry rules of thumb, editable)
export const CREATIVE_BENCHMARKS = { hookRate: 0.25, holdRate: 0.10, ctr: 0.01 };

// Ad naming convention from Liftoff Module 5:
// "Lab Puppy Green Background - Single - Image - USP - Direct - Product"
export const DEFAULT_NAMING = {
  separator: ' - ',
  fields: ['Concept', 'Format', 'Media', 'Angle', 'Tone', 'Focus'],
};

export const DEFAULT_SETTINGS = {
  metaToken: '',
  metaAccountId: '',   // set in Data & settings (numbers only, without act_); kept out of the code
  metaApiVersion: 'v23.0',
  metaAttribution: '',                // blank = account default (7-day click, 1-day view)
  shopifyProxyUrl: '',
  shopifyProxyKey: '',
  saleMode: false,
  longConsideration: true,            // art/gifting = long consideration: CPP over 7 days (sale 5)
  judgeBy: 'cpp',                     // 'cpp' or 'roas' (Meta-attributed)
  superHeroReachMultiple: 1.5,        // reach ≥ 1.5 × median reach in its campaign
  rangeDays: 30,
  funnelOverrides: {},                // campaignId -> TOF | TOM | MOF | BOF
};

// Shared planning data (This week, Launches, Content, Ideas, Key dates) lives in Supabase.
// Both values are safe to commit: the anon key only works for signed-in team members,
// enforced by the row level security in supabase/schema.sql. Leave blank to keep the
// planning data in this browser only (local mode).
export const SUPABASE = {
  url: 'https://dnoalngewdmlgjlmsbcu.supabase.co',
  anonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRub2Fsbmdld2RtbGdqbG1zYmN1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY3Nzg1NzQsImV4cCI6MjExMjM1NDU3NH0.qsH4Q8KmRPYmYoTS8xijeY2AfUH6NO6pLr4UHlzJRxU',
  // Shows "Sign in with Google" once Google is turned on in Supabase (Authentication →
  // Providers → Google). Only invited emails get in either way.
  google: true,
};

// Customers → Check email. The client ID is public by design (Google only accepts it from the
// addresses listed for it); there is no secret here. days = how far back each check looks.
export const GMAIL = {
  clientId: '1021703582231-4h6cqbpal97nla21eoibn0ilvdsfca6b.apps.googleusercontent.com',
  days: 45,
};
