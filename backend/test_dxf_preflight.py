from pathlib import Path
import tempfile
import unittest

from dxf_preflight import preflight


class DxfPreflightTest(unittest.TestCase):
    def test_known_entities_not_sheet_frame(self):
        pairs = [
            (9, "$INSUNITS"), (70, 6), (2, "ENTITIES"),
            (0, "TEXT"), (5, "A"), (8, "A-TEXTO"), (1, "PLANTA TIPO PISOS 2 AL 3"),
            (0, "ARC"), (5, "B"), (8, "A-PUERTA"), (10, 2), (20, 3), (40, 1),
            (0, "LINE"), (5, "C"), (8, "A-PUERTA"), (10, 2), (20, 3), (11, 2), (21, 4),
            (0, "TEXT"), (5, "D"), (8, "A-TEXTO"), (1, "Cocina"), (10, 4), (20, 3),
            (0, "TEXT"), (5, "E"), (8, "A-TEXTO"), (1, "2,8 m²"), (10, 4), (20, 3.2),
            (0, "ENDSEC")]
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "test.dxf"
            p.write_text("".join(f"{k}\n{v}\n" for k, v in pairs))
            result = preflight(p)
            self.assertEqual([e["identity"] for e in result["door_instances"]], ["2:B", "3:B"])
            self.assertEqual(result["wet_rooms_labeled_m2_per_type"], 2.8)
            self.assertIsNone(result["axis_outline"])
            pairs[1] = (70, 4)
            p.write_text("".join(f"{k}\n{v}\n" for k, v in pairs))
            with self.assertRaisesRegex(ValueError, "declared metres"):
                preflight(p)
