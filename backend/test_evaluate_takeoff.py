import unittest

from evaluate_takeoff import evaluate


def row(code, q=None, unit="m2", status=None):
    return {"id": code, "quantity": q, "unit": unit, "status": status}


def doc(*items, scope="same-scope", **extra):
    return {"scope": scope, "items": items, **extra}


class TakeoffMetricsTest(unittest.TestCase):
    def test_ten_percent_and_coverage(self):
        estimate = doc(row("1", 90, status="measured"), row("2", 0, status="pending"))
        benchmark = doc(row("1"), row("2"), row("3"), references=[
            doc(row("1", 100), id="a", kind="offer"),
            doc(row("1", 95), id="b", kind="offer"),
            doc(row("1", 92), id="control", kind="independent"),
        ])
        result = evaluate(estimate, benchmark)
        self.assertEqual(result["coverage"]["measured"], 1)
        self.assertEqual(result["coverage"]["required"], 3)
        self.assertEqual(result["items"][0]["comparisons"][0]["absolute_error_pct"], 10)
        self.assertEqual(result["items"][0]["comparisons"][2]["kind"], "independent")
        self.assertEqual(result["items"][0]["offer_spread"]["median"], 97.5)
        self.assertEqual(result["items"][1]["status"], "pending")
        self.assertEqual(result["items"][2]["status"], "missing_item")

    def test_zero_reference_gets_no_relative_error(self):
        r = evaluate(doc(row("1", 2, status="measured")),
                     doc(row("1"), references=[doc(row("1", 0), id="a", kind="offer")]))
        x = r["items"][0]["comparisons"][0]
        self.assertEqual(x["absolute_error"], 2)
        self.assertIsNone(x["absolute_error_pct"])

    def test_different_scope_never_compares(self):
        with self.assertRaisesRegex(ValueError, "scope mismatch"):
            evaluate(doc(row("1", 90, status="measured")), doc(row("1"), scope="entire-project"))

    def test_unit_mismatch_is_not_coverage(self):
        r = evaluate(doc(row("1", 0, "m3", "measured")), doc(row("1")))
        self.assertEqual(r["items"][0]["status"], "unit_mismatch")
        self.assertEqual(r["coverage"]["pct"], 0)

    def test_measured_zero_allowed_and_duplicates_rejected(self):
        datum = row("1", 0, status="measured")
        r = evaluate(doc(datum), doc(row("1")))
        self.assertEqual(r["coverage"]["pct"], 100)
        with self.assertRaises(ValueError):
            evaluate(doc(datum, datum), doc(row("1")))

    def test_offline_simulation_is_not_model_performance(self):
        expected = doc(row("1"), row("2"), references=[
            doc(row("1", 100), row("2", 100), id="a", kind="offer"),
        ])
        test_result = doc(row("1", 90, status="measured"),
                          row("2", status="pending") | {"reason": "missing_height"},
                          run_kind="offline_simulation")
        r = evaluate(test_result, expected)
        self.assertFalse(r["is_model_performance"])
        self.assertEqual(r["run_kind"], "offline_simulation")
        self.assertEqual(r["references"][0]["median_absolute_error_pct"], 10)
        self.assertEqual(r["references"][0]["compared_quantities"], 1)
        self.assertEqual(r["items"][1]["pending_reason"], "missing_height")

    def test_offer_comparability_has_separate_counts_from_coverage(self):
        required = doc(row("1"), row("2"), row("3"), references=[
            doc(row("1", 100), row("2", 42), id="a", kind="offer"),
            doc(row("1", 110), row("3", 98, "m3"), id="b", kind="offer"),
        ])
        takeoff = doc(row("1", 90, status="measured"), row("2", status="pending"),
                      row("3", 80, status="measured"))
        r = evaluate(takeoff, required)
        self.assertEqual(r["coverage"]["measured"], 2)
        self.assertEqual(r["offer_evaluation"], {
            "items_with_comparable_offers": 2, "items_compared": 1,
            "items_without_comparable_offers": 1,
        })
        self.assertEqual([item["offer_comparison_status"] for item in r["items"]],
                         ["compared", "estimate_not_measured", "no_comparable_offer"])
