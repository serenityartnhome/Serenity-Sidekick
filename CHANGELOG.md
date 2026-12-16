# Changelog

## Unreleased

- **Game view:** a **Game view** button at the bottom of the menu switches the whole dashboard to a game look, with four styles to pick from under **Style** at the bottom of the menu: 1 is hand-painted watercolour, 2 is pastel windows, and 3 and 4 are an early-2000s desktop look with title bars and pixel art in Strawberry milk and Rose. In styles 2 to 4 the minimise button on a window's title bar folds it down to the bar, and the page remembers which windows are folded in that browser. The calendar in game view is laid out like Google Calendar: **Today** and the arrows on the left, each kind of entry as a filled colour chip that can be switched off, today's number in a filled circle, and **+N more** on a full day (it opens that day). Styles 2 to 4 use the rounded Nunito font. Every menu section and card title has its own little picture (painted in style 1, pixel art in the others). The choice is remembered per browser; the normal view stays the default and is unchanged. Home becomes a quest page: open tasks are quests, customers waiting for a reply, unsent orders and overdue tasks are urgent missions, and the monthly revenue target and content targets are progress bars. A **Monthly overview** shows revenue, revenue per visit, conversion and MER for the month so far, with the change against the same days last month when last month is in the data pull. **Milestones** give three measures a level each: revenue per visit (steps at $1, $2, $3 and $4, the Liftoff benchmarks), revenue this month (steps at 25%, 50%, 100%, 200% and 400% of your monthly revenue target) and month-to-date MER (break-even, the top of your profit range, then your target). Every number is counted from the same team data and the last data pull; with no real sales loaded a measure says what it needs and shows no level. The menu is tighter in game view so it fits a laptop screen without scrolling. Every page and button works as before.
- **Pull data works from the hosted site:** the hosted copy has no Claude Code, so the button used to end in an error. It now asks through Supabase: a laptop that has the dashboard open locally (with Claude Code) takes the request, pulls, and shares the numbers with everyone signed in. Everyone sees the same progress banner, who is pulling, and the result. If no such laptop is on, the banner says so and the pull starts by itself when one opens the dashboard (requests wait up to 24 hours; Cancel drops one). Needs `supabase/schema.sql` run once more (the `pulls` table takes a new `request` row). Rules unit-tested; not yet run against the live project.
- **Shared numbers load straight after a password sign-in:** signing in with email + password (no page reload) left the page without the shared numbers and without live updates until it was reloaded. It now loads both at sign-in.
- **Customers → Inquiries:** one shared list of every customer waiting on us and every order with a problem, with a status, owner, next step and a history of what changed. **Check email** reads the shop inbox and website form messages (read-only, in the browser) and adds or updates one card per customer; a customer who writes again reopens their card. Add chats and calls with **Add a problem**. Cards live in Supabase only (new `inquiries` table).
- **Sign in with a password or Google:** the login page now has "Sign in with Google" (invited Gmail accounts only) and email + password, so most sign-ins send no email and skip Supabase's 2-emails-an-hour limit. "No password yet? Email me a link" stays as a backup, and the **Password** button (top bar) sets your own password. Email links now work in any browser or on a phone, not only the one that asked for them.
- **No team or tasks in the code:** the repo ships with no real people, tasks or ideas. A fresh copy without Supabase opens as one placeholder person, "You". The team (names, emails, roles) and the to-do list live in Supabase only; `site/data/team-plan.json` stays on each laptop and is git-ignored.
- **Live on Supabase:** the dashboard is connected to the team's Supabase project (Sydney). Sign-in is by email link, invite only; public sign-ups are off. Team emails live in Supabase only, not in the repo.
- **Only the owner can change the team:** everyone on the team can see the list, but only an owner (role `owner`) can add, rename or remove people, so a member can't give an outside email access. The access-check functions can't be called by signed-out visitors.
- **Safer links and text:** a link typed into a task, idea, research item or post can only open if it is `http(s)://` (a `javascript:` link is dropped), and a few fields that were shown as-is are now escaped. A bad star rating or data source no longer breaks the page.
- **Hosting steps:** Cloudflare Pages removes `site/data/team-plan.json` from the hosted copy, and Cloudflare Access is now a required step, not optional.
- **Ready for Supabase on a second laptop:** the team's tasks, ideas and people are also written to `site/data/team-plan.json`, which is tracked in git. A laptop with no saved plan starts from it, and an empty Supabase project is filled from it on the first sign-in. The setup SQL now allows a person with no research hours.
- **Shared sales and ads numbers (Supabase):** a finished pull is uploaded to a new `pulls` table and loads on every signed-in laptop, with the saved history, so the next pull anywhere only asks for the days since. Written and unit-tested; not yet run against a real Supabase project.
- **Tasks and ideas are kept on disk:** planning data is now also saved to `site/private/plan.json` (with a dated copy each day, 14 kept), and read back on load. Before, it lived only in the browser, so a browser that clears site data on close lost it.
- **One-click opening:** after `python3 server/install.py` (once), double-clicking SerenityRefreshDashboard.html starts the dashboard and opens it. Nothing runs until then. Works on Linux (tested), macOS and Windows (written, not yet tested); `--remove` undoes it. The file was called Open Serenity Dashboard.html.
- **Idea wall statuses:** New, Exploring, Done and Archived. An idea that was Doing is now Exploring; one that was Parked is now Archived. Archived ideas leave the calendar and stop reminding.
- **Shared tasks:** a task or idea can belong to more than one person. Tick the names under "Who" in the form; it then shows on each of their Today, task board and calendar, with both initials.
- **Workflow maps updated to 7 Dec:** the merged skills (serenity-photos, reel-scripts, serenity-copywriting with captions, serenity-email with build and push) replace the old names in each workflow's steps and on the Map; each workflow also shows what Claude does in it.
- **Ask Claude on every page:** a round button at the bottom right opens a small question panel; the Setup page for it is gone. It answers through Claude Code on this computer, so it uses the Claude account that is signed in there.
- **Shorter task and idea forms:** Workflow, Area and Category are no longer asked for. A task or idea is filed under a workflow by its wording. The calendar's task lines no longer show the area tag.
- **Menu:** Home is Today, Task board, Calendar, Idea wall, Map. Strategy is off the menu (its text is kept). Daily ads loop is renamed Financials; tasks filed under the old name stay in it.
- Added to the to-do list: Delete Higgsfield, 5 Dec 2027.
- **Key dates are part of the Calendar:** the separate Key dates page is gone. The Calendar has a "Key dates coming up" card with Add key date. Plan campaign and the plan-by day are gone.
- **Menu follows the business, listing to profit:** Home, New product, New ad creative, Organic content, Email, Attract measures (Campaigns), Convert measures (Conversion), Packing and tracking, Financials, Setup. Campaigns and Conversion moved out of Financials; its Overview is now called Summary. Today has a link to the Financials summary.
- **Packing and tracking page:** orders to pack (oldest first) and orders sent with their tracking links. The pull now also asks Shopify for each order's fulfilment status and tracking (read-only, no customer details); the page shows recent orders until the next pull brings them.
- **Tasks over several days:** a task has a Date and an optional "Ends" date. It shows as one shaded bar across its days in the month and week views, and on each of those days in the day view. Dragging it moves the whole task and keeps its length. It is late only after its last day. The .ics export and the Google link use the full span. The team database gets a `start_on` column.
- **Idea to task:** "Make it a task" on an idea in the calendar (day view, ideas with no date, and the idea's edit sheet) adds a task with the idea's date, people and notes, and marks the idea Done.
- **Today is one calm column:** the next three things to do and ideas due, with the full task list folded. The stat tiles, the workflow lanes view and the ad-spend call are no longer on Today; tasks are on the Task board and spend is on Financials.
- **Task board** (Home): tasks as cards in To do, Doing or Done, per person and per workflow. It opens on today's work (due today or overdue, in progress, finished today); switch to All for every task. Drag a card to another column, or change its status on the card.
- **Calendar by day, week or month:** the switch is at the top right and the choice is remembered. Click a day's number to open that day. Drag a task or an idea to another day to move it.
- **Idea wall and calendar linked:** each idea has a date on its note; set it and the idea shows on the calendar, and "Open day" jumps there. The calendar lists ideas with no date so you can give them one, and a day can take a new idea as well as a new task.
- **Organised by workflow:** the menu is now Home plus one section per workflow from the Serenity mind map (Daily ads loop, New ad creative, Organic content, New product, Email), then Setup. Tasks and ideas carry a workflow; one without it is sorted by its wording. **Today** is the new home: your tasks lane by lane, today's call on ad spend with the profit ledger, ideas due and overdue tasks. Each workflow has an Overview with its steps, tasks, ideas and numbers.
- **Calm design:** the game-style look is gone. Warm ink-and-paper neutrals, one jade accent, Hanken Grotesk for the interface, Cormorant Garamond for page titles, sentence case, 8 and 12 px corners, line icons in the menu, no glow or brackets. All text colours pass 4.5:1 contrast in both themes; controls are at least 36 px tall (44 px on phones); reduced-motion is respected. Direction from the unslop pass, checked against Apple's Human Interface Guidelines.
- **Menu:** the logo is centred, and the button at the top left (or Ctrl+\) hides and shows the menu. The choice is remembered.
- **Launcher page:** `SerenityRefreshDashboard.html` opens the running dashboard, and says how to start it when it isn't running.
- Added to the to-do list and the Idea wall: Fix Serenity listing descriptions, Serenity blogs and email magazine.
- Added to the Idea wall: Secret Santa viral social.

- **Idea wall** (Today): any idea, not just content, as notes you can pin, sort by status and categorise. Each idea can have a reminder (once, weekly, fortnightly or monthly) that shows on This week, on the player card, on the calendar and in the `.ics` export. Revisited moves a repeating reminder on; Snooze pushes it a week. Golden ticket is the first idea. Research's Ideas page is now Content ideas.

- **Map** (Plan): the five Claude workflows, the nine stages from stock to profit with this period's numbers filled in from the data pull, and the business stack and skills. The content is in git-ignored `site/private/workflow-map.json`.
- **Fixes:** the server now refuses requests addressed to any other host name, so a website can't read the private data through DNS rebinding. Spend with no sales no longer reads as a 0% MER ("Scale"). Hold-spend moves stay within 20%. The 3-day MER leaves out the partial pull day. The Conversion tab no longer breaks when revenue doesn't vary. Top and bottom creatives no longer overlap. An unfinished month is marked partial. Two open tabs no longer undo each other's planning changes. Times before 10 am no longer count as the previous day. `.ics` lines fold by bytes, so non-English text and emoji export cleanly. The first click after typing in the drafter now works. Dragging out of the edit sheet no longer closes it. A pull that goes silent is stopped after 40 minutes. A pull delta can't erase saved days it didn't bring.
- **Faster and tidier:** the spreadsheet reader loads only when the financial model has changed; the stylesheet lost 15 KB of overridden rules (pages checked pixel for pixel); dead code and the unrelated Mercif OS copy removed; CI also runs the Python tests. On phones, Sign out and Light/Dark show in the menu again.

- **Game-style layout:** navigation moved to a left rail (six sections, the open one lists its pages), with a player card showing your name and tasks done. Panels have corner brackets, headings and figures use Chakra Petch, and jade and gold are the signal colours. On a phone the rail slides in from a Menu button.

- **Saved history:** every pull is kept in `site/private/store.json` (`store.py`), so the next pull only fetches the days since the last one, and slow sections once a day. Days older than the 90-day window stay saved. `python3 server/pull.py --full` fetches everything again.

- **Redesign (branch `frontend-redesign`):** the look now follows serenityartnhome.com. Ink `#26221D` and paper `#F8F7F5`, Cormorant Garamond headings and figures, Hanken Grotesk text, small letter-spaced labels, square corners, the real wordmark, and colour only for good / watch / bad.
- **Six sections replace the 27-link sidebar:** Today, Plan, Research, Performance, Studio, Setup, in a top bar. Each section shows its pages as a quiet row underneath and reopens where you left it.
- **Shorter pages:** sections are divided by hairlines, not boxes. Reference sections (placements, age and gender, attribution detail, experiment log, unused data routes) start folded and stay open once clicked.
- "Pull data" is in the top bar on every page. The browser-only notice shows on Today only. Decorative glyphs are gone.

- **New look:** dark by default, warm ink-and-paper palette, squared panels, serif headings, monospace figures. The Theme button switches to the light paper version.
- **Login page:** pick your name. It sets whose queue and calendar open first (not a password until Supabase is connected).
- **Calendar** (Production): team to-do list, content due dates, key dates and launches on a month grid, per person. Tick a task to cross it out; change its date or owner on the line. Export `.ics` for Google, Apple or Proton Calendar, or add one item to Google Calendar. The November 2026 notebook to-do list is loaded once, with BFCM crossed out on 17 Nov.
- **Channels** (Production): what is connected, the latest Instagram posts with previews, blog articles, and TikTok post previews from links. The data pull now brings in Instagram posts and blog articles.
- **Email & SMS drafter** (Ads & email): write a draft, optionally with Claude, and save it into Klaviyo as a draft. Nothing is sent or scheduled from the dashboard.
- **Ask Claude** (Sales & profit): a question answered from the numbers on screen.
- **Pull fresh data** button; `serve.py` runs the pull and the Claude requests for this computer only.
- **Everything seeded is editable:** add, rename or remove team members on the Calendar (a rename follows through to their tasks), type your own task areas, and edit the voice notes Claude writes from on the drafter.
- Pinterest, YouTube and Facebook are no longer platform options. SMS is a format.
- Phone layout: the top bar, calendar, drafter and edit sheets fit small screens.
- README rewritten and screenshots retaken.

## 0.2.0 — 2026-11-26

- **Fresh data on every launch:** `launch.sh` starts `pull.py`, which runs `/serenity-refresh` through Claude Code unattended with read-only tools only. The page shows a progress banner and loads the new snapshot when it lands. `--no-pull` skips it.
- `launch.sh` starts the server and opens the dashboard; double-click it in Dolphin.
- The refresh skill documents its encoding conventions and unattended mode.

- **Planning rebuilt on the Mercif OS screens**, for Serenity only. Research & strategy: Research home, Outlier library, Trend radar, Question bank, Hook bank, Key dates calendar, Account audit, Brainstorm board, Strategy. Production: This week, Production (list + detail with checklist, comments, history), Review queue, Monthly plan, Launches. Every idea links to its research; approved ideas move to production once. "Load examples" on Research home fills every screen with removable Serenity examples.
- **Planning tabs:** This week (opens by default), Launches, Content, Ideas and Key dates, for social posts, ads, blogs and emails around product launches. The Ads tab's refresh flags appear on This week with a "Plan replacement ad" button.
- **Supabase** stores the planning data for the whole team behind an email-link login (`supabase/schema.sql`, setup in `docs/setup.md`). Without it, planning data stays in the browser.

- **Attribution model** (Conversion tab): Shopify customer journeys → channel per visit → last non-direct, first, last and linear models; Meta revenue and ROAS under each model vs Meta's own count; days to convert and visits by first channel; orders started by each ad; Shopify's own referrer report for comparison.
- **Insights** (Clarity tab): ranked findings from attribution, traffic quality, devices, countries, Meta placements/age/gender/device, Meta opportunity score and benchmarks, products and email.
- Conversion tab adds traffic quality by source, devices, countries and top products. Ads tab adds placements, age/gender, devices and Meta's recommendations with Ads Manager links.

- **Tabs reworked:** Clarity is the overview, with the Check Daily Equation scenario, today's action plan, a Daily Equation table (daily/monthly) and the experiment log. Ads → Sales is renamed Conversion and comes second. Creative is now part of Ads. The Action plan tab is gone (it's on Clarity).
- **Clarity lens** now follows Refresh System 6.1.3: 3-day rolling MER (complete days up to yesterday) vs month-to-date MER → four scenarios. It replaces go harder / hold / pull back.
- `serve.py`: local server without browser caching, bound to 127.0.0.1.
- Removed the GitHub Pages workflow: the app runs locally, and Pages fails on a free private repo.
- Backups: `skills/serenity-refresh/` (copy of the refresh skill) and the build chat log (since removed from git; transcripts stay on this computer only).

- **Connector data:** the app auto-loads `site/private/connector.json`, a read-only snapshot of Meta, Shopify and Klaviyo pulled by Claude (`/serenity-refresh`). First real-data check done on 20 Oct 2026.
- **Email tab:** Klaviyo flow and campaign revenue, with flags for flows switched off, missing sunset flow, high bounce rates, whole-list sends and campaign gaps.
- Funnel split uses the ~70/30 TOF/MOF small-budget rule whenever there's no TOM campaign.

- **Ideal MER** = 100% − (VC% + GST% + ideal profit %) replaces the fixed 35% target. Ideal profit 10–20% sets the MER band used by the Clarity lens.
- **Marvel Math follows the Meta Optimisation Calculator:** per-stage CPP lines (TOF 2×/4× … BOF 0.75×/1.5× ideal CPP), low/mid/high frequency, separate TOF/TOM and MOF/BOF matrices, ✱ baby heroes, optional ROAS mode, 7-day CPP window for long consideration.
- **Ad set summary:** the stage each ad set acts like, from frequency.
- **Meta CSV:** load several exports at once (e.g. 4-day + 7-day); each is slotted by its reporting dates. Works without Campaign name columns and reads the summary row.
- Fixed: Meta CSV imports didn't reach the Campaigns and Ads tabs.
- Financial model auto-loads from `site/private/financial-model.xlsx`.
- Fixed: `npm test` on Node 22+.
- Removed the low-budget CPP window extension (the calculator judges fixed windows).

## 0.1.0 — 2026-10-18

First version.

- Clarity, Ads → Sales, Campaigns, Ads, Creative, Action plan, Costs and Data & settings tabs.
- Data sources:
  - Meta Graph API (browser, read-only token)
  - Meta Ads Manager CSV
  - Shopify CSV exports (sales, sessions, orders)
  - optional Shopify proxy (Cloudflare Worker)
  - Financial Model .xlsx import
- Rules from Liftoff (Profit Evaluation, Calculating MER, Conversion Efficiency Matrix, Calibrate, Module 5) and The Meta Ads Refresh System (funnel split, frequency and CPP benchmarks, Marvel Math, budget moves, refresh).
- CPP window extends to 7 and 14 days for low-spend ads.
- Demo dataset, light/dark theme, works on phone widths.
- Tests for the engine, parsers, tab rendering and worker. CI and GitHub Pages workflows.

### Not yet verified
- Meta Graph API token path and Shopify proxy against the live accounts (connector data verified instead).
- Shopify proxy against the real Admin API (mocked only).
