from copy import deepcopy
import json
from pathlib import Path
import unittest

from astra_baseline import build_request, estimate
from rich_takeoff import ROW, resolve

DOC = dict(file="plan.pdf", page=1, location="A", basis="cotas visibles")
EXPECTED = {"scope": "project", "items": [
    {"id": "1", "unit": "m2", "description": "Áreas"},
    {"id": "2", "unit": "m3", "description": "Volumen de losa e=0,2 m"},
    {"id": "3", "unit": "kg", "description": "Acero; cuantía 75 kg/m3"},
]}
NAMES = {"plan.pdf"}


def row(id, unit, **kw):
    return dict.fromkeys(ROW["properties"]) | dict(
        id=id, unit=unit, status="measured", quantity=10, measurement_method="medido",
        evidence=[DOC], included_scope=["planta"], requires_review=False,
    ) | kw


def var(name, value, unit, source, dep=None, assumption=None, index=None):
    return dict(name=name, value=value, unit=unit, source=source,
                dependency_id=dep, assumption_id=assumption, evidence_index=index)


def evaluate(rows):
    return resolve(EXPECTED, {"items": rows}, NAMES)


class RichTakeoffTests(unittest.TestCase):
    def test_legacy_and_rich_payload_do_not_expose_answers(self):
        fixture = Path(__file__).parent / "fixtures"
        work = json.loads((fixture / "rio_negro_astra_work.json").read_text())
        simulation = json.loads((fixture / "rio_negro_astra_simulated.json").read_text())
        names = {Path(p).name for p in work["public_plan_pdfs"]}
        legacy = estimate(work, simulation, names, "offline_simulation", "gpt-6.3-astra")
        self.assertEqual({r["status"] for r in legacy["items"]}, {"measured", "pending"})
        w = deepcopy(work)
        w["items"][0]["quantity"] = 92
        w["items"][0]["expected_result"] = 91
        request = build_request(w, [], "gpt-6.3-astra", rich=True)
        task = json.loads(request["input"][0]["content"][-1]["text"])
        self.assertIsNone(task["items"][0]["quantity"])
        self.assertNotIn("expected_result", task["items"][0])
        self.assertEqual(request["text"]["format"]["name"], "takeoff_v2")

    def test_verified_dependencies_recompute_and_order_is_irrelevant(self):
        area = row("1", "m2")
        volume = row("2", "m3", status="calculated", formula="a*t", quantity=999,
                     dependencies=["1"], calculation_inputs=[
                         var("a", None, "m2", "partida 1", dep="1"),
                         var("t", .2, "m", "itemizado: 2"),
                     ])
        steel = row("3", "kg", status="calculated", formula="v*q", quantity=None,
                    dependencies=["2"], calculation_inputs=[
                        var("v", None, "m3", "partida 2", dep="2"),
                        var("q", 75, "kg/m3", "itemizado: 3"),
                    ])
        result = evaluate([steel, volume, area])
        self.assertEqual([r["quantity"] for r in result], [10, 2, 150])
        self.assertEqual(result[0]["recalculation_dependents"], ["2"])
        self.assertEqual(result[1]["recalculation_dependents"], ["3"])
        self.assertEqual(result[1]["calculation_inputs"][0]["resolved_value"], 10)
        self.assertEqual([r["quantity"] for r in evaluate([steel, volume, area | {"quantity": 20}])],
                         [20, 4, 300])

    def test_partial_overrides_estimate_and_propagates(self):
        assumption = {"id":"dim", "value":10, "unit":"m2", "justification":"Inferido por simetría",
                      "source":"Planta A", "impact":"Área preliminar", "requires_validation":True}
        partial = row("1", "m2", status="estimated", partial_kind="gross_unadjusted",
                      missing_information=["Faltan vanos"], adjustments_pending=["Descontar vanos"],
                      assumptions=[assumption])
        volume = row("2", "m3", status="calculated", formula="a*t", dependencies=["1"],
                     calculation_inputs=[var("a", None, "m2", "partida 1", dep="1"),
                                         var("t", .2, "m", "itemizado: 2")])
        r = evaluate([volume, partial])
        self.assertEqual([x["status"] for x in r], ["partial", "partial", "pending"])
        self.assertEqual(r[1]["assumptions"][0]["id"], "1:dim")
        self.assertTrue(r[1]["requires_review"])
        self.assertIn("Faltan vanos", r[1]["missing_information"][0])
        as_estimate = partial | {"partial_kind": None, "missing_information": [], "adjustments_pending":[]}
        self.assertEqual(evaluate([volume, as_estimate])[1]["status"], "estimated")

    def test_invalid_guess_circular_and_missing_row_do_not_inflate_coverage(self):
        bad = row("1", "m2", status="estimated")
        self.assertIsNone(evaluate([bad])[0]["quantity"])
        a = row("1", "m2", status="calculated", formula="b", dependencies=["2"],
                calculation_inputs=[var("b", None, "m3", "partida 2", dep="2")])
        b = row("2", "m3", status="calculated", formula="a", dependencies=["1"],
                calculation_inputs=[var("a", None, "m2", "partida 1", dep="1")])
        result = evaluate([a, b])
        self.assertTrue(all(r["status"] == "pending" and r["missing_information"] for r in result))
        self.assertIn("circular", result[0]["reason"])
        invalid_zero = row("1", "m2", status="pending", quantity=0)
        true_zero = row("1", "m2", quantity=0, evidence=[DOC | {"basis":"Ningún vano en la vista completa"}])
        self.assertIsNone(evaluate([invalid_zero])[0]["quantity"])
        self.assertEqual(evaluate([true_zero])[0]["quantity"], 0)
        self.assertRaises(ValueError, evaluate, [a, a])
