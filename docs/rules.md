# How the dashboard decides

The rules come from three sources:
- **Ecommerce Equation Liftoff:** The Profit Evaluation, Calculating MER, The Calibrate Session, Module 5 notes.
- **The Meta Ads Refresh System (2026).**
- **The Meta Optimisation Calculator** (Ecommerce Equation members area): Marvel Math lines and matrices.
- **Serenity Art & Home Financial Model:** cost assumptions.

Every number below is a default in `site/js/core/config.js`. Costs and targets are editable in the app.

## Definitions

| Term | Formula |
|---|---|
| Revenue | Shopify total sales (net sales + shipping + tax collected) |
| MER (marketing expense ratio) | marketing spend ÷ revenue. Lower is better. ROAS = 1 ÷ MER |
| CPC | Meta spend ÷ link clicks |
| RPC (revenue per click) | revenue ÷ link clicks = CR × AOV |
| RPV (revenue per visit) | revenue ÷ store sessions |
| CPP (cost per purchase) | spend ÷ Meta-attributed purchases |
| Ideal MER | 100% − (VC% + GST% + ideal profit %), ideal profit 10–20% (default 15%) |
| Ideal CPP | AOV × ideal MER (or the override on the Costs tab) |
| Contribution per order | AOV − variable costs per order − tax per order |
| Break-even MER / ROAS | contribution ÷ AOV, and its inverse |

## Clarity: check the equation

**Ideal MER** = 100% − (VC% + GST% + ideal profit %).
- VC% and GST% are the period's actual shares of Shopify revenue. With no sales loaded they're estimated from the cost settings at the target AOV.
- Ideal profit is 15% by default. The 10–20% ideal profit range sets the MER band: the **ceiling** is the ideal MER at 10% profit, the **floor** at 20%.
- Example: VC 37% and GST 0% give an ideal MER of 48%, with a band of 43–53%.
- Override it on the Costs tab if needed.

**Check the equation** (Refresh System 6.1.3, Check Daily Equation) compares two MERs with your benchmark:
- **3-day rolling MER:** spend ÷ revenue over the three complete days up to yesterday. Today's partial day is left out.
- **Month-to-date MER:** from the 1st of the month.
- **Benchmark:** your MER ceiling, which is the ideal MER at the lowest acceptable profit.

| | Month to date within | Month to date above |
|---|---|---|
| **3-day within** | **1. Scale:** +20% a day, light optimisation, no evaluation | **2. Scale gently:** +10–20% a day, light to regular optimisation, evaluate the month |
| **3-day above** | **3. Hold spend:** maintain, regular optimisation, evaluate the recent days | **4. Scale down:** about −20% a day, regular to aggressive optimisation, evaluate recent and month to date |

Budget moves follow the scenario: winners +20% (1), winners +10% (2), winners +20% funded by losers (3), losers −20% (4).

**Daily Equation** (Liftoff 1.3.3, the Daily Clarity app):
- One row per day: revenue, orders, AOV, sessions, conversion rate, ad spend, MER, 3-day MER, variable costs and profit. Profit is green or red.
- The monthly view uses daily data where it covers the whole month, and the financial model's Historicals before that.

The Profit Evaluation stack splits revenue into variable costs, marketing, GST and profit:

| Line | Benchmark (% of revenue) |
|---|---|
| Variable costs | 30–50% (product < 40%, shipping < 15%, packaging < 10%) |
| Marketing (MER) | your ideal MER band (Liftoff's general range is 20–45%) |
| GST | 10% (hidden when no tax is collected and GST is set to 0%) |
| Profit before overheads | 10–20% |

## Ads → Sales: why is MER where it is?

MER = CPC ÷ RPC. The tab shows the CPC that would hit target MER at today's RPC, and the RPC that would hit it at today's CPC.

| Signal | Fix (Conversion Efficiency Matrix) |
|---|---|
| Link CTR < 0.5% | change creative, messaging, offer |
| CPM > $35 | change audience, structure, exclusions |
| Store RPV below target, low CR, AOV fine | change destination URL, website, offer, nurture, product |
| Store RPV below target, CR fine, low AOV | add upsells, cross-sells, bundles, gift with purchase |
| Both low | change the offer and product |
| MER high but nothing flagged | likely temporary (stock-outs, competitor sales) or spend on campaigns with no purchases |

**Does more spend bring more sales?**
- Fits revenue against spend: monthly history from the financial model if imported, otherwise 7-day rolling totals.
- The slope is the revenue that comes with each extra $1 of spend, compared with break-even ROAS.
- This is a correlation. A deliberate spend test gives a cleaner answer.

## Attribution model (Conversion tab)

Shopify keeps a customer journey for each order: its first and last visit, with source, UTM tags, referrer and landing page, plus days to convert and the number of visits.

**Channels.** Each visit is sorted into one channel. The first rule that matches wins:

| Channel | Rule |
|---|---|
| Meta ads | utm_medium paid/cpc with a Facebook/Instagram (or blank) source, or a numeric Meta campaign id in utm_campaign |
| Google ads | utm_medium cpc/paid with a Google or Bing source |
| Email | utm_medium email, or a Klaviyo source |
| AI assistants | ChatGPT, Perplexity, Gemini, Copilot, Claude |
| Organic search | Shopify source type SEO, or a search engine referrer |
| Social (organic / untagged) | utm_medium social, or a Facebook/Instagram/TikTok/Pinterest/Reddit referrer without paid tags |
| Direct | direct, unknown source with no tags, Shopify admin |
| No journey | orders from other sales channels (no visits recorded) |

**Models:**

| Model | Credit |
|---|---|
| Last non-direct click (default) | the last visit, unless it was direct; then the first visit |
| First click | the first visit |
| Last click | the last visit (close to Shopify's referrer report) |
| Linear | half to the first visit, half to the last |

**Meta revenue by model** compares Meta's own count over the same days with each model, so ROAS can be read against break-even.
- Meta's count includes view-through and cross-device sales that journeys can't see.
- Last click undercounts Meta, because most buyers come back directly.

**Limits:**
- Shopify shows the last 60 days of orders without the `read_all_orders` permission.
- $0 and cancelled orders are left out.
- Ad clicks without UTM tags show up as social.

## Insights (Clarity tab)

Rules in `site/js/core/insights.js` turn the data into ranked findings:
- attribution gaps
- organic vs paid
- journey length
- traffic quality, with bot signs: checkouts without carts, session spikes with no sales
- device and country conversion
- placement, age/gender and device performance
- Meta's opportunity score and benchmarks
- product concentration and heavy discounts
- new vs returning customers
- email

Each rule only runs when its data exists.

## Campaigns

| Rule | Value |
|---|---|
| Funnel stage | from `TOF` / `TOM` / `MOF` / `BOF` in the campaign name, or keyword fallback (prospecting/broad → TOF, retargeting/catalogue → MOF), or a manual override |
| Funnel spend split | TOF 30–50%, TOM 30–40%, MOF 20–30%. Without a TOM campaign (small budgets): ~70 TOF / 30 MOF |
| Acting like (frequency window) | under 2 TOF · under 3 TOM · under 5 MOF · 5+ BOF. Shown for campaigns and ad sets. Only valid after 7+ days live |
| Unassigned campaigns | judged by the stage their frequency suggests |
| Assessment | *Could be a star*: good CPP, frequency at or under the stage's low line. *Looking good*: good/mid CPP, not acting deeper than its stage. *Needs rehab*: bad CPP or acting deeper than its stage |
| Validation notes | TOF acting deeper → rename / colder creative / harshen exclusions 14D → 30D. TOM acting MOF → rename. TOM acting TOF → rename. MOF acting BOF → refresh or widen inclusions |
| Budget moves | max ±20% per campaign per day. Scenario 1: winners +20%. Scenario 2: winners +10%. Scenario 3: winners +20% funded by losers in the same funnel section. Scenario 4: losers −20% |

## Ads: Marvel Math

From the Meta Optimisation Calculator. Each ad is judged on **performance** (CPP, or ROAS) and **frequency**, using its campaign's funnel stage.

**Performance lines** (multiples of ideal CPP):

| Stage | Good CPP ≤ | Bad CPP ≥ | Frequency low ≤ | Frequency high ≥ |
|---|---|---|---|---|
| TOF | 2 × | 4 × | 1.4 | 1.8 |
| TOM | 1.5 × | 3 × | 1.8 | 2.0 |
| MOF | 1 × | 2 × | 2.0 | 2.4 |
| BOF | 0.75 × | 1.5 × | 2.4 | 3.0 |

- In between the lines is *mid*.
- **ROAS mode** (Settings): good ROAS ≥ 1 ÷ (ideal MER × good multiple), bad ROAS ≤ 1 ÷ (ideal MER × bad multiple). Uses Meta-attributed ROAS.

**Matrices** (frequency × performance):

| TOF / TOM | Good | Mid | Bad |
|---|---|---|---|
| **Low freq** | Hero | Sidekick | Civilian |
| **Mid freq** | Sidekick | Civilian | Villain |
| **High freq** | Civilian | Villain | Villain |

| MOF / BOF | Good | Mid | Bad |
|---|---|---|---|
| **Low freq** | Hero | Sidekick | Villain |
| **Mid freq** | Hero | Civilian | Villain |
| **High freq** | Sidekick | Civilian | Civilian |

| Class | Action |
|---|---|
| Hero | Scale spend towards these ads |
| Sidekick | Keep active, support Heroes |
| Civilian | Monitor closely |
| Villain | Turn off |

- **No purchases yet:** Civilian, as in the calculator. Dashboard addition: once spend passes the bad CPP line with no purchase, the CPP can only be worse, so it counts as bad.
- **No spend or no frequency in the window:** not classified (the calculator excludes these).
- **✱ Baby:** with regular conversion, a Hero or Sidekick with 2 or fewer conversions isn't cemented yet.
- **SuperHero (Refresh System):** a Hero whose reach is ≥ 1.5 × the median reach of ads in its campaign.

**Windows** (including today):

| Conversion | CPP | Frequency | Sale: CPP | Sale: frequency |
|---|---|---|---|---|
| Regular | 4 days | 7 days | 3 days | 5 days |
| Long (default for Serenity) | 7 days | 7 days | 5 days | 5 days |

**Refresh check (per campaign):**
- Top up when there are **no heroes and under 30% of the batch remains**, or fewer healthy ads than the daily budget supports.
- Ads per daily budget: ≤ $50 → 4–5, ≤ $100 → 4–8, ≤ $500 → 8–12, more → 12–15.

## Creative

- Ad names are split by the naming convention. Spend, purchases, clicks and video views are summed per value of each field.
- **Best / worst** = lowest / highest CPP among values with at least one ideal CPP of spend.
- **Next batch brief** = the best value of each field.

**Creative notes per ad (rules of thumb):**

| Note | Trigger |
|---|---|
| Weak hook | 3-second views ÷ impressions < 25% |
| Viewers drop | ThruPlays ÷ 3-second views < 10% (with a good hook) |
| Low click intent | link CTR < 1% (over 1,000 impressions) |
| Clicks not converting | CTR ≥ 1%, > 40 clicks, purchase rate < 0.5% |
| Checkout friction | > 4 adds to cart, < 15% become purchases |
| Fatigue | frequency above the funnel's bad threshold |

## Action plan

| Priority | Includes |
|---|---|
| **P1, today** | Check the equation scenario, villains to turn off, budget moves, campaigns needing new ads |
| **P2, this week** | the Ecommerce Evaluation (scenarios 2–4), funnel split out of range, campaign validation notes, conversion problems |
| **P3, next batch** | variable cost lines over benchmark, creative brief, ads not following the naming convention |

The experiment log follows the Liftoff Calibrate Session: metric → data vs benchmark → insight → hypothesis (if / then) → action and duration → how I'll know → result → next step.

## Limits

- **Attribution.** Meta-attributed revenue is Meta's own count (default 7-day click, 1-day view). Shopify revenue also includes email, organic and repeat orders. MER and profit use Shopify.
- **Meta CSV mode** only has the windows you export (e.g. 4 and 7 days). Frequency summed from rows (ad set and campaign totals, or a *Day* breakdown) is approximate and shown with ≈; the summary row gives an exact figure for a single ad set. Use the API for every window.
- **CPP uses Meta-attributed purchases.** Meta under-counts sales the ads influenced, so CPP-based calls are stricter than blended MER.
- **Low spend per ad.** At a few dollars per ad per day, most ads get 0–1 purchases in a 4–7 day window, so many show as Civilian or ✱ baby. Fewer ads per ad set gives each one enough spend to be judged.
