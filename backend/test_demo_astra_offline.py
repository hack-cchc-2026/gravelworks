from pathlib import Path
import tempfile
import unittest

from demo_astra_offline import FIXTURES, load_json, run, validate_case


class DemoAstraOfflineTests(unittest.TestCase):
    def test_rejects_changed_scope_or_denominator(self):
        work = load_json(FIXTURES / "rio_negro_astra_work.json")
        ref = load_json(FIXTURES / "rio_negro_takeoff_benchmark.json")
        for bad in (ref | {"scope": "whole-project"}, ref | {"items": ref["items"][:1]},
                    ref | {"items": ref["items"] + ref["items"][:1]}):
            with self.assertRaises(ValueError):
                validate_case(work, bad)

    def test_all_five_declared_items_preserved_as_demo_not_performance(self):
        work = load_json(FIXTURES / "rio_negro_astra_work.json")
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "mandante"
            for item in work["public_plan_pdfs"]:
                file = root / item
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(b"%PDF-1.4\n")
            report = run(root)
            self.assertEqual(len(report["input"]["pdfs"]), 5)
            self.assertTrue(all(len(p["sha256"]) == 64 for p in report["input"]["pdfs"]))
            self.assertEqual(report["evaluation"]["coverage"], {"measured": 1, "required": 5, "pct": 20})
            self.assertFalse(report["evaluation"]["is_model_performance"])
            self.assertEqual(report["evaluation"]["references"], [])
            self.assertEqual(report["estimate"]["items"][-1]["reason"], "omitted_by_model")
            (root / work["public_plan_pdfs"][-1]).unlink()
            with self.assertRaises(FileNotFoundError):
                run(root)
