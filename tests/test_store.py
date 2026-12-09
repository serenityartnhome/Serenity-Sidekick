"""store.py: the saved history and the merge of a recent-only pull. Run: python3 -m unittest discover tests"""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "server"))
import store  # noqa: E402

M = [0] * 11   # the metric columns after spend


def full(today="2026-03-31", spend=10.0):
    first = store.day(today, -89)
    dates = [store.day(first, i) for i in range(90)]
    rng = {"since": store.day(today, -29), "until": today}
    total = spend * 30
    return {
        "pulledAt": today + "T09:00:00+10:00", "today": today,
        "shopify": {"sales": [[d, 1, 100.0, 0.0, 0.0, 100.0, 0.0, 0.0, 100.0, 1, 0] for d in dates],
                    "sessions": [[d, 50] for d in dates],
                    "ordersWindow": {"since": store.day(today, -59), "until": today, "note": "60 days"},
                    "orders": [["#1", store.day(today, -40) + "T01:00:00Z", 100.0, 1, 0, 1, None, None],
                               ["#2", store.day(today, -3) + "T01:00:00Z", 80.0, 1, 0, 1, None, None]],
                    "products": [["Bracelet", 3, 300.0, 280.0]], "productsWindow": "90 days"},
        "meta": {"campaigns": [{"id": "c"}], "adsets": [{"id": "s", "campaignId": "c"}], "ads": [{"id": "a", "campaignId": "c", "adsetId": "s"}],
                 "windows": {"range": rng},
                 "insights": {"range": {"campaign": {"c": [total] + M}, "adset": {"s": [total] + M}, "ad": {"a": [total] + M}}},
                 "daily": [[d, spend, 100, 5, 0, 0.0] for d in dates]},
        "klaviyo": {"period": "last_365_days", "flows": [["f", "Welcome"]], "campaigns": []},
        "instagram": {"username": "x", "profile": "p", "posts": [["https://ig/1", "IMAGE"]]},
    }


def recent(base, today, since, spend=10.0):
    """What a recent-only pull writes: daily rows from `since`, the moving windows, no slow sections."""
    n = (store.date.fromisoformat(today) - store.date.fromisoformat(since)).days + 1
    dates = [store.day(since, i) for i in range(n)]
    total = spend * 30
    return {
        "pulledAt": today + "T15:00:00+10:00", "today": today, "fetched": {"dailySince": since, "ordersSince": store.day(since, -7)},
        "shopify": {"sales": [[d, 2, 200.0, 0.0, 0.0, 200.0, 0.0, 0.0, 200.0, 2, 0] for d in dates], "sessions": [[d, 70] for d in dates],
                    "orders": [["#3", today + "T00:30:00Z", 60.0, 1, 0, 1, None, None]]},
        "meta": {**{k: base["meta"][k] for k in ("campaigns", "adsets", "ads")},
                 "windows": {"range": {"since": store.day(today, -29), "until": today}},
                 "insights": {"range": {"campaign": {"c": [total] + M}, "adset": {"s": [total] + M}, "ad": {"a": [total] + M}}},
                 "daily": [[d, spend, 100, 5, 0, 0.0] for d in dates]},
        "instagram": {"username": "x", "profile": "p", "posts": [["https://ig/2", "REEL"]]},
    }


class StoreTest(unittest.TestCase):
    def test_full_pull_round_trips(self):
        base = full()
        snap = store.snapshot(store.fold(store.empty_store(), base))
        self.assertEqual(snap.pop("saved"), {"since": "2026-01-01", "days": 90, "orders": 2})
        self.assertEqual(snap, base)
        self.assertEqual(store.check(snap), [])

    def test_recent_pull_keeps_old_rows_and_slow_sections(self):
        base = full()
        s = store.fold(store.empty_store(), base)
        d = recent(base, "2026-04-02", "2026-03-24")
        snap = store.snapshot(store.fold(s, d, d["fetched"]))
        self.assertEqual(store.check(snap, "2026-03-24"), [])
        sales = {r[0]: r for r in snap["shopify"]["sales"]}
        self.assertEqual(len(sales), 90)
        self.assertEqual(sales["2026-03-23"][2], 100.0)            # before the fetched window: kept
        self.assertEqual(sales["2026-03-24"][2], 200.0)            # inside it: replaced
        self.assertEqual(min(sales), "2026-01-03")                 # the window moved two days on
        self.assertEqual(snap["klaviyo"], base["klaviyo"])         # not fetched this time, reused
        self.assertEqual(snap["shopify"]["products"], base["shopify"]["products"])
        self.assertEqual(snap["instagram"]["posts"], d["instagram"]["posts"])
        self.assertEqual(len(s["instagramPosts"]), 2)              # older posts stay in the store
        self.assertEqual(len(s["sales"]), 92)                      # so do days that left the 90-day window
        self.assertEqual(snap["saved"]["days"], 92)

    def test_cancelled_order_in_the_window_is_dropped(self):
        base = full()
        s = store.fold(store.empty_store(), base)
        d = recent(base, "2026-04-02", "2026-03-24")               # orders re-fetched from 17 Mar: #2 is gone
        names = [o[0] for o in store.snapshot(store.fold(s, d, d["fetched"]))["shopify"]["orders"]]
        self.assertEqual(names, ["#1", "#3"])

    def test_bad_totals_are_reported(self):
        base = full()
        s = store.fold(store.empty_store(), base)
        d = recent(base, "2026-04-02", "2026-03-24")
        d["meta"]["insights"]["range"]["ad"]["a"][0] = 5.0
        d["shopify"]["sessions"].pop()
        problems = store.check(store.snapshot(store.fold(s, d, d["fetched"])), "2026-03-24")
        self.assertEqual(len(problems), 3)

    def test_delta_without_fetched_note_only_replaces_its_own_days(self):
        base = full()
        s = store.fold(store.empty_store(), base)
        d = recent(base, "2026-04-02", "2026-03-24")
        d.pop("fetched")
        since = store.windows_of(d)
        self.assertEqual(since["dailySince"], "2026-03-24")
        snap = store.snapshot(store.fold(s, d, since))
        sales = {r[0]: r for r in snap["shopify"]["sales"]}
        self.assertEqual(sales["2026-03-23"][2], 100.0)            # untouched, not zeroed

    def test_empty_sales_in_delta_is_refused(self):
        base = full()
        d = recent(base, "2026-04-02", "2026-03-24")
        d["shopify"]["sales"] = []
        self.assertEqual(len(store.coverage(d, d["fetched"])), 1)

    def test_orders_use_the_brisbane_date(self):
        self.assertEqual(store.order_day("2026-09-28T22:00:00Z"), "2026-09-29")
        self.assertEqual(store.order_day("2026-09-28T13:00:00Z"), "2026-09-28")

    def test_plan(self):
        real = store.load_store
        try:
            store.load_store = lambda: None
            self.assertEqual(store.plan(today="2026-04-02")["mode"], "full")
            s = store.fold(store.empty_store(), full())
            s["fetched"] = {"klaviyo": "2026-03-31", "blog": "2026-03-30"}
            store.load_store = lambda: s
            same_day = store.plan(today="2026-03-31")
            self.assertEqual((same_day["mode"], same_day["dailySince"], same_day["ordersSince"], same_day["skip"]),
                             ("recent", "2026-03-24", "2026-03-17", ["klaviyo"]))
            self.assertEqual(store.plan(today="2026-04-02")["skip"], [])
            self.assertEqual(store.plan(today="2026-07-01")["mode"], "full")     # too long ago
            self.assertEqual(store.plan(full=True, today="2026-03-31")["mode"], "full")
        finally:
            store.load_store = real


if __name__ == "__main__":
    unittest.main()
