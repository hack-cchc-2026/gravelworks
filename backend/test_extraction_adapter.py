import json
from pathlib import Path
import subprocess
import sys
import unittest

from extraction_adapter import ViewRender, to_calibration_payload

HERE = Path(__file__).resolve().parent
FILE = HERE / "fixtures" / "rio_negro_normalized.json"


class ExtractionAdapterTests(unittest.TestCase):
    def envelope(self):
        return json.loads(FILE.read_text(encoding="utf-8"))

    def cli(self, raw, tolerance="0.02"):
        proc = subprocess.run(
            [sys.executable, "-B", str(HERE / "calibrate_view.py"), "-", "--normalized",
             "--tolerance", tolerance],
            input=json.dumps(raw), text=True, capture_output=True, check=False,
        )
        return proc.returncode, json.loads(proc.stdout)

    def test_non_square_render_keeps_pixel_aspect(self):
        e = self.envelope()
        r = ViewRender(**e["render"])
        d = to_calibration_payload(r, e["extraction"], evidence_type=e["evidence_type"])
        self.assertAlmostEqual(d["primary"]["end"][0], 518)
        self.assertAlmostEqual(d["control"]["end"][1], 874)

    def test_normalized_fixture_runs_through_public_cli(self):
        code, d = self.cli(self.envelope())
        self.assertEqual(code, 0)
        self.assertEqual(d["source"]["evidence_type"], "manual")
        self.assertAlmostEqual(d["lengths"][0]["meters"], 1.80736, places=5)

    def test_out_of_bounds_fails(self):
        e = self.envelope()
        e["extraction"]["control"]["end_norm"] = [1.01, 0.3]
        code, d = self.cli(e)
        self.assertEqual(code, 2)
        self.assertEqual(d["status"], "invalid_input")

    def test_unknown_unit_emits_no_measure(self):
        e = self.envelope()
        e["extraction"]["primary"]["unit"] = None
        code, d = self.cli(e)
        self.assertEqual(code, 1)
        self.assertIsNone(d["lengths"][0]["meters"])
        self.assertEqual(d["calibration"]["reason"], "unverified_unit")

    def test_no_primary_is_valid_abstention(self):
        e = self.envelope()
        e["extraction"]["primary"] = None
        code, d = self.cli(e)
        self.assertEqual(code, 1)
        self.assertEqual(d["calibration"]["reason"], "missing_scale")
        self.assertIsNone(d["lengths"][0]["meters"])

    def test_rejects_different_render_id(self):
        e = self.envelope()
        e["extraction"]["render_id"] = "different-crop"
        code, d = self.cli(e)
        self.assertEqual(code, 2)
        self.assertEqual(d["status"], "invalid_input")
