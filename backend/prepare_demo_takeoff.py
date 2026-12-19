"""Attach independent audit findings to a saved run without changing original evidence."""
import argparse
from copy import deepcopy
import json
from math import isclose
from pathlib import Path

AREA_NOTE = ("Coincide con áreas de recintos húmedos rotuladas, no confirma por sí solo "
             "cielo neto, descuentos ni sectores incluidos en la partida.")


def prepare(baseline, staged, audit):
    if baseline["scope"] != staged["scope"] or any(
        run.get("run_kind") != "live_openai" for run in (baseline, staged)
    ):
        raise ValueError("same-scope live artifacts required")
    output = deepcopy(baseline)
    by_code = {row["id"]: row for row in output["items"]}
    grouped = {row["id"]: row for row in staged["items"]}
    if len(by_code) != len(output["items"]) or set(by_code) != set(grouped):
        raise ValueError("demo artifacts do not have identical item codes")
    radier, original = grouped["3.6"], by_code["3.6"]
    outline = audit["axis_outline"]
    if (radier["status"] != "partial" or not radier.get("missing_information")
        or not radier["requires_review"] or not isclose(radier["quantity"], outline["rectangle_m2"])):
        raise ValueError("radier audit does not support the scoped partial row")
    radier = deepcopy(radier)
    radier["critical"] = True
    radier["audit_decision"] = "No valorizar: el rectángulo entre ejes no acredita la extensión del radier."
    radier["prior_quantity_status"] = original["status"]
    radier["prior_quantity"] = original["quantity"]
    output["items"] = [radier if r["id"] == "3.6" else r for r in output["items"]]
    doors = audit["door_instances"]
    unique = {r["identity"] for r in doors}
    if not audit["door_symbols_complete"] or len(unique) != len(doors):
        raise ValueError("incomplete or duplicate DXF door evidence")
    wet = audit["wet_rooms_labeled_m2_per_type"] * len(audit["published_type_levels"])
    by_code["4.11"]["independent_check"] = {
        "method": "DXF door instances", "file": audit["source"], "quantity": len(unique),
        "matches": by_code["4.11"]["quantity"] == len(unique), "element_ids": sorted(unique),
    }
    by_code["4.3"]["independent_check"] = {
        "method": "DXF labeled wet-room areas, repeated documented levels", "file": audit["source"],
        "quantity": round(wet, 6), "matches": isclose(by_code["4.3"]["quantity"], wet),
        "qualification": AREA_NOTE,
    }
    by_code["4.3"]["requires_review"] = True
    output["strategy"] = "local_demo_review_of_saved_live_runs"
    output["provenance"] = {
        "base": "saved v2 inference, unchanged except explicit demo audit notes",
        "radier": "saved staged inference, partial; geometry cross-checked independently",
        "door_and_ceiling_audit": audit["source"],
        "professional_approval": False,
        "inference_repeated_here": False,
    }
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline", type=Path)
    parser.add_argument("staged", type=Path)
    parser.add_argument("audit", type=Path)
    args = parser.parse_args()
    try:
        result = prepare(*(json.loads(p.read_text()) for p in (args.baseline, args.staged, args.audit)))
        result["provenance"]["baseline_file"] = args.baseline.name
        result["provenance"]["staged_file"] = args.staged.name
        print(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2))
    except (OSError, KeyError, ValueError, TypeError) as exc:
        parser.exit(2, f"prepare-demo: {exc}\n")


if __name__ == "__main__":
    main()
