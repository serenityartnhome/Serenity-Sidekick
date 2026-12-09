"""Run: python3 -m unittest tests.test_serve   (what the local server saves to disk)"""
import json
import pathlib
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent / "server"))
import serve  # noqa: E402


class Saves(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        root = pathlib.Path(self.dir.name)
        self.old = (serve.PLAN, serve.TEAM_PLAN, serve.CONNECTOR, serve.STORE, serve.STATUS)
        serve.PLAN = root / "private" / "plan.json"
        serve.TEAM_PLAN = root / "data" / "team-plan.json"
        serve.CONNECTOR = root / "private" / "connector.json"
        serve.STORE = root / "private" / "store.json"
        serve.STATUS = root / "private" / "pull-status.json"

    def tearDown(self):
        serve.PLAN, serve.TEAM_PLAN, serve.CONNECTOR, serve.STORE, serve.STATUS = self.old
        self.dir.cleanup()

    def test_plan_is_saved_twice_and_the_tracked_copy_leaves_out_who_is_signed_in(self):
        raw = json.dumps({"savedAt": "2026-12-09T00:00:00Z", "me": "Ana", "tables": {"tasks": [{"title": "Café"}]}}).encode()
        self.assertEqual(serve.save_plan(raw), {"ok": True})
        self.assertEqual(json.loads(serve.PLAN.read_text())["me"], "Ana")
        shared = json.loads(serve.TEAM_PLAN.read_text(encoding="utf-8"))
        self.assertNotIn("me", shared)
        self.assertEqual(shared["tables"]["tasks"][0]["title"], "Café")

    def test_plan_rejects_anything_that_is_not_a_plan(self):
        self.assertEqual(serve.save_plan(b"not json"), {"ok": False})
        self.assertEqual(serve.save_plan(b'{"tables": []}'), {"ok": False})
        self.assertFalse(serve.PLAN.exists())

    def pull(self, at, store=None):
        return json.dumps({"connector": {"pulledAt": at, "shopify": {}}, "store": store}).encode()

    def test_a_shared_pull_is_saved_with_its_history(self):
        self.assertEqual(serve.save_shared_pull(self.pull("2026-12-09T10:00:00+10:00", {"days": {}})), {"ok": True})
        self.assertEqual(json.loads(serve.CONNECTOR.read_text())["pulledAt"], "2026-12-09T10:00:00+10:00")
        self.assertEqual(json.loads(serve.STORE.read_text()), {"days": {}})

    def test_an_older_or_equal_shared_pull_never_replaces_this_computers(self):
        serve.save_shared_pull(self.pull("2026-12-09T10:00:00+10:00"))
        # The same moment written in UTC, and an earlier one
        for at in ("2026-12-09T00:00:00Z", "2026-12-08T23:00:00+00:00"):
            self.assertEqual(serve.save_shared_pull(self.pull(at)), {"ok": True, "kept": True})
        self.assertEqual(json.loads(serve.CONNECTOR.read_text())["pulledAt"], "2026-12-09T10:00:00+10:00")

    def test_a_shared_pull_waits_while_a_pull_is_running_here(self):
        serve.STATUS.parent.mkdir(parents=True)
        serve.STATUS.write_text(json.dumps({"running": True}))
        self.assertFalse(serve.save_shared_pull(self.pull("2026-12-09T10:00:00+10:00"))["ok"])
        self.assertFalse(serve.CONNECTOR.exists())

    def test_a_shared_pull_must_look_like_one(self):
        for raw in (b"x", b"[]", b'{"connector": {"pulledAt": "2026-12-09T10:00:00Z"}}', b'{"connector": {"shopify": {}}}'):
            self.assertEqual(serve.save_shared_pull(raw), {"ok": False})


if __name__ == "__main__":
    unittest.main()
