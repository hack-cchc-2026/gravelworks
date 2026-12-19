import unittest
from prepare_demo_takeoff import prepare


class AuditedDemoTest(unittest.TestCase):
    def test_partial_scope_does_not_promote_radier_or_approve_prices(self):
        base = {"scope":"same", "run_kind":"live_openai", "items":[
            {"id":"3.6","status":"calculated","quantity":20},
            {"id":"4.11","status":"measured","quantity":2},
            {"id":"4.3","status":"calculated","quantity":12},
        ]}
        staged = base | {"items":[base["items"][0] | {"status":"partial","requires_review":True,
                   "missing_information":["bounds"]}, *base["items"][1:]]}
        audit = {"source":"plan.dxf","axis_outline":{"rectangle_m2":20},
                 "door_instances":[{"identity":"first"},{"identity":"second"}],
                 "door_symbols_complete":True,"published_type_levels":[1,2],
                 "wet_rooms_labeled_m2_per_type":6}
        result = prepare(base, staged, audit)
        self.assertEqual(base["items"][0]["status"], "calculated")
        self.assertTrue(result["items"][0]["critical"])
        self.assertEqual(result["items"][0]["status"], "partial")
        self.assertTrue(result["items"][1]["independent_check"]["matches"])
        self.assertTrue(result["items"][2]["requires_review"])
        self.assertFalse(result["provenance"]["professional_approval"])
        with self.assertRaises(ValueError):
            prepare(base, staged, audit | {"door_instances":[{"identity":"first"}]*2})
