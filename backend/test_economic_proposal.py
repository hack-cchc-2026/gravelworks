import csv
import json
from pathlib import Path
import tempfile
import unittest

from economic_proposal import evaluate_economic_proposal, write_economic_proposal


class EconomicProposalTest(unittest.TestCase):
    def setUp(self):
        self.row = {"id": "1.1", "description": "=unsafe formula", "unit": "m²",
                    "status": "calculated", "quantity": "100.5"}
        self.choice = {"id": "1.1", "include": True, "reason": "Revisión del especialista.",
                       "quantity_approved": True, "price_id": "p1"}
        self.price = {"id": "p1", "item_id": "1.1", "source": "referencia de ensayo",
                      "unit": "m2", "currency": "UF", "unit_price": "0.01",
                      "is_net": True, "technical_compatible": True, "basis_compatible": True}

    def evaluate(self, row=None, choice=None, price=None, **kw):
        return evaluate_economic_proposal({"items": [row or self.row]},
                                           [self.choice] if choice is None else [choice] if choice else [],
                                           [self.price if price is None else price], **kw)

    def test_explicit_approved_price_in_uf_and_clp_totals(self):
        r = self.evaluate(uf_clp="40000", gg_rate=".1", utility_rate=".07")
        self.assertEqual(r["status"], "ready_for_review")
        self.assertEqual(r["totals_clp"], dict(direct=40200, gg=4020, utility=2814,
                                              net=47034, iva=8936, total=55970))
        self.assertTrue(r["requires_professional_review"])

    def test_incomplete_and_incompatible_are_not_valued(self):
        results = [
            self.evaluate(row=self.row | {"status": state}, uf_clp=40000)
            for state in ("partial", "pending")
        ] + [
            self.evaluate(uf_clp=40000, price=self.price | field) for field in (
                {"unit": "ml"}, {"technical_compatible": False}, {"basis_compatible": False},
                {"currency": "USD"}, {"is_net": False}, {"item_id": "3.2"})
        ] + [
            self.evaluate(), self.evaluate(choice=self.choice | {"quantity_approved": False}, uf_clp=40000),
            self.evaluate(choice={}, uf_clp=40000),
        ]
        for r in results:
            self.assertEqual(r["status"], "draft")
            self.assertIsNone(r["items"][0]["direct_clp"])
            self.assertTrue(r["items"][0]["notes"])

    def test_critical_exclusion_and_explicit_approved_zero(self):
        r = self.evaluate(choice=self.choice | {"include": False}, critical_items=["1.1"])
        self.assertEqual(r["status"], "draft")
        z = self.evaluate(row=self.row | {"quantity": 0}, uf_clp=40000)
        self.assertEqual(z["items"][0]["direct_clp"], 0)
        self.assertEqual(z["items"][0]["valuation_status"], "valued")

    def test_export_is_local_and_escapes_spreadsheet_formulas(self):
        r = self.evaluate(uf_clp=40000)
        with tempfile.TemporaryDirectory() as d:
            jp, cp = write_economic_proposal(r, Path(d) / "draft")
            self.assertEqual(json.loads(jp.read_text()), r)
            with cp.open(encoding="utf-8-sig") as f:
                self.assertEqual(next(csv.DictReader(f))["description"], "'=unsafe formula")

    def test_uf_output_uses_manual_conversion_when_price_is_clp(self):
        r = self.evaluate(currency="UF", uf_clp="40000",
                          price=self.price | {"currency": "CLP", "unit_price": "400"})
        self.assertEqual(r["items"][0]["direct"], "1.0050")
        self.assertEqual(r["totals"]["total"], "1.1960")
        self.assertIsNone(r["totals_clp"])
