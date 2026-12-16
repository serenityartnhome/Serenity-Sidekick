# Architecture

Plain ES modules, no build step, no framework. Two libraries come from cdnjs:
- **Chart.js 4.4.1:** charts, loaded by `site/index.html`.
- **SheetJS 0.18.5:** financial model import, loaded by `sources/model.js` only when a workbook is read.

## Folders

```
site/                 the app the browser loads (static files, no build)
  index.html  css/  img/
  js/app.js           entry point: loading, routing, event handling
  js/core/            calculations and rules, settings, formatting, charts (no DOM in engine.js)
  js/sources/         data loaders: connector snapshot, Meta, Shopify, financial model
  js/plan/            planning data: rules, seed list, browser or Supabase storage, shared UI
  js/views/           one module per group of screens
  private/            git-ignored business data (connector.json, store.json, workflow map, model link)
server/               local Python helpers: serve.py (server + Claude buttons), pull.py, store.py
skills/               copy of the /serenity-refresh Claude Code skill
supabase/schema.sql   team database (the last setup step)
worker/               optional Cloudflare Worker for Shopify (not used by the connector setup)
tests/                node --test (JS) and unittest (Python)
docs/                 setup, rules, architecture, README screenshots
```

## Data flow

```
 Meta Graph API ─┐                 ┌─> engine.js computeAll(data, state) ─> model ─> views.js (HTML) ─> charts.js
 Meta CSV ───────┤                 │
 Shopify CSV ────┼─> dataset ──────┤
 Shopify proxy ──┤   (store.js,    │
 demo.js ────────┘   localStorage) └─ state: costs, targets, settings, naming, history, experiments
```

- `app.js` loads data, keeps the UI state (current tab, filters, which actions are ticked), and wires inputs through event delegation.
- Every change recomputes the whole model; datasets are small.
- `engine.js` is pure: no DOM, no fetch. That's why it runs under Node in `tests/`.

## Files

| File | Role |
|---|---|
| `site/js/core/config.js` | Benchmarks, default costs, targets, settings, naming |
| `site/js/core/store.js` | localStorage load/save, settings export/import (tokens stripped) |
| `site/js/core/engine.js` | All calculations and rules → model |
| `site/js/core/attribution.js` | Channel attribution from Shopify customer journeys (four models) |
| `site/js/core/insights.js` | Ranked findings across all data |
| `site/js/views/views.js` | One render function per tab (overview, conversion, campaigns, ads, email, costs, settings), plus `mount()` for charts |
| `site/js/core/charts.js` | Chart.js wrappers |
| `site/js/app.js` | Controller: loading, routing, inputs, imports |
| `site/js/core/util.js` | Formatting, dates, CSV parsing, stats |
| `site/js/core/demo.js` | Deterministic demo dataset |
| `site/js/plan/planner.js` | Planning rules: my queue, review queue, monthly plan, launches, key dates, outlier score, stale research, trends, hook bank, audit, brainstorm (pure) |
| `site/js/plan/planStore.js` | Planning records in Supabase (team login) or on this computer (local mode: browser, `site/private/plan.json` and the git-ignored `site/data/team-plan.json`); first sign-in import of the team plan; the shared data pull; example data load/remove |
| `site/js/plan/pullRequest.js` | Pull data from the hosted copy: when a computer takes a request and what the banner shows (pure) |
| `site/js/plan/planUi.js` | Shared planning components, the edit sheet, the send-back prompt and the login screen |
| `site/js/views/planViews.js` | Production screens: This week, Production, Review queue, Monthly plan, Launches, Key dates |
| `site/js/views/researchViews.js` | Research & strategy screens: Research home, Outliers, Trends, Questions, Hook bank, Audit, Brainstorm, Strategy |
| `site/js/views/calendarViews.js` | Calendar screen: month grid, day-by-day list, per-person tabs |
| `site/js/views/homeViews.js` | Today (home) and the five workflow overview pages |
| `site/js/views/wallViews.js` | Idea wall and the idea reminders card on This week |
| `site/js/views/mapViews.js` | Map screen: Claude workflows, stock-to-profit stages with live numbers, business stack. Content comes from git-ignored `site/private/workflow-map.json` |
| `site/js/views/draftViews.js` | Email & SMS drafter, Channels (connections, Instagram, TikTok, blog) and Ask Claude |
| `site/js/plan/game.js` | Game view rules: the month overview (this month against the same days last month), milestones (levels for revenue per visit, month revenue and MER), urgent missions, sales and content target progress (pure) |
| `site/js/views/gameViews.js` | Game view of Home (scene, monthly overview, milestones, quests, urgent missions, target bars) and the menu's player card |
| `site/css/game.css` | Game view sizes shared by every look, under `:root[data-game]`; loaded last |
| `site/css/game-paper.css`, `game-pastel.css`, `game-desktop.css` | One file per game look (`data-game="paper"`, `"pastel"`, `"desktop"`); the desktop look has two colourways under `data-skin`. Menu and card-title pictures come from `art()` in `gameViews.js`; the paper look swaps each for its watercolour version by `data-art`. Pixel art in `site/img/game/`, watercolour art in `site/img/game/paper/` |
| `site/js/plan/planSeed.js` | Team names, the seeded to-do list, key dates, strategy sections, monthly targets and the example records |
| `supabase/schema.sql` | Planning tables (research, ideas, idea_wall, items, launches, key_dates, strategy, targets, team, tasks, drafts) and `pulls` (the shared data pull), row level security, realtime |
| `site/js/sources/meta.js` | Graph API client |
| `site/js/sources/connector.js` | Expands the connector snapshot (`site/private/connector.json`) into a dataset plus Klaviyo email reports |
| `site/js/sources/metaCsv.js` | Ads Manager CSV → dataset |
| `site/js/sources/shopify.js` | Shopify CSV parsing (sales, sessions, orders export), proxy client |
| `site/js/sources/model.js` | Financial Model .xlsx import |
| `server/serve.py` | Local server. `POST /api/pull` starts the data pull; `/api/plan` saves the planning data; `/api/shared-pull` saves a teammate's newer pull; `/api/claude/draft`, `/api/claude/ask` and `/api/klaviyo/draft` run Claude Code on this computer |
| `server/pull.py` | Runs the `/serenity-refresh` skill unattended with read-only tools |
| `server/store.py` | Saved history (`site/private/store.json`). `plan` says what the next pull must fetch; `merge` folds a pull's delta in, checks the totals and writes `connector.json` |
| `worker/src/index.js` | Cloudflare Worker: Shopify Admin GraphQL → daily totals |

## Dataset shape

Every source produces this shape. Metrics objects use the same keys everywhere.

```js
{
  source: { meta: 'api' | 'csv' | 'connector' | 'demo' | 'none', shopify: 'proxy' | 'csv' | 'connector' | 'demo' | 'none' },
  range: { since: 'YYYY-MM-DD', until: 'YYYY-MM-DD' },
  shopifyDaily: [{ date, orders, gross, discounts, returns, net, shipping, taxes, total,
                   sessions, newCustomers, returningCustomers }],
  metaDaily:    [{ date, ...metrics }],                // account totals per day
  campaigns:    [{ id, name, status, objective, dailyBudget }],
  adsets:       [{ id, name, campaignId, status, dailyBudget }],
  ads:          [{ id, name, campaignId, campaignName, adsetId, adsetName, status, thumb, body, title }],
  insights: {                                          // per window, per level, keyed by id
    range: { campaign: { [id]: metrics }, adset: {...}, ad: {...} },
    d3: {...}, d4: {...}, d5: {...}, d7: {...}, d14: {...},
  },
  windows: { range: {since, until}, d3: {...}, ... },
}

metrics = { spend, impressions, reach, frequency, linkClicks, purchases, purchaseValue,
            atc, ic, lpv, video3s, thruplay }
```

Discounts and returns are stored as negatives, as in Shopify reports. If a window is missing (CSV mode), the engine falls back to `d7`, then `range`.

## Model shape

`computeAll()` returns:

```js
{ days, range, totals, costs, unit,          // P&L and unit economics
  daily, monthly,                             // Daily Equation rows (per day / per month)
  clarity,                                    // Check Daily Equation scenario, stack, VC lines
  funnel,                                     // CPM → CTR → CPC, CR × AOV = RPC, diagnosis
  attribution,                                // Meta vs Shopify, spend→revenue fits
  campaigns, funnelMix, budget,               // campaign sweep and budget moves
  ads, refresh,                               // Marvel Math and refresh check
  creative,                                   // attribute breakdown, brief, top/bottom
  actions,                                    // ranked action plan
  win }                                       // assessment windows in use
```

## Adding a data source

1. Write `site/js/sources/<name>.js` that returns part of the dataset shape above.
2. Call it from `app.js` (`loadLive` for APIs, `handleFiles` for uploads). Set `data.source.<side>`.
3. Add a parser test in `tests/`.

## Testing

```sh
npm test                 # node --test tests/*.test.js
```

- `tests/engine.test.js` covers:
  - CPP lights, funnel parsing, ad name parsing
  - profit stack totals, Marvel classes, the ±20% budget cap
  - rendering every tab (no `undefined` / `NaN`) for demo, short and empty data
  - Shopify and Meta CSV parsers
- `tests/planner.test.js` covers the planning rules and renders every planning screen.
- `tests/calendar.test.js` covers the seeded to-do list, per-person calendar events, the `.ics` export, the SMS counter and the Calendar, drafter, Channels, Ask and login screens.
- `tests/game.test.js` covers the game rules, the game Home page and that game styles stay scoped to the game view.
- `tests/worker.test.js` runs the worker against a mocked Shopify API.
- CI runs both on every push and pull request (`.github/workflows/ci.yml`).
