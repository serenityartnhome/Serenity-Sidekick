# Setup

- [Run locally](#run-locally)
- [Deploy](#deploy)
- [Connect Meta](#connect-meta)
- [Shopify data](#shopify-data)
- [Financial model import](#financial-model-import)
- [Ad naming convention](#ad-naming-convention)
- [Using more than one device](#using-more-than-one-device)
- [Calendar sync](#calendar-sync)
- [Claude in the dashboard](#claude-in-the-dashboard)
- [Planning data (Supabase)](#planning-data-supabase)

## Run locally

```sh
python3 server/serve.py   # or: npm run serve
```

Open http://localhost:8000.
- `server/serve.py` turns off browser caching, so a normal reload always shows new code and data. Plain `python3 -m http.server` lets the browser keep old files.
- It only listens on this computer, so `site/private/` isn't reachable from the network.

Opening `site/index.html` straight from disk won't work: browsers block ES modules on `file://`.

## Live data through Claude's connectors (current setup)

Claude pulls Meta Ads (with Instagram posts), Shopify (sales, sessions and blog articles) and Klaviyo through the claude.ai connectors, read-only. The app loads `site/private/connector.json` (git-ignored) on open; a newer pull replaces whatever was loaded.

- **Saved history:** everything a pull fetches is kept in `site/private/store.json` (also git-ignored), so the next pull only asks for what is new: the days since the last pull plus a week of overlap, and two weeks of orders. Slow sections (Klaviyo, blog, products, traffic, Meta breakdowns and recommendations) are fetched once a day and reused for later pulls that day. Days that fall out of the 90-day window stay in the store. `python3 server/store.py info` shows what is saved; `python3 server/pull.py --full` fetches everything again. Back up `store.json` if you want to keep the history: it is not in git.
- **Refresh:** press **Pull data** in the dashboard, or type `/serenity-refresh` in Claude Code and reload the page.
- **What's covered:** 60 days of Shopify orders with customer journeys (for the attribution model), traffic by source/device/country, top products, 90 days of Shopify sales and sessions, 90 days of daily Meta spend, campaign/ad set/ad totals for the last 30 days plus the 3, 4, 5 and 7-day windows, Meta placement/age/gender/device breakdowns and recommendations, and 12 months of Klaviyo flow and campaign reports.
- **Limits:** a snapshot, not live. Ad thumbnails and ad-level 3-second video plays aren't available through the connector.

The token, CSV and proxy options below still work and override the snapshot until the next pull.

## Deploy

The app is static files in `site/`. Any static host works.

Running locally (above) needs no hosting at all. The code holds no business data or secrets, but the rules come from Ecommerce Equation member material (internal use only), so keep the repo and any hosted copy private.

### GitHub Pages (current setup)

`.github/workflows/pages.yml` publishes `site/` on every push to `main`. It only runs while the repo is public, and anyone with the address can load the app's code; the team's data stays behind the Supabase sign-in. Add the Pages address under Supabase → Authentication → URL Configuration → Redirect URLs. The Claude buttons don't work there, and Pull data asks a team laptop to pull (see [Planning data](#planning-data-supabase)).

### Cloudflare Pages (private repo on a free plan, optional login)

1. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git** → pick the repo.
2. Build command: *none*. Output directory: `site`. The team plan file is not in git, so the hosted site never has it.
3. **Zero Trust → Access → Applications** → protect the Pages domain (and its `*.pages.dev` address) with an email one-time-PIN login for the team's emails (free up to 50 users). Without it anyone with the address can download the app's code, including the Supabase anon key. The key only works for signed-in team members, but Access keeps the code itself private too.
4. Add the hosted address under Supabase → Authentication → URL Configuration → Redirect URLs.

## Connect Meta

The dashboard calls the Meta Graph API directly from the browser with a read-only token.

1. **business.facebook.com → Settings → Users → System users** → *Add* (Admin role).
2. *Assign assets* → the **Serenity** ad account → *View performance*.
3. *Generate new token* → choose an app (create one at developers.facebook.com, type *Business*, if you have none) → tick **`ads_read`** → expiry *Never*.
4. Dashboard → **Data & settings** → paste the token → *Test connection* → *Load live data*.

The token is stored only in that browser's `localStorage`. Each load makes about 20 read-only requests:
- campaigns, ad sets and ads, with thumbnails
- daily account totals for the selected range
- campaign, ad set and ad insights for the range plus 3, 4, 5, 7 and 14-day windows

If loading fails with code 190, the token has expired or was revoked. Generate a new one.

### Without a token: Ads Manager exports

The same two exports the Meta Optimisation Calculator asks for:

1. Ads Manager → **Ads** tab → date range **Last 7 days** (including today) → **Reports → Export table data** → CSV, with **Include summary row** ticked.
2. Repeat for **Last 4 days**. Use 7 days if *Long consideration* is on and you want only one file; 3 and 5 days in sale mode.
3. Drop both files on **Data & settings → Imports** together.

Each file is placed by its *Reporting starts/ends* dates, and the longest one becomes the range. Add **Campaign name** and **Ad set name** columns (Columns → Customise) to split ads by campaign; without them, all ads sit under one "All ads (Meta export)" campaign whose stage you set on the Campaigns tab.

## Shopify data

Shopify's Admin API can't be called from a browser (CORS, and the token must stay secret). Two options:

### A. CSV exports (no setup)

Shopify admin → **Analytics → Reports**, then export each as CSV:

| Report | Group by | Gives |
|---|---|---|
| Sales over time | Day | orders, gross, discounts, returns, net, shipping, tax, total |
| Sessions over time | Day | sessions (needed for store conversion rate and RPV) |

Or use **Orders → Export** for a date range of orders.

Drop the files on **Data & settings → Shopify**. Rows merge by date, so sessions can be added after sales.

### B. Live proxy (optional, about 20 minutes)

`worker/` is a Cloudflare Worker (free tier). It holds the Shopify credentials and returns only daily totals.

1. Create a Shopify app with scope **`read_orders`**. Add `read_all_orders` for history older than 60 days.
   Shopify changed how custom apps are created in 2026:
   - Newer apps come from the Dev Dashboard and give a client ID + secret.
   - Older admin-created apps give an `shpat_` access token.
   The worker supports both.
2. Install Wrangler and log in:
   ```sh
   npm i -g wrangler
   cd worker
   wrangler login
   ```
3. Add the secrets:
   ```sh
   wrangler secret put SHOPIFY_ADMIN_TOKEN     # or SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET
   wrangler secret put DASHBOARD_KEY           # any long random string
   ```
4. Set `ALLOWED_ORIGINS` in `worker/wrangler.toml` to your site's origin (e.g. `https://you.github.io`), then `wrangler deploy`.
5. Dashboard → **Data & settings → Shopify → Live via proxy** → paste the worker URL and the key → *Load live data*.

Shopify only exposes sessions in Analytics, so the proxy can't return them. Keep uploading *Sessions over time* for RPV and store conversion rate.

## Financial model import

**Data & settings → Imports → Serenity Financial Model (.xlsx)** reads two tabs:

- **Assumptions:** COGS %, shipping, packaging, payment fees, fixed costs, AOV.
- **Historicals:** monthly spend, revenue, orders, sessions, Meta-attributed revenue.

The history drives the monthly chart on **Clarity** and the spend-vs-revenue fit on **Ads → Sales**. Rows are found by their label in column B, so reordering rows in the model is fine.

**Auto-load:** put the model, or a symlink to it, at `site/private/financial-model.xlsx` (git-ignored). The app imports it on open, and again whenever the file changes. Edits on the Costs tab are kept until then.

```sh
mkdir -p site/private
ln -s "/path/to/Serenity_Art_&_Home_Financial_Model.xlsx" site/private/financial-model.xlsx
```

## Ad naming convention

From Liftoff Module 5:

```
Concept - Format - Media - Angle - Tone - Focus
Jade Bi-Disc Red Cord - Single - Image - Story - Soft - Product
```

The **Creative** tab groups results by every field after the concept. Change the fields or separator in **Data & settings**.

Put `TOF`, `TOM` or `MOF` in campaign names, or set the stage per campaign on the **Campaigns** tab.

## Using more than one device

Data lives per browser.
- **Data & settings → Export settings** saves costs, targets, naming, funnel overrides and experiments to a JSON file (tokens are never included).
- *Import settings* loads it on another device. Re-enter the Meta token there.
- Settings files are git-ignored. Don't commit them.

## Calendar sync

The Calendar screen exports an `.ics` file for the person selected (or the whole team).

1. Calendar → pick the person → **Export .ics**.
2. Google Calendar → Settings → Import & export → Import → choose the file and a calendar. A separate calendar per person keeps them apart.
3. To update, export and import again. Each event keeps the same ID, so Google updates it instead of adding a copy.

"Google ↗" on a line adds only that item. A calendar that updates by itself needs a public feed address, which is only possible once the dashboard is hosted with Supabase.

## Claude in the dashboard

`server/serve.py` runs three kinds of request through the Claude Code on this computer: drafting an email or SMS, answering a question from the dashboard numbers, and saving a draft into Klaviyo.

- Drafting and questions use no tools and no connectors.
- Saving to Klaviyo may only look things up and create a template or a draft campaign. Sending, scheduling, deleting and profile changes are not on its allowed list.
- Give a draft the exact name of a Klaviyo list or segment to get a draft campaign. Without one, an email is saved as a template only, and an SMS is not created.
- These buttons do nothing on a hosted copy; they need `launch.sh` on a computer with Claude Code.

## Planning data (Supabase)

Tasks, ideas and the planning screens are shared between the team through Supabase, and so are the sales and ads numbers from the newest data pull. Until it's connected they are saved on each computer (`site/private/plan.json`), and a banner says so.

Before Supabase, the login page asks who you are and remembers it in that browser. It only sets whose queue and calendar open first. After Supabase, the same page asks for your email and sends a sign-in link.

Setup takes about 15 minutes, once:
1. **supabase.com → New project.** Region: Sydney. Free plan is enough.
2. **SQL Editor → New query.** Paste `supabase/schema.sql`, change the team emails and names at the bottom (in Supabase only, never in the repo), then *Run*. Safe to run again later.
3. **Authentication → Sign In / Providers → Email:** keep it on. Turn **off** "Allow new users to sign up", so only invited people get in.
4. **Authentication → Users → Add user → Send invitation** for each team email.
5. **Authentication → URL Configuration:** set *Site URL* to where the dashboard runs (`http://localhost:8000` for now) and add the same URL under *Redirect URLs*. Add `https://dashboard.serenityartnhome.com` later when it's hosted.
6. **Project Settings → API:** copy the *Project URL* and the *anon public* key into `SUPABASE` in `site/js/core/config.js`.
7. Reload the dashboard. It shows a team login: enter your email and open the link.
8. Commit and push `site/js/core/config.js`, so every laptop that pulls the repo is connected.

What the first sign-in does:
- Every table that is still empty is filled from `site/data/team-plan.json`: the team's tasks, ideas, key dates, strategy and targets as they are in that file on the laptop that signs in first. Nothing is copied into a table that already has rows, so it happens once.
- People are not copied. The `team` table decides who may sign in, and it holds real emails; the saved plan only has names. A task keeps its owner by name, so the names in `team` must match the owner names on the tasks.

`site/data/team-plan.json` is rewritten by the dashboard every time a task changes in local mode. It is git-ignored, so the tasks never go into the repo; to move them to another laptop before Supabase, copy the file across. A laptop with no saved plan of its own starts from it, with or without Supabase. Once Supabase is on, the database is the live copy and this file stops changing.

Setting up a second laptop:
1. Clone the repo and run `python3 server/install.py` (`python server\install.py` on Windows).
2. Open **SerenityRefreshDashboard.html**. Without Supabase it shows the tasks from `site/data/team-plan.json`; with Supabase it asks for your email.
3. For Pull data to work there, Claude Code must be signed in on that laptop with the Meta Ads, Shopify and Klaviyo connectors, and the refresh skill installed: `cp -r skills/serenity-refresh ~/.claude/skills/`.

Pull data from the hosted site:
- The hosted copy can't reach Meta, Shopify or Klaviyo itself; only a laptop with Claude Code can. So **Pull data** there leaves a request in Supabase (the `request` row of the `pulls` table).
- A laptop that has the dashboard open from its own server (SerenityRefreshDashboard.html or `launch.sh`) and is signed in takes the request, runs the pull and uploads the result. Only one laptop takes it.
- Everyone signed in sees the same banner: asked, pulling (with the step and whose computer), then loaded or failed.
- No laptop on? After about 90 seconds the banner says so. The request waits up to 24 hours and starts by itself when the dashboard is next opened on a laptop that can pull. **Cancel** drops it.
- A database set up before this needs `supabase/schema.sql` run once more (safe to re-run), or the button reports that the database needs an update.

Shared sales and ads numbers:
- When a pull finishes on a signed-in laptop, the dashboard uploads it to the `pulls` table: the snapshot the pages read, and the saved history.
- Every other signed-in laptop loads the newest pull without a reload, and the Connections card (Organic content → Channels) shows who pulled it. A laptop running the local server also saves it to `site/private/`, so its next pull only asks for the days since.
- A laptop only uploads when its own pull is newer than the shared one. One laptop with the connectors is enough for the whole team.
- Costs and targets from the financial model workbook are not shared yet: they load from the workbook on the laptop that has it.

How access works:
- Every table has row level security. Only emails in the `team` table can read or write, so the anon key is safe to commit.
- Only an owner can add, rename or remove people in `team`; everyone on the team can see the list. Make someone else an owner in Table Editor → team → `role`.
- Real emails go into Supabase only. `schema.sql` in the repo keeps the example addresses, so team emails never reach GitHub.
- The owner name list on content pieces comes from the `team` table. Rename people there (Table Editor → team).
- Edits appear for everyone straight away (Supabase Realtime).
- The pulled numbers sit in the same project behind the same rule, so only the team can read them.

