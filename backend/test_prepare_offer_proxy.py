from pathlib import Path
import tempfile
import unittest

from prepare_offer_proxy import inspect, promote


class OfferProxyTests(unittest.TestCase):
    def test_real_profile_columns_and_review_do_not_shrink_coverage(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "comparison.csv"
            path.write_text("partida,unidad,cantidad_CA_PDF,cantidad_Espina_XLSX\n"
                            "1,m2,90,100\n2,m3,4,\n", encoding="utf8")
            report = inspect("favet", path)
        self.assertEqual(report["n_multi_offer_items"], 1)
        self.assertEqual(report["items"][0]["spread"]["median"], 95)
        self.assertFalse(report["is_ground_truth"])
        benchmark = promote(report, {"scope": "scope:rev2", "scope_basis": "test review",
                                     "required_item_ids": ["1", "2"], "verified_offer_item_ids": ["1"]})
        self.assertEqual(len(benchmark["items"]), 2)
        self.assertEqual(len(benchmark["references"]), 2)
        self.assertTrue(all(len(r["items"]) == 1 for r in benchmark["references"]))

    def test_rio_offered_unit_mismatch_is_excluded(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "comparison.csv"
            path.write_text("codigo,unidad_mandante,unidad_oferente,cantidad_oferente_publicada\n"
                            "1,m2,m3,5\n", encoding="utf8")
            report = inspect("rio-negro", path)
        self.assertEqual(report["items"][0]["quantities"], {})
        self.assertEqual(report["items"][0]["n"], 0)

    def test_reject_unspecified_scope(self):
        with self.assertRaises(ValueError):
            promote({"items": []}, {"scope": " ", "scope_basis": " "})
