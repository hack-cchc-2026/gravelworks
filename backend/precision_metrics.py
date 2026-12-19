"""Offline paired comparison: same reference rows before/after, stratified by quality."""
import argparse
import json
from pathlib import Path
from statistics import median

from evaluate_takeoff import evaluate

CLASSES = {"verified": ("measured", "calculated"), "estimated": ("estimated",)}
TOLERANCES = (1, 5, 10)


def summary(values):
    if not values:
        return {"n": 0, "median_abs_pct": None, "within": {str(p): 0 for p in TOLERANCES}}
    return {"n": len(values), "median_abs_pct": median(values),
            "within": {str(p): sum(v <= p for v in values) for p in TOLERANCES}}


def eligible(packet, states):
    return {(r["id"], c["reference_id"]): c["absolute_error_pct"]
            for r in packet["items"] if r["status"] in states
            for c in r["comparisons"] if c["absolute_error_pct"] is not None}


def compare(before, after, reference, non_comparable=()):
    old, new = evaluate(before, reference), evaluate(after, reference)
    comparison = {}
    excluded = frozenset(non_comparable)
    for label, statuses in CLASSES.items():
        a, b = ({k: v for k, v in eligible(e, statuses).items() if k[0] not in excluded}
                for e in (old, new))
        common = sorted(a.keys() & b.keys())
        comparison[label] = {"before_all": summary(list(a.values())), "after_all": summary(list(b.values())),
                             "paired_before": summary([a[k] for k in common]),
                             "paired_after": summary([b[k] for k in common]), "paired_keys": common}
    groups = after.get("groups", [])
    failed_attempts = after.get("previous_failed_attempts", [])
    usage = [g["usage"] for g in groups + failed_attempts if "usage" in g]
    return {"scope": new["scope"], "denominator": new["coverage"]["required"],
            "before_coverage": old["coverage_by_class"], "after_coverage": new["coverage_by_class"],
            "comparison": comparison, "non_comparable_item_ids": sorted(excluded),
            "execution_seconds": after.get("seconds"),
            "groups": groups, "previous_failed_attempts": failed_attempts,
            "earlier_wall_seconds": after.get("earlier_wall_seconds"), "usage_observed": {k: sum(u.get(k, 0) for u in usage)
               for k in ("input_tokens", "output_tokens", "total_tokens")} if usage else None,
            "groups_with_usage": len(usage), "cost": None,
            "zero_full_reference": "absolute difference only; not included in percentage denominators",
            "limit": "Reference is a synthetic budget and does not establish equal trade scope for every row."}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    parser.add_argument("reference", type=Path)
    parser.add_argument("--non-comparable", action="append", default=[], help="known disputed scope; repeats")
    args = parser.parse_args()
    print(json.dumps(compare(*(json.loads(p.read_text()) for p in (
        args.before, args.after, args.reference)), non_comparable=args.non_comparable),
        ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
