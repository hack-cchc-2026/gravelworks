import json
from pathlib import Path
import tempfile
import unittest

from staged_takeoff import execute, plan


class StagedTakeoffTests(unittest.TestCase):
    def test_groups_cover_every_item_exactly_once_and_do_not_leak_answers(self):
        with tempfile.TemporaryDirectory() as folder:
            paths = [Path(folder) / f"{part}-01.pdf" for part in ("ARQ", "EST", "ELE", "SAN")]
            for p in paths:
                p.write_bytes(b"%PDF-test")
            work = {"scope": "x", "expected": 91, "items": [
                {"id": "3.1", "unit": "m2", "quantity": 91},
                {"id": "4.1", "unit": "m2"},
                {"id": "5.1", "unit": "un"},
                {"id": "8.1", "unit": "m2"},
            ]}
            manifest, tasks = plan(work, paths)
            self.assertEqual(len(manifest), 4)
            self.assertEqual([t[0] for t in tasks], ["ground_structure", "architecture", "services", "site"])
            self.assertEqual(sum(len(t[1]["items"]) for t in tasks), 4)
            self.assertNotIn(paths[2], tasks[0][2])

            def fake(req, key, telemetry):
                parts = req["input"][0]["content"]
                task = json.loads(parts[-1]["text"])
                self.assertNotIn("expected", task)
                self.assertIsNone(task["items"][0]["quantity"])
                telemetry["usage"] = {"total_tokens": 100}
                if telemetry["group"] == "site":
                    raise ValueError("test timeout")
                return {"items": [{
                    "id": task["items"][0]["id"], "unit": task["items"][0]["unit"],
                    "status": "measured", "quantity": 1, "measurement_method": "count",
                    "included_scope": ["defined zone"], "evidence": [
                        {"file": parts[0]["filename"], "page": 1, "location": "vista", "basis": "cota"},
                    ]}]}

            result = execute(work, paths, "fake", transport=fake)
            self.assertEqual([r["status"] for r in result["items"]], ["measured"] * 3 + ["pending"])
            self.assertEqual(result["groups"][-1]["state"], "failed")
            self.assertEqual(result["groups"][0]["usage"]["total_tokens"], 100)
            self.assertIn("test timeout", result["items"][-1]["reason"])

            # Retry only the failed task, using the same file fingerprints and previous state.
            calls = []
            def retry(req, key, telemetry):
                calls.append(telemetry["group"])
                return {"items": [{"id": "8.1", "unit": "m2", "status": "pending",
                                   "reason": "missing scope", "quantity": None, "evidence": [],
                                   "missing_information": ["urbanization plan"]}]}
            recovered = execute(work, paths, "fake", transport=retry, resume=result)
            self.assertEqual(calls, ["site"])
            self.assertEqual(len(recovered["items"]), 4)
            self.assertEqual([r["status"] for r in recovered["items"]], ["measured"] * 3 + ["pending"])
            self.assertEqual(recovered["previous_failed_attempts"][0]["group"], "site")
