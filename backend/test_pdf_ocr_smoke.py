"""Opt-in macOS OCR smoke test: synthetic PDF, no network or dependencies."""
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import unittest

from ocr_candidates import parse_labels

HERE = Path(__file__).resolve().parent


def write_test_pdf(path):
    line = b"BT /F1 32 Tf 70 230 Td (ESCALA 1:50) Tj 0 -70 Td (4.91 m) Tj ET"
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 300] "
        b"/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length " + str(len(line)).encode() + b" >>\nstream\n" + line + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    pdf = bytearray(b"%PDF-1.4\n")
    offsets = []
    for idx, obj in enumerate(objects, 1):
        offsets.append(len(pdf))
        pdf += f"{idx} 0 obj\n".encode() + obj + b"\nendobj\n"
    xref = len(pdf)
    pdf += b"xref\n0 6\n0000000000 65535 f \n"
    for offset in offsets:
        pdf += f"{offset:010d} 00000 n \n".encode()
    pdf += f"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    path.write_bytes(pdf)


@unittest.skipUnless(os.getenv("GW_TEST_PDF_OCR") == "1", "set GW_TEST_PDF_OCR=1 on macOS")
class PDFOCRSmokeTest(unittest.TestCase):
    def test_synthetic_pdf_yields_scale_and_length_labels(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "test.pdf"
            write_test_pdf(path)
            result = subprocess.run(
                ["swift", str(HERE / "pdf_ocr.swift"), str(path), "1", "1000"],
                timeout=120, check=True, text=True, capture_output=True,
            )
        out = json.loads(result.stdout)
        self.assertEqual(out["page"], 1)
        tokens = " ".join(token["text"] for token in out["tokens"])
        self.assertRegex(tokens, r"ESCALA\s+1\s*:\s*50")
        self.assertRegex(tokens, re.compile(r"4[.,]91\s*m", re.I))
        self.assertTrue(all(0 <= v <= 1 for token in out["tokens"] for v in token["box"]))
        candidates = parse_labels(out, declared_unit="m")["candidates"]
        self.assertTrue(any(c.get("ratio_denominator") == 50 for c in candidates))
        self.assertTrue(any(c.get("value") == 4.91 and c.get("reason") == "missing_verified_endpoints" for c in candidates))
