"""Local takeoff from a normalized evidence file and an explicit work item list."""
import argparse
import json
from pathlib import Path

from calibrate_view import evaluate_evidence
from extraction_adapter import ViewRender, to_calibration_payload
from scale_calibration import Calibration
from takeoff_bridge import Element, load_reference, measure


def run(engine, envelope, manifest, tolerance):
    render = ViewRender(**envelope["render"])
    payload = to_calibration_payload(render, envelope["extraction"],
                                     evidence_type=envelope["evidence_type"])
    cal_output = evaluate_evidence(payload, tolerance=tolerance)
    calibration = Calibration(**cal_output["calibration"])
    rows = []
    seen = set()
    scope = manifest["scope"]
    if not isinstance(scope, str) or not scope.strip():
        raise ValueError("scope is required")
    for item in manifest["items"]:
        item_id = item["id"]
        if not isinstance(item_id, str) or not item_id.strip() or item_id in seen:
            raise ValueError("item IDs must be nonempty and unique")
        seen.add(item_id)
        if item.get("pending_reason"):
            if item.get("elements"):
                raise ValueError("a pending item cannot also supply geometry")
            rows.append({"id": item_id, "quantity": None, "unit": item["unit"],
                         "status": "pending", "reason": item["pending_reason"]})
            continue
        elements = [
            Element(e["id"], render.render_id,
                    tuple(tuple(render.pixel_point(p)) for p in e["points_norm"]),
                    tuple(tuple(tuple(render.pixel_point(p)) for p in ring)
                          for ring in e.get("cutouts_norm", [])))
            for e in item.get("elements", [])
        ]
        result = measure(engine, render, calibration, item["metric"], elements,
                         calibration_render_id=cal_output["source"]["render_id"],
                         depth_m=item.get("depth_m"))
        if result.unit != item["unit"]:
            raise ValueError(f"requested unit differs from measurement rule: {item_id}")
        rows.append({"id": item_id, "quantity": result.quantity, "unit": result.unit,
                     "status": "measured" if result.quantity is not None and result.reason is None else "pending",
                     "reason": result.reason, "warnings": result.warnings,
                     "element_ids": [e.element_id for e in elements]})
    return {"scope": scope, "source": cal_output["source"],
            "calibration": cal_output["calibration"], "items": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", type=Path)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--tolerance", type=float, required=True)
    args = parser.parse_args()
    try:
        result = run(load_reference(), json.loads(args.evidence.read_text(encoding="utf-8")),
                     json.loads(args.manifest.read_text(encoding="utf-8")), args.tolerance)
        print(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2))
    except (ModuleNotFoundError, OSError, ValueError, KeyError, TypeError, OverflowError) as exc:
        parser.exit(2, f"takeoff: {exc}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
