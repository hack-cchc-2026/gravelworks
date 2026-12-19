from dataclasses import replace
import unittest

from scale_calibration import Dimension, calibrate


class ScaleCalibrationTests(unittest.TestCase):
    def setUp(self):
        # ARQ-VIV-01 pág. 1 (PLANTA), Río Negro 656-33-O125. Marcas manuales.
        view = "ARQ-VIV-01:1:planta"
        self.horizontal = Dimension(view, (29, 49), (518, 49), 4.91, "m")
        self.vertical = Dimension(view, (641, 552), (641, 874), 320, "cm")

    def test_rio_negro_width_close_to_dimension_not_used_for_calibration(self):
        result = calibrate(self.horizontal, self.vertical, tolerance=0.02)
        self.assertIsNone(result.reason)
        self.assertAlmostEqual(result.meters_per_pixel * 180, 1.80736, places=5)
        self.assertLess(abs(result.meters_per_pixel * 180 - 1.80), 0.02)
        self.assertIsNotNone(result.relative_disagreement)

    def test_exact_metric_equivalence(self):
        mm = replace(self.horizontal, value=4910, unit="mm")
        first = calibrate(self.horizontal, self.vertical, tolerance=0.02)
        second = calibrate(mm, self.vertical, tolerance=0.02)
        self.assertAlmostEqual(first.meters_per_pixel, second.meters_per_pixel)

    def test_conflict_does_not_emit_scale(self):
        result = calibrate(self.horizontal, self.vertical, tolerance=0.005)
        self.assertEqual(result.reason, "conflicting_scale")
        self.assertIsNone(result.meters_per_pixel)

    def test_unverified_unit_does_not_default_to_meters(self):
        result = calibrate(replace(self.horizontal, unit=None), self.vertical, tolerance=0.02)
        self.assertEqual(result.reason, "unverified_unit")
        self.assertIsNone(result.meters_per_pixel)

    def test_view_mismatch(self):
        control = replace(self.vertical, view_id="ARQ-VIV-01:1:corte-a")
        self.assertEqual(calibrate(self.horizontal, control, tolerance=0.02).reason, "view_mismatch")

    def test_missing_control(self):
        self.assertEqual(calibrate(self.horizontal, None, tolerance=0.02).reason, "missing_control")

    def test_same_segment_reversed_does_not_count_as_control(self):
        control = replace(self.horizontal, start=self.horizontal.end, end=self.horizontal.start)
        self.assertEqual(calibrate(self.horizontal, control, tolerance=0.02).reason, "duplicate_control")

    def test_zero_segment_is_invalid(self):
        primary = replace(self.horizontal, end=self.horizontal.start)
        self.assertEqual(calibrate(primary, self.vertical, tolerance=0.02).reason, "invalid_segment")

    def test_invalid_tolerance_raises(self):
        with self.assertRaises(ValueError):
            calibrate(self.horizontal, self.vertical, tolerance=float("nan"))


if __name__ == "__main__":
    unittest.main()
