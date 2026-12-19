"""Measure coverage and agreement without treating bidder offers as ground truth."""
import argparse
import json
from math import isfinite
from pathlib import Path
from statistics import median

_UNITS = {"m": "ml", "ml": "ml", "m2": "m²", "m²": "m²",
          "m3": "m³", "m³": "m³", "un": "un", "unidad": "un"}


STATES = ("measured", "calculated", "estimated", "partial", "pending")
COMPLETE = frozenset(STATES[:3])


def _unit(value):
    return _UNITS.get(value.strip().lower(), value.strip().lower())


def _number(value):
    if type(value) not in (int, float) or not isfinite(value) or value < 0:
        raise ValueError("quantity must be a finite nonnegative number or null")
    return value


def _index(rows):
    result = {}
    for row in rows:
        code = row["id"].strip()
        if not code or code in result:
            raise ValueError(f"duplicate or empty item id: {code!r}")
        key = _unit(row["unit"])
        if not key:
            raise ValueError("empty unit")
        q = row.get("quantity")
        result[code] = key, _number(q) if q is not None else None, row.get("status")
    return result


def evaluate(estimate, benchmark):
    declared = _index(benchmark["items"])
    measured = _index(estimate["items"])
    scope = benchmark["scope"]
    if not isinstance(scope, str) or not scope.strip() or scope != estimate["scope"]:
        raise ValueError("scope mismatch: benchmark and estimate must cover the same revision and scope")
    sources = benchmark.get("references", [])
    identifiers = set()
    observed = {}
    for ref in sources:
        name, kind = ref["id"], ref["kind"]
        if not name or name in identifiers or kind not in ("offer", "independent"):
            raise ValueError("reference ID must be unique and kind must be offer or independent")
        identifiers.add(name)
        if ref["scope"] != scope:
            raise ValueError(f"scope mismatch for reference {name}")
        observed[name] = kind, _index(ref["items"])

    rows = []
    for code, (unit, _, _) in declared.items():
        candidate = measured.get(code)
        quantity = None
        if candidate is None:
            state = "missing_item"
        elif candidate[0] != unit:
            state = "unit_mismatch"
        elif candidate[2] not in STATES[:-1] or candidate[1] is None:
            state = "pending"
        else:
            quantity = candidate[1]
            state = candidate[2]
        comparisons = []
        offers = []
        for name, (kind, quantities) in observed.items():
            entry = quantities.get(code)
            if entry is None or entry[0] != unit or entry[1] is None:
                continue
            ref = entry[1]
            if kind == "offer":
                offers.append(ref)
            delta = quantity - ref if state in COMPLETE else None
            comparisons.append({"reference_id": name, "kind": kind, "quantity": ref,
                                "estimate_status": state, "signed_delta": delta, "absolute_error": None if delta is None else abs(delta),
                                "signed_delta_pct": delta / ref * 100 if delta is not None and ref else None,
                                "absolute_error_pct": abs(delta) / ref * 100 if delta is not None and ref else None})
        spread = {"n": len(offers)}
        if len(offers) >= 2:
            spread |= {"min": min(offers), "median": median(offers), "max": max(offers)}
        offer_status = ("no_comparable_offer" if not offers else
                        "estimate_not_measured" if state not in COMPLETE else "compared")
        rows.append({"id": code, "unit": unit, "status": state, "quantity": quantity,
                     "comparisons": comparisons, "offer_spread": spread,
                     "offer_comparison_status": offer_status})
    counts = dict.fromkeys(STATES, 0)
    for row in rows:
        state = row["status"]
        counts[state if state in STATES else "pending"] += 1
    count = counts["measured"]
    total = len(rows)
    def fraction(number):
        return {"count": number, "pct": number / total * 100 if total else None}
    verified = count + counts["calculated"]
    preliminary = verified + counts["estimated"]
    detail = {item["id"].strip(): item for item in estimate["items"]}
    for row in rows:
        given = detail.get(row["id"], {})
        row["pending_reason"] = given.get("reason") if row["status"] == "pending" else None
    by_reference = []
    for name, (kind, _) in observed.items():
        comparisons = [c for row in rows for c in row["comparisons"] if c["reference_id"] == name]
        errors = [c["absolute_error_pct"] for c in comparisons if c["absolute_error_pct"] is not None]
        by_class = {}
        for key, states in (("verified", {"measured", "calculated"}), ("estimated", {"estimated"})):
            included = [c for c in comparisons if c["estimate_status"] in states and c["absolute_error"] is not None]
            pct = [c["absolute_error_pct"] for c in included if c["absolute_error_pct"] is not None]
            by_class[key] = {"compared_quantities": len(included), "median_absolute_error_pct": median(pct) if pct else None}
        by_reference.append({"id": name, "kind": kind, "comparable_references": len(comparisons),
                             "compared_quantities": sum(c["absolute_error"] is not None for c in comparisons),
                             "percentage_error_items": len(errors),
                             "median_absolute_error_pct": median(errors) if errors else None,
                             "by_estimate_class": by_class})
    run_kind = estimate.get("run_kind") or "not_declared"
    return {"scope": scope, "run_kind": run_kind,
            "is_model_performance": run_kind == "live_openai", "references": by_reference,
            "coverage": {"measured": count, "required": len(rows),
                         "pct": count / len(rows) * 100 if rows else None},
            "status_counts": {state: fraction(counts[state]) for state in STATES},
            "coverage_by_class": {
                "direct": fraction(count), "verified": fraction(verified),
                "complete_preliminary": fraction(preliminary),
                "usable": fraction(preliminary + counts["partial"]),
                "pending": fraction(counts["pending"]),
            },
            "offer_evaluation": {
                "items_with_comparable_offers": sum(row["offer_spread"]["n"] > 0 for row in rows),
                "items_compared": sum(row["offer_comparison_status"] == "compared" for row in rows),
                "items_without_comparable_offers": sum(row["offer_spread"]["n"] == 0 for row in rows),
            },
            "items": rows, "extra_items": sorted(measured.keys() - declared.keys())}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("estimate", type=Path)
    parser.add_argument("benchmark", type=Path)
    args = parser.parse_args()
    try:
        output = evaluate(json.loads(args.estimate.read_text(encoding="utf-8")),
                          json.loads(args.benchmark.read_text(encoding="utf-8")))
        print(json.dumps(output, ensure_ascii=False, allow_nan=False, indent=2))
    except (OSError, ValueError, KeyError, TypeError, OverflowError, AttributeError) as exc:
        parser.exit(2, f"evaluate: {exc}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
