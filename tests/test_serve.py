"""Run: python3 -m unittest tests.test_serve   (what the local server saves to disk)"""
import json
import pathlib
import sys
import tempfile
import unittest
import unittest.mock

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

    def test_an_inspo_category_is_kept_only_if_the_library_knows_it(self):
        folder = pathlib.Path(self.dir.name) / "inspo"
        folder.mkdir()
        (folder / "library.json").write_text('[{"code": "abc"}]')
        (folder / "options.json").write_text('{"use": ["Post inspiration"]}')
        (folder / "build_page.py").write_text("")
        with unittest.mock.patch.object(serve, "INSPO", folder):
            self.assertFalse(serve.inspo_edit({"code": "nope", "key": "use", "value": "Post inspiration"})["ok"])
            self.assertFalse(serve.inspo_edit({"code": "abc", "key": "use", "value": "<b>"})["ok"])
            self.assertFalse((folder / "edits.json").exists())
            self.assertTrue(serve.inspo_edit({"code": "abc", "key": "use", "value": "Post inspiration"})["ok"])
        self.assertEqual(json.loads((folder / "edits.json").read_text()), {"abc": {"use": "Post inspiration"}})

    def drafts(self):
        folder = pathlib.Path(self.dir.name) / "inspo"
        (folder / "batch" / "drafts" / "one").mkdir(parents=True)
        (folder / "batch" / "drafts" / "one" / "draft.json").write_text('{"title": "One", "caption": "Old"}')
        (folder / "outside.json").write_text("{}")
        (folder / "build_page.py").write_text("")
        (folder / "batch.py").write_text("import json, sys; json.dump(sys.argv[1:], open('args.json', 'w'))")
        return folder

    def test_an_answer_on_a_draft_is_kept_and_nothing_outside_the_drafts_can_be_changed(self):
        folder = self.drafts()
        with unittest.mock.patch.object(serve, "INSPO", folder):
            for name in ("../..", "..", "", None, ["one"], "two"):
                self.assertFalse(serve.inspo_draft({"name": name, "verdict": "Yes"})["ok"])
            self.assertTrue(serve.inspo_draft({"name": "one", "verdict": "Yes", "jiali": True, "note": " warmer ", "title": "Changed"})["ok"])
            serve.inspo_draft({"name": "one", "verdict": "Maybe", "jiali": "yes"})
        self.assertEqual(json.loads((folder / "batch" / "drafts" / "one" / "draft.json").read_text()), {"title": "One", "caption": "Old", "verdict": "Yes", "jiali": True, "note": "warmer"})

    def test_a_batch_starts_with_safe_choices_and_only_one_at_a_time(self):
        folder = self.drafts()

        def sent(req):
            (folder / "args.json").unlink(missing_ok=True)
            self.assertTrue(serve.inspo_batch(req)["ok"])
            return json.loads((folder / "args.json").read_text())
        with unittest.mock.patch.object(serve, "INSPO", folder):
            self.assertEqual(sent({"count": 4, "about": "--redo  jade"}), ["4", "--about=--redo jade"])
            self.assertEqual(sent({"count": 900}), ["6", "--about="])
            self.assertEqual(sent({"redo": "one", "note": "less text"}), ["--redo=one", "--note=less text"])
            self.assertFalse(serve.inspo_batch({"redo": "../one"})["ok"])
            (folder / "batch" / "status.json").write_text('{"running": true}')
            self.assertFalse(serve.inspo_batch({"count": 1})["ok"])


if __name__ == "__main__":
    unittest.main()
