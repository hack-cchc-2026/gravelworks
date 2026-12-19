import json
from pathlib import Path
import subprocess
import sys
import unittest

HERE = Path(__file__).resolve().parent
FIXTURE = HERE / "fixtures" / "rio_negro_arq_viv_01.json"


class CalibrateViewCLITests(unittest.TestCase):
    def call(self, evidence, tolerance="0.02"):
        proc = subprocess.run(
            [sys.executable, "-B", str(HERE / "calibrate_view.py"), "-", "--tolerance", tolerance],
            input=json.dumps(evidence), text=True, capture_output=True, check=False,
        )
        return proc.returncode, json.loads(proc.stdout)

    def fixture(self):
        return json.loads(FIXTURE.read_text(encoding="utf-8"))

    def test_rio_negro_is_reproducible(self):
        code, result = self.call(self.fixture())
        self.assertEqual(code, 0)
        self.assertEqual(result["source"]["evidence_type"], "manual")
        self.assertAlmostEqual(result["lengths"][0]["meters"], 1.80736, places=5)

    def test_conflicting_axes_block_length(self):
        code, result = self.call(self.fixture(), "0.005")
        self.assertEqual(code, 1)
        self.assertEqual(result["status"], "review_required")
        self.assertEqual(result["lengths"][0]["reason"], "conflicting_scale")
        self.assertIsNone(result["lengths"][0]["meters"])

    def test_boolean_coordinate_is_invalid(self):
        evidence = self.fixture()
        evidence["primary"]["start"] = [False, 5]
        code, result = self.call(evidence)
        self.assertEqual(code, 2)
        self.assertEqual(result["status"], "invalid_input")

    def test_length_from_other_view_is_not_measured(self):
        evidence = self.fixture()
        evidence["lengths"][0]["view_id"] = "ARQ-VIV-01:1:corte"
        code, result = self.call(evidence)
        self.assertEqual(code, 1)
        self.assertEqual(result["lengths"][0]["reason"], "view_mismatch")
        self.assertIsNone(result["lengths"][0]["meters"])
