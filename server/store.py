#!/usr/bin/env python3
"""Keep everything a pull has fetched, so the next pull only asks for what is new.

site/private/store.json is the saved history: daily Shopify and Meta rows, orders,
Instagram posts and blog articles, kept for good, plus the latest copy of every other
section. A pull writes a small delta file with the recent rows; `merge` folds it into
the store, checks the totals and rewrites site/private/connector.json for the dashboard.

Usage:
  python3 server/store.py plan [--full]   what the next pull has to fetch, as JSON
  python3 server/store.py merge <delta>   fold a delta into the store and rewrite connector.json
  python3 server/store.py info            what is saved
"""
import json
import os
import sys
from datetime import date, datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # the project folder
PRIVATE = os.path.join(ROOT, "site", "private")
STORE = os.path.join(PRIVATE, "store.json")
CONNECTOR = os.path.join(PRIVATE, "connector.json")

BRISBANE = timezone(timedelta(hours=10))   # no daylight saving
DAILY_DAYS = 90        # days of daily rows the dashboard reads
ORDER_DAYS = 60        # Shopify only shows 60 days of orders
DAILY_OVERLAP = 7      # re-fetch a week: Meta keeps crediting purchases for 7 days
ORDER_OVERLAP = 14     # re-fetch two weeks of orders, to catch cancellations
MAX_GAP = 60           # older than this and the pull starts again from scratch

# Sections that move slowly: fetched on the first pull of a day, reused for the rest of it
SLOW = {
    "klaviyo": ("", ["klaviyo"]),
    "blog": ("", ["blog"]),
    "shopify.traffic": ("shopify", ["channels", "referrers", "devices", "countries", "orderReferrer", "sessionsWindow"]),
    "shopify.products": ("shopify", ["products", "productsWindow"]),
    "meta.breakdowns": ("meta", ["breakdowns"]),
    "meta.opportunity": ("meta", ["opportunity"]),
    "meta.benchmark": ("meta", ["benchmark"]),
}
SERIES = {"shopify": ["sales", "sessions", "orders", "ordersWindow"], "meta": ["daily"]}


def day(d, n=0):
    return (date.fromisoformat(d) + timedelta(days=n)).isoformat()


def brisbane_today():
    return datetime.now(BRISBANE).date().isoformat()


def read(path):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def write(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)


def empty_store():
    return {"version": 1, "today": None, "pulledAt": None, "fetched": {}, "sales": {}, "sessions": {}, "metaDaily": {},
            "orders": {}, "instagramPosts": {}, "blogArticles": {}, "latest": {"shopify": {}, "meta": {}}}


def order_day(created_at):
    """The Brisbane date of an order's createdAt (Shopify gives UTC, e.g. 2026-09-28T22:00:00Z)."""
    try:
        return datetime.fromisoformat(created_at.replace("Z", "+00:00")).astimezone(BRISBANE).date().isoformat()
    except (AttributeError, ValueError):
        return str(created_at)[:10]


def windows_of(delta):
    """The days a delta covers. Taken from its 'fetched' note, or failing that from its own
    rows, so a delta that forgot the note can only replace the days it actually brought."""
    since = delta.get("fetched") or {}
    s, m = delta.get("shopify") or {}, delta.get("meta") or {}
    firsts = [rows[0][0] for rows in (s.get("sales"), s.get("sessions"), m.get("daily")) if rows]
    order_days = [order_day(r[1]) for r in s.get("orders") or []]
    return {"dailySince": since.get("dailySince") or (min(firsts) if firsts else None),
            "ordersSince": since.get("ordersSince") or (s.get("ordersWindow") or {}).get("since") or (min(order_days) if order_days else None)}


def fold(store, delta, since=None):
    """Fold a delta (connector.json shape, recent rows only) into the store."""
    today = delta["today"]
    since = since or windows_of(delta)
    daily_since = since.get("dailySince") or today
    orders_since = since.get("ordersSince")
    s, m = delta.get("shopify") or {}, delta.get("meta") or {}

    # Rows inside the fetched window are replaced, so a day that changed or an order that
    # was cancelled doesn't linger. Rows before it are kept as they were.
    for key, rows in (("sales", s.get("sales")), ("sessions", s.get("sessions")), ("metaDaily", m.get("daily"))):
        if rows is None:
            continue
        kept = {d: r for d, r in store[key].items() if d < daily_since}
        store[key] = {**kept, **{r[0]: r for r in rows}}
    if s.get("orders") is not None and orders_since:
        kept = {n: r for n, r in store["orders"].items() if order_day(r[1]) < orders_since}
        store["orders"] = {**kept, **{r[0]: r for r in s["orders"]}}

    latest = store["latest"]
    for group, src in (("shopify", s), ("meta", m)):
        for key, value in src.items():
            if key not in SERIES[group]:
                latest.setdefault(group, {})[key] = value
    if s.get("ordersWindow"):
        latest["shopify"]["ordersNote"] = s["ordersWindow"].get("note", "")
    for key in ("instagram", "blog", "klaviyo"):
        if delta.get(key):
            latest[key] = delta[key]
    for post in (delta.get("instagram") or {}).get("posts") or []:
        store["instagramPosts"][post[0]] = post
    for art in (delta.get("blog") or {}).get("articles") or []:
        store["blogArticles"][art[1]] = art

    for name, (group, keys) in SLOW.items():
        src = delta.get(group) or {} if group else delta
        if any(src.get(k) for k in keys):
            store["fetched"][name] = today
    store["today"] = today
    store["pulledAt"] = delta.get("pulledAt") or datetime.now(BRISBANE).isoformat(timespec="seconds")
    return store


def snapshot(store):
    """The connector.json the dashboard reads: the last 90 days from the store plus the latest sections."""
    today = store["today"]
    first = day(today, -(DAILY_DAYS - 1))
    dates = [day(first, i) for i in range(DAILY_DAYS)]
    latest = store["latest"]
    shopify = dict(latest.get("shopify") or {})
    note = shopify.pop("ordersNote", "")
    orders_since = day(today, -(ORDER_DAYS - 1))
    shopify.update({
        "sales": [store["sales"].get(d) or [d, 0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0, 0] for d in dates],
        "sessions": [store["sessions"][d] for d in dates if d in store["sessions"]],
        "ordersWindow": {"since": orders_since, "until": today, "note": note},
        "orders": sorted((r for r in store["orders"].values() if order_day(r[1]) >= orders_since), key=lambda r: r[1]),
    })
    meta = dict(latest.get("meta") or {})
    meta["daily"] = [store["metaDaily"][d] for d in dates if d in store["metaDaily"]]
    out = {"pulledAt": store["pulledAt"], "today": today, "shopify": shopify, "meta": meta}
    for key in ("instagram", "blog", "klaviyo"):
        if latest.get(key):
            out[key] = latest[key]
    saved = sorted(store["sales"])
    out["saved"] = {"since": saved[0] if saved else None, "days": len(saved), "orders": len(store["orders"])}
    return out


def coverage(delta, since):
    """Shopify returns a row for every day, zeros included, so a gap means a failed call."""
    s, today, first = delta.get("shopify") or {}, delta["today"], since.get("dailySince")
    if not first:
        return []
    want = [day(first, i) for i in range((date.fromisoformat(today) - date.fromisoformat(first)).days + 1)]
    problems = []
    for key in ("sales", "sessions"):
        have = {r[0] for r in s.get(key) or []}
        missing = [d for d in want if d not in have]
        if missing:
            problems.append(f"Shopify {key} in the delta are missing {len(missing)} day(s) from {missing[0]}.")
    return problems


def check(snap, daily_since=None):
    """Totals that must agree before the dashboard gets the new file. Returns a list of problems."""
    problems = []
    today, meta, shopify = snap["today"], snap.get("meta") or {}, snap.get("shopify") or {}
    sessions = {r[0] for r in shopify.get("sessions") or []}
    if today not in sessions:
        problems.append(f"Shopify sessions have no row for today ({today}).")
    if daily_since:
        missing = [d for d in (day(daily_since, i) for i in range((date.fromisoformat(today) - date.fromisoformat(daily_since)).days + 1)) if d not in sessions]
        if missing:
            problems.append(f"Shopify sessions are missing {len(missing)} day(s) from {missing[0]}.")

    windows, insights = meta.get("windows") or {}, meta.get("insights") or {}
    def spend(key, level):
        return sum((row or [0])[0] for row in ((insights.get(key) or {}).get(level) or {}).values())
    rng = windows.get("range")
    if rng and insights.get("range"):
        if rng.get("until") != today:
            problems.append(f"Meta range ends {rng.get('until')}, not today ({today}).")
        daily = sum(r[1] for r in meta.get("daily") or [] if rng["since"] <= r[0] <= rng["until"])
        camp = spend("range", "campaign")
        if abs(daily - camp) > 1:
            problems.append(f"Meta daily spend over the range (${daily:.2f}) is not within $1 of campaign spend (${camp:.2f}).")
    for key in insights:
        camp, adset, ad = spend(key, "campaign"), spend(key, "adset"), spend(key, "ad")
        if abs(camp - adset) > 0.5 or abs(adset - ad) > 0.5:
            problems.append(f"Meta {key}: campaign ${camp:.2f}, ad set ${adset:.2f} and ad ${ad:.2f} spend do not add up.")
    return problems


def load_store():
    """The saved store, or one seeded from an existing connector.json, or None."""
    store = read(STORE)
    if store:
        return store
    old = read(CONNECTOR)
    if not old or not old.get("today"):
        return None
    store = fold(empty_store(), old)
    for name, (group, keys) in SLOW.items():      # sections already there count as fetched that day
        src = old.get(group) or {} if group else old
        if any(src.get(k) for k in keys):
            store["fetched"][name] = old["today"]
    return store


def plan(full=False, today=None):
    today = today or brisbane_today()
    full_since = {"mode": "full", "today": today, "dailySince": day(today, -(DAILY_DAYS - 1)),
                  "ordersSince": day(today, -(ORDER_DAYS - 1)), "skip": [], "delta": "site/private/pull-tmp/delta.json"}
    store = None if full else load_store()
    if not store or not store.get("today"):
        return full_since
    last = store["today"]
    gap = (date.fromisoformat(today) - date.fromisoformat(last)).days
    saved = sorted(store["sales"])
    if gap < 0 or gap > MAX_GAP or not saved or saved[0] > full_since["dailySince"]:
        return full_since      # the saved history doesn't reach back far enough to build on
    return {**full_since, "mode": "recent", "lastPull": store.get("pulledAt"),
            "dailySince": max(day(last, -DAILY_OVERLAP), full_since["dailySince"]),
            "ordersSince": max(day(last, -ORDER_OVERLAP), full_since["ordersSince"]),
            "skip": sorted(name for name in SLOW if store["fetched"].get(name) == today)}


def merge(path):
    delta = read(path)
    if not delta or not delta.get("today"):
        sys.exit(f"{path} is not a delta: it needs at least a 'today' date.")
    since = windows_of(delta)
    problems = coverage(delta, since)
    store = fold(load_store() or empty_store(), delta, since)
    snap = snapshot(store)
    problems += check(snap, since.get("dailySince"))
    if problems:
        print("Not saved. connector.json and the store are unchanged.")
        for p in problems:
            print(" -", p)
        sys.exit(1)
    os.makedirs(PRIVATE, exist_ok=True)
    write(STORE, store)
    write(CONNECTOR, snap)
    print(f"Saved. {info_line(store)}")


def info_line(store):
    saved = sorted(store["sales"])
    return (f"History: {len(saved)} days of sales ({saved[0]} to {saved[-1]}), {len(store['metaDaily'])} days of Meta spend, "
            f"{len(store['orders'])} orders, {len(store['instagramPosts'])} Instagram posts. Last pull {store['pulledAt']}.") if saved else "Nothing saved yet."


if __name__ == "__main__":
    args = sys.argv[1:]
    if args[:1] == ["plan"]:
        print(json.dumps(plan(full="--full" in args), indent=2))
    elif args[:1] == ["merge"] and len(args) == 2:
        merge(args[1])
    elif args[:1] == ["info"]:
        s = load_store()
        print(info_line(s) if s else "Nothing saved yet.")
    else:
        sys.exit(__doc__)
