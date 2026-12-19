import unittest

from ocr_candidates import parse_labels


def token(text, confidence=0.9):
    return {"text": text, "confidence": confidence, "box": [0.2, 0.3, 0.15, 0.05]}


class OCRCandidateTests(unittest.TestCase):
    def test_ratio_is_not_calibration_and_box_is_not_an_endpoint(self):
        r = parse_labels({"page": 1, "tokens": [token("ESCALA 1:50"), token("4,91 m")]})
        ratio, label = r["candidates"]
        self.assertEqual(ratio["reason"], "ratio_is_not_calibration")
        self.assertEqual(label["value"], 4.91)
        self.assertEqual(label["reason"], "missing_verified_endpoints")
        self.assertNotIn("start_norm", label)

    def test_never_borrows_unit_from_other_label(self):
        r = parse_labels({"page": 1, "tokens": [token("4.91 m"), token("320")]})
        self.assertEqual(r["candidates"][1]["reason"], "unverified_unit")
        self.assertIsNone(r["candidates"][1]["value"])

    def test_verified_view_unit_applies_only_to_missing_unit(self):
        r = parse_labels({"page": 1, "tokens": [token("320"), token("49 mm")]}, declared_unit="cm")
        self.assertEqual([x["unit"] for x in r["candidates"]], ["cm", "mm"])

    def test_low_confidence_and_ambiguous_separator_abstain(self):
        r = parse_labels({"page": 1, "tokens": [token("4,91 m", 0.1), token("1.200 m")]})
        self.assertEqual([x["reason"] for x in r["candidates"]],
                         ["low_confidence", "ambiguous_number"])
        self.assertEqual([x["value"] for x in r["candidates"]], [None, None])

    def test_area_labels_not_mistaken_for_linear_dimensions(self):
        r = parse_labels({"page": 1, "tokens": [token("38,77 m²"), token("0,25 m3")]})
        self.assertEqual(r["candidates"], [])
