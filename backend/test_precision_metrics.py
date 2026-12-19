import unittest
from precision_metrics import compare


class PrecisionTests(unittest.TestCase):
    def test_separate_estimate_partial_zero_and_exact_paired_denominator(self):
        def row(id, q=None, status=None):
            return {"id": id, "unit": "m2", "quantity": q, "status": status}
        def doc(items, **kw):
            return {"scope": "same", "items": items} | kw
        b = doc([row("1"), row("2"), row("3"), row("4")], references=[
            doc([row("1", 100), row("2", 100), row("3", 0), row("4", 16)],
                id="reference", kind="independent")])
        old = doc([row("1", 90, "measured"), row("2", 200, "partial"), row("3", 2, "calculated")])
        new = doc([row("1", 99, "calculated"), row("2", 101, "estimated"),
                   row("3", 1, "measured"), row("4", 16, "calculated")])
        d = compare(old, new, b)
        self.assertEqual(d["denominator"], 4)
        self.assertEqual(d["comparison"]["verified"]["paired_after"]["within"], {"1": 1, "5": 1, "10": 1})
        self.assertEqual(d["comparison"]["verified"]["after_all"]["n"], 2)
        self.assertEqual(d["comparison"]["estimated"]["after_all"]["n"], 1)
        disputed = compare(old, new, b, non_comparable=["1"])
        self.assertEqual(disputed["denominator"], 4)
        self.assertEqual(disputed["after_coverage"]["verified"]["count"], 3)
        self.assertEqual(disputed["comparison"]["verified"]["paired_after"]["n"], 0)
        self.assertEqual(disputed["non_comparable_item_ids"], ["1"])
