---
name: serenity-refresh
description: Refresh the Serenity Refresh Dashboard with live data. Pulls Meta Ads, Instagram posts, Shopify (sales and blog) and Klaviyo through the claude.ai connectors (read-only) and writes ~/Serenity_Refresh_Dashboard/site/private/connector.json. Use when the user asks to refresh, update or re-pull the Serenity dashboard data.
---

# Refresh the Serenity dashboard

Every call is read-only. Never change anything in Meta, Shopify or Klaviyo.

The dashboard reads `~/Serenity_Refresh_Dashboard/site/private/connector.json`. It's git-ignored business data, so never commit it. The format is documented at the top of `site/js/sources/connector.js`, and the existing file is the template: read it first and keep the same shape.

You don't write that file yourself. Everything pulled before is saved in `site/private/store.json`, so a pull only fetches what is new: you write a small **delta** file and `server/store.py` merges it, checks the totals and rewrites `connector.json`.

## 0. Plan

Run `python3 server/store.py plan` in the project folder (add `--full` when the user asks for a full pull). It prints:

- `mode`: `recent` (build on the saved history) or `full` (nothing usable is saved).
- `today`: today in Australia/Brisbane.
- `dailySince`: fetch daily rows from this date to today, not the full 90 days.
- `ordersSince`: fetch orders created on or after this date.
- `skip`: sections already fetched today. Don't fetch them and leave them out of the delta; the saved copy is reused. Names: `klaviyo`, `blog`, `shopify.traffic` (channels, referrers, devices, countries, orderReferrer), `shopify.products`, `meta.breakdowns`, `meta.opportunity`, `meta.benchmark`.
- `delta`: where to write the delta file.

The delta has the same shape as `connector.json`, with these differences:

- `shopify.sales`, `shopify.sessions` and `meta.daily` hold only the rows from `dailySince` to today. `shopify.orders` holds only orders from `ordersSince`.
- Skipped sections are left out. So is anything optional that failed.
- Add `"fetched": { "dailySince": "...", "ordersSince": "..." }`, copied from the plan.
- Everything else (Meta entities, windows and insights, and each section not skipped) is written in full, as before.

## Dates

`today` = today's date in Australia/Brisbane. All windows **include today**:

| Key | since | until |
|---|---|---|
| range | today − 29 | today |
| d7 | today − 6 | today |
| d5 | today − 4 | today |
| d4 | today − 3 | today |
| d3 | today − 2 | today |

Shopify and Meta daily rows cover `dailySince` → today (in a full pull that is today − 89).

## 1. Shopify (connector: run-analytics-query)

- `FROM sales SHOW orders, gross_sales, discounts, sales_reversals, net_sales, shipping_charges, taxes, total_sales, new_customers, returning_customers TIMESERIES day SINCE <dailySince> UNTIL today`
- `FROM sessions SHOW sessions TIMESERIES day SINCE <dailySince> UNTIL today`

Write `shopify.sales` as `[date, orders, gross, discounts, returns, net, shipping, taxes, total, new, returning]`, with every day from `dailySince`, zeros included. Write `shopify.sessions` as `[date, sessions]`.

### Orders with customer journeys (attribution model) and shipping

Use `graphql_query`. `orders(first: 50, query: "created_at:>=<ordersSince>", sortKey: CREATED_AT)` returns name, createdAt, cancelledAt, currentTotalPriceSet.shopMoney.amount and customer.numberOfOrders. It also returns `customerJourneySummary { daysToConversion customerOrderIndex momentsCount{count} firstVisit{source sourceType landingPage referrerUrl utmParameters{source medium campaign content}} lastVisit{…same} }`. Shopify only shows the last 60 days.

- Leave out cancelled orders.
- Also ask each order for `displayFulfillmentStatus fulfillments(first: 5) { createdAt trackingInfo(first: 1) { company number url } }`. Don't ask for the customer's name, email or address.
- Write each row as `[name, createdAt, value, isNew (customerOrderIndex==1 → 1), daysToConversion, momentsCount, firstVisit, lastVisit, ship]`. `ship` is `[displayFulfillmentStatus, createdAt of the latest fulfilment or null, tracking company or "", tracking number or "", tracking url or ""]`. It feeds the Packing and tracking page.
- Write each visit as `[source, sourceType, utmSource, utmMedium, utmCampaign, utmContent, landingPath (no domain or query), referrerHost]`, or null.
- Set `ordersWindow` to `{ since: <ordersSince>, until: today, note }`. The merge works out the 60-day window itself.

### Traffic, devices, countries, products (ShopifyQL)

- `channels` and `referrers`: `FROM sessions SHOW sessions, sessions_with_cart_additions, sessions_that_reached_checkout, sessions_that_completed_checkout GROUP BY referrer_source` (then `referrer_name`), `SINCE -59d`. Rows are `[name, sessions, carts, checkouts, completed]`.
- `devices`: the same metrics `GROUP BY session_device_type SINCE -29d`.
- `countries`: `FROM sessions SHOW sessions, conversion_rate GROUP BY session_country SINCE -29d LIMIT 10`, written as `[country, sessions, cr]`.
- `products`: `FROM sales SHOW orders, gross_sales, net_sales GROUP BY product_title SINCE -89d ORDER BY net_sales DESC LIMIT 15`.
- `orderReferrer`: `FROM sales SHOW orders, total_sales GROUP BY order_referrer_source, order_referrer_name SINCE -59d`.

Also set `sessionsWindow` and `productsWindow` as date strings.

## 2. Meta (the ad account ID in `site/private/accounts.json` → `metaAdAccount`)

Use `ads_get_ad_entities` with `time_range` (not presets, which exclude today), `include_additional_context: false`, and a filter of `amount_spent GREATER_THAN 0`.

1. **Entities and the range window.** Fetch campaign, adset and ad levels over `range`.
   - Campaign fields: id, name, effective_status, objective, daily_budget.
   - Adset fields: campaign_id, daily_budget.
   - Ad fields: campaign_id, adset_id.
   - Plus the metrics below.
2. **Windows d7, d5, d4, d3.** Fetch the same three levels, metrics only.
3. **Daily.** Fetch `level: ad_account`, `time_increment: "1"`, `dailySince` → today, with fields amount_spent, impressions, link_click, omni_purchase, omni_purchase_values. Keep only days with spend.

4. **Breakdowns** over `range` at `level: ad_account`, each written into `meta.breakdowns`:
   - `["publisher_platform","platform_position"]` as `placement`.
   - `["age","gender"]` as `ageGender`.
   - `["impression_device"]` as `device`.
   - Fields: amount_spent, impressions, link_click, omni_landing_page_view (placement only), omni_add_to_cart, omni_purchase, omni_purchase_values.
5. **Meta's own analyses.** These are read-only and may be returned as `next_actions`.
   - `ads_get_opportunity_score` → `meta.opportunity = { score, recs: [[title, points, lift, url]] }`.
   - `ads_insights_industry_benchmark` → `meta.benchmark: [[adsetId, name, metric, vsBenchmark]]`.
   - Never call anything that changes the account.

Write each metric array in this order (null → 0):
`[amount_spent, impressions, reach, frequency, link_click, omni_purchase, omni_purchase_values, omni_add_to_cart, omni_initiated_checkout, omni_landing_page_view, 3_second_video_plays, video_thruplay_watched_actions]`

- `3_second_video_plays` doesn't exist at ad level, so write 0 there. Don't substitute `video_play_actions`; that counts video starts and would inflate hook rate.
- Leave out ads with no spend in a window. The loader fills them with zeros.

## 2b. Instagram posts (through the Meta connector)

Read-only, and optional: if either call fails, leave `instagram` out of the delta (the saved posts are reused) and carry on.

1. `ads_get_ig_accounts` for the ad account → take the first account's `id` and `username`.
2. `ads_get_ig_media` with that `ig_account_id`, `limit: 12`. First page only.

Write `instagram = { username, profile: "https://www.instagram.com/<username>/", posts: [...] }`. Each post is
`[permalink, media_type, media_product_type, timestamp (ISO), like_count, comments_count, caption (first 300 characters), media_url]`.
The `media_url` links expire after a few days; that's fine, the next pull replaces them.

## 2c. Blog (Shopify `graphql_query`)

Also optional, with the same fallback.

`{ shop { primaryDomain { url } } articles(first: 12, sortKey: PUBLISHED_AT, reverse: true) { nodes { title handle publishedAt isPublished summary image { url } blog { handle title } } } }`

Write `blog = { url: "<primaryDomain>/blogs/<handle of the first article's blog>", articles: [...] }`, published articles only. Each article is
`[title, "<primaryDomain>/blogs/<blog handle>/<handle>", publishedAt (YYYY-MM-DD), image url or null, summary (first 200 characters)]`.

## 3. Klaviyo

Use the `Placed Order` metric (id Sv9BWS) as the conversion metric, over the `last_365_days` timeframe.

- **`get_flow_report`**, grouped by flow. Write one row per flow from `flow_aggregation`: `[id, name, status, recipients, delivered, opens_unique, clicks_unique, conversions, conversion_value, unsubscribe_uniques, bounced, spam_complaints]`.
- **`get_campaign_report`**, filtered with `equals(send_channel,"email")`. Write `[name, sendDate YYYY-MM-DD, audience summary, recipients, delivered, opens_unique, clicks_unique, conversions, conversion_value, unsubscribe_rate]`. Add "(whole list)" to the audience when it's a full list rather than an engaged segment.

## 4. Check, then merge

Before merging, confirm that the Shopify gross and sessions totals of the rows you fetched match the connector's summary.

Set `pulledAt` in the delta to now (ISO, +10:00), then run:

`python3 server/store.py merge site/private/pull-tmp/delta.json`

It folds the delta into the saved history, then checks that:
- the sum of Meta daily spend over the range is within $1 of the campaign range spend;
- in each window, ad spend adds up to ad set spend, which adds up to campaign spend;
- Shopify sessions have a row for every fetched day.

If a check fails it prints why and saves nothing. Fix the delta and run it again; if you can't, stop and report. Never write `connector.json` or `store.json` by hand.

The dashboard picks the new file up on its next reload, because a new `pulledAt` replaces the old data.

## 5. Report

Tell the user in a few lines: the 30-day revenue, spend, MER and verdict; any new Villains or Heroes; and anything that changed since the last pull.

To compute these, run the engine with Node: import `fromConnector` and `computeAll`, as `tests/engine.test.js` does. If `node` isn't on PATH, use the Playwright copy: `~/.var/app/com.vscodium.codium/data/python/lib/python3.13/site-packages/playwright/driver/node` on the host, or `/var/data/python/lib/python3.13/site-packages/playwright/driver/node` inside the VSCodium sandbox.

## Encoding conventions

Match the existing file:
- Visit `landingPath`: path only. Any `/checkouts/...` or `shop.app/checkout/...` page becomes `/checkouts`; `account.serenityartnhome.com/orders` becomes `/orders`. `referrerHost` is the host of `referrerUrl` (e.g. `www.google.com`), or null.
- Empty ShopifyQL group names (`""`) become `"(none)"`. Sum the `""` and `other` device rows into `other`.
- `meta.breakdowns.device` labels: `iPhone`, `Android phone`, `iPad`, `Desktop`, `Android tablet`, `Other`.
- Benchmark `vsBenchmark` is a fraction (+45.23% → 0.4523); "in line with peers" → 0.
- Meta fields that come back null → 0. Shopify money strings → numbers.

## Unattended runs

`launch.sh` starts `server/pull.py`, which runs this skill with `claude -p` and only read-only tools allowed. In that mode: ask nothing, keep working files in `site/private/pull-tmp/` (delete it at the end), stop when the step 4 merge keeps failing, and end with a one-line summary.
