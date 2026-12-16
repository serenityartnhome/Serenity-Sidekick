# Serenity Refresh Dashboard

The team dashboard for Serenity Art & Home. It answers two questions: how well do the Meta ads turn into orders and profit, and who is doing what this week.

## Start it

Run `python3 server/install.py` once (`python server\install.py` on Windows). After that, double-clicking **SerenityRefreshDashboard.html** starts the dashboard and opens it; nothing runs before you open it. On Windows the browser asks for permission to start it. Fresh data comes from the Pull data button in the dashboard. `python3 server/install.py --remove` undoes it.

Without that setup, on Linux, double-click `launch.sh`: it starts the server, opens the browser and pulls fresh data.

```sh
./launch.sh            # the same from a terminal
./launch.sh --no-pull  # skip the data pull
```

Open http://localhost:8000 and sign in. **Pull data** (bottom of the left menu) refreshes the numbers at any time; it takes 5 to 10 minutes and is read-only. On the hosted site the same button asks a team laptop that has the dashboard open to pull, and everyone signed in gets the numbers.

It needs Python 3 and Claude Code signed in with the Meta Ads, Shopify and Klaviyo connectors.

## What's in it

The menu follows how the business runs: Home, then one section per workflow from the Serenity mind map. Every task and idea belongs to a workflow.

| Section | Pages |
|---|---|
| **Home** | Today (your tasks lane by lane, ideas due a look), Task board (To do, Doing, Done), Calendar (per person; day, week or month; `.ics` export; key dates), Idea wall, Map. |
| **New product** | Overview, Launches. |
| **New ad creative** | Overview, Ads, Production, Review. |
| **Organic content** | Overview, Content queue, Channels (Instagram, TikTok, blog), Content ideas, Monthly plan, Research. |
| **Email** | Overview, Email & SMS drafter, Performance. |
| **Attract measures** | Campaigns: Meta spend, CPM, click rate and the budget moves. |
| **Convert measures** | Conversion: the funnel, attribution, traffic quality and top products. |
| **Packing and tracking** | Orders to pack, orders sent and their tracking links (read from Shopify). |
| **Financials** | Summary, Clarity (scale, hold or scale down), Daily profit, Sales. |
| **Setup** | Costs and targets, Data sources, Ask Claude. |

Each workflow's Overview shows its steps, its open tasks for the whole team, its ideas and its numbers.

**Game view** (bottom of the menu) shows the same dashboard in a game style, with four styles to pick from under **Style** at the bottom of the menu (1 hand-painted watercolour, 2 pastel windows, 3 and 4 an early-2000s desktop look in two pinks) and a little picture for every menu section: tasks are quests, revenue per visit, revenue this month and MER each have a level, customers waiting and unsent orders are urgent missions, and targets are progress bars. It changes how things look, never the data.


## Where the data comes from

| Source | How | What |
|---|---|---|
| Shopify | data pull | sales, sessions, orders, products, blog articles |
| Meta Ads | data pull | campaigns, ad sets, ads, breakdowns, Instagram posts |
| Klaviyo | data pull | flows and campaigns; drafts go in from the drafter |
| Financial model | `site/private/financial-model.xlsx` (a link to the workbook) | costs and targets |
| TikTok | profile link and post links | previews only; there is no data connection |

The pull is the `/serenity-refresh` skill run through Claude Code. Everything it fetches is saved in `site/private/store.json`, so each pull only asks for the days since the last one. Both that file and `site/private/connector.json`, which the dashboard reads, are git-ignored.

## Claude in the dashboard

Three buttons use the Claude Code on this computer, through `server/serve.py`:

- **Draft with Claude** writes an email or SMS from a brief.
- **Save to Klaviyo as a draft** creates a template or draft campaign. It can't send or schedule.
- **Ask Claude** answers a question from the numbers on screen.

They only work when the dashboard is opened locally with `launch.sh`.

## Team data

Tasks, content, research and drafts are saved on this computer in `site/private/plan.json` (and in the browser you use). A copy without who is signed in, `site/data/team-plan.json`, also stays on this computer (git-ignored); it seeds an empty Supabase project on the first sign-in. Sharing them live between the team, along with the sales and ads numbers, needs Supabase, which is the last setup step: see [docs/setup.md](docs/setup.md#planning-data-supabase). Until then the name you pick at login is not a password.

## Privacy

- Keep the repo private. The rules come from Ecommerce Equation member material, licensed for internal use.
- No sales data or secrets are in the code. `site/private/` (business data) and `.claude/` (Claude Code transcripts and memory) are git-ignored. So is `site/data/team-plan.json`, the team's tasks and ideas.
- The server only listens on this computer.

## Docs and development

- [Setup](docs/setup.md): running, data sources, Supabase, hosting
- [How the dashboard decides](docs/rules.md): every rule and its source
- [Architecture](docs/architecture.md): folders, files, data flow, tests

`site/` is the app, `server/` the local Python helpers, `tests/` the tests.

```sh
npm test                            # Node 18 or newer, no dependencies
python3 -m unittest discover tests  # the saved-history merge
```

`skills/serenity-refresh/` is a copy of the refresh skill. Restore it with `cp -r skills/serenity-refresh ~/.claude/skills/`.

Private project for Serenity Art & Home. All rights reserved.
