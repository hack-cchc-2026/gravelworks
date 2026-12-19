import unittest
import tempfile
from pathlib import Path

from report_takeoff import comparison, write_report


class ReportTest(unittest.TestCase):
    def test_coverage_and_no_delta_for_incomplete_scope(self):
        rows = [{"id": str(i), "unit": "m2", "quantity": 11, "status": status}
                for i, status in enumerate(("measured", "calculated", "estimated", "partial", "pending"))]
        rows[4]["quantity"] = None
        rows[2]["assumptions"] = [{"value": 1}]
        rows[4]["suggested_rfi"] = "¿Cuál es el alcance?"
        ref = [{k: r[k] for k in ("id", "unit")} | {"quantity": 10} for r in rows]
        bench = {"scope": "A", "items": ref, "references": [{"id": "B", "kind": "independent", "scope": "A", "items": ref}]}
        packet = comparison({"scope": "A", "items": rows[:1]}, {"scope": "A", "items": rows}, bench)
        self.assertEqual([v["pct"] for v in packet["after"]["coverage_by_class"].values()], [20, 40, 60, 80, 20])
        self.assertEqual(packet["items"][3]["quantity"], 11)
        self.assertIsNone(packet["items"][3]["comparisons"][0]["absolute_error_pct"])
        self.assertEqual(packet["after"]["references"][0]["by_estimate_class"]["verified"]["compared_quantities"], 2)
        self.assertEqual(packet["after"]["references"][0]["by_estimate_class"]["estimated"]["compared_quantities"], 1)
        self.assertEqual(len(packet["review"]), 3)
        self.assertEqual(len(packet["assumptions"]), 1)
        self.assertEqual(len(packet["suggested_rfis"]), 1)
        with tempfile.TemporaryDirectory() as temp:
            prefix = Path(temp) / "report"
            write_report(packet, prefix)
            self.assertEqual(len(prefix.with_suffix(".csv").read_text().splitlines()), 6)
            self.assertIn("Revisión de Roberto Torres", prefix.with_suffix(".md").read_text())
