import json
from pathlib import Path
import tempfile
import unittest

from astra_baseline import allowed_pdfs, build_request, estimate


WORK = {"scope": "test-rev1", "items": [{"id": "a", "unit": "m²", "quantity": 91},
                                         {"id": "b", "unit": "un"}]}
ROW = {"id": "a", "unit": "m²", "status": "measured", "quantity": 2, "reason": None,
       "evidence": [{"file": "p.pdf", "page": 1, "location": "planta",
                     "basis": "dos cuadrados de 1 m²"}]}


class AstraBaselineTests(unittest.TestCase):
    def test_explicit_owner_payload_does_not_embed_answer(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "mandante"
            root.mkdir()
            file = root / "p.pdf"
            file.write_bytes(b"%PDF-1.4\n")
            req = build_request(WORK | {"offers": ["hidden"]},
                                allowed_pdfs(root, ["p.pdf"]), "gpt-6.3-astra")
            content = req["input"][0]["content"]
            self.assertEqual(content[0]["filename"], "p.pdf")
            self.assertTrue(content[0]["file_data"].startswith("data:application/pdf;base64,"))
            task = json.loads(content[-1]["text"])
            self.assertNotIn("offers", task)
            self.assertNotIn("quantity", task["items"][0])
            self.assertFalse(req["store"])

    def test_omitted_item_remains_pending(self):
        d = estimate(WORK, {"items": [ROW]}, {"p.pdf"}, "offline_simulation", "gpt-6.3-astra")
        self.assertEqual(d["items"][1]["reason"], "omitted_by_model")
        self.assertIsNone(d["items"][1]["quantity"])

    def test_rejects_invalid_evidence_and_phantom_quantity(self):
        for bad in (ROW | {"evidence": []}, ROW | {"quantity": 2, "status": "pending",
                                                    "reason": "missing"},
                    ROW | {"unit": "un"}, ROW | {"quantity": float("nan")}):
            with self.assertRaises(ValueError):
                estimate(WORK, {"items": [bad]}, {"p.pdf"}, "offline_simulation", "gpt-6.3-astra")

    def test_rejects_reference_pdf_path(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "mandante"
            root.mkdir()
            (root.parent / "offer.pdf").write_bytes(b"%PDF-1.4")
            (root / "symlink.pdf").symlink_to(root.parent / "offer.pdf")
            for path in ("../offer.pdf", "symlink.pdf"):
                with self.assertRaises(ValueError):
                    allowed_pdfs(root, [path])
