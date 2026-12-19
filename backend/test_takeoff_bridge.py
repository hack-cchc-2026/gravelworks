import unittest

from extraction_adapter import ViewRender
from scale_calibration import Calibration
from takeoff_bridge import Element, load_reference, measure

try:
    REFERENCE = load_reference()
except ModuleNotFoundError as error:
    if error.name != "takeoff_quant":
        raise
    REFERENCE = None

R = ViewRender("fixture.pdf", 1, "view-a", "render-a", 200, 100)
CAL = Calibration(R.view_id, 0.01, None)
NO_SCALE = Calibration(R.view_id, None, "missing_scale")
RECT = Element("slab", R.render_id, ((0, 0), (200, 0), (200, 100), (0, 100)))
HOLE = ((10, 10), (60, 10), (60, 60), (10, 60))


class TakeoffRejections(unittest.TestCase):
    def test_duplicate_is_not_double_counted(self):
        element = Element("P01-a", R.render_id, ((5, 6),))
        self.assertEqual(measure(None, R, NO_SCALE, "count", [element, element], calibration_render_id=R.render_id).reason,
                         "duplicate_element_id")

    def test_distinct_render_cannot_supply_geometry(self):
        slab = Element("slab", "render-b", RECT.points)
        self.assertEqual(measure(None, R, CAL, "area_gross", [slab], calibration_render_id=R.render_id).reason, "render_mismatch")

    def test_same_view_other_render_scale_is_rejected(self):
        result = measure(None, R, CAL, "area_gross", [RECT], calibration_render_id="another")
        self.assertEqual(result.reason, "calibration_render_mismatch")

    def test_requires_depth_for_volume(self):
        self.assertEqual(measure(None, R, CAL, "volume_gross", [RECT], calibration_render_id=R.render_id).reason, "missing_dimension")

    def test_never_ignores_cutout_for_gross_rule(self):
        slab = Element("slab", R.render_id, RECT.points, (HOLE,))
        self.assertEqual(measure(None, R, CAL, "volume_gross", [slab], calibration_render_id=R.render_id, depth_m=0.1).reason,
                         "unsupported_deductions")


@unittest.skipIf(REFERENCE is None, "set PYTHONPATH to gravelworks-takeoff/backend")
class ReferenceEngineIntegration(unittest.TestCase):
    def test_line(self):
        line = Element("edge", R.render_id, ((0, 0), (180, 0)))
        o = measure(REFERENCE, R, CAL, "length", [line], calibration_render_id=R.render_id)
        self.assertEqual(o.unit, "ml")
        self.assertAlmostEqual(o.quantity, 1.8, places=4)

    def test_net_area(self):
        slab = Element("slab", R.render_id, RECT.points, (HOLE,))
        o = measure(REFERENCE, R, CAL, "area_net", [slab], calibration_render_id=R.render_id)
        self.assertAlmostEqual(o.quantity, 1.75, places=7)

    def test_volume(self):
        o = measure(REFERENCE, R, CAL, "volume_gross", [RECT], calibration_render_id=R.render_id, depth_m=0.1)
        self.assertAlmostEqual(o.quantity, 0.2, places=7)

    def test_count_without_scale(self):
        elements = [Element("P01-a", R.render_id, ((5, 6),)),
                    Element("V01-a", R.render_id, ((12, 7),))]
        o = measure(REFERENCE, R, NO_SCALE, "count", elements, calibration_render_id=R.render_id)
        self.assertEqual(o.quantity, 2)
