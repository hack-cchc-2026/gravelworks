import json
from pathlib import Path
import unittest

from evaluate_takeoff import evaluate
from run_takeoff import run
from test_takeoff_bridge import REFERENCE

FIXTURES = Path(__file__).resolve().parent / "fixtures"


def fixture(name):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


@unittest.skipIf(REFERENCE is None, "set PYTHONPATH to gravelworks-takeoff/backend")
class RunTakeoffTest(unittest.TestCase):
    def test_rio_negro_workflow_to_coverage(self):
        result = run(REFERENCE, fixture("rio_negro_normalized.json"),
                     fixture("rio_negro_takeoff_items.json"), 0.02)
        report = evaluate(result, fixture("rio_negro_takeoff_benchmark.json"))
        self.assertEqual(report["coverage"], {"measured": 3, "required": 5, "pct": 60})
        self.assertEqual([r["quantity"] for r in report["items"]], [1, 1, 1, None, None])
        self.assertTrue(all(r["comparisons"] == [] for r in report["items"]))
        self.assertEqual(result["source"]["evidence_type"], "manual")
