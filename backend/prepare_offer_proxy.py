"""Inspect offer comparisons locally; promotion to evaluable references is explicit."""
import argparse
import csv
import json
from math import isfinite
from pathlib import Path
from statistics import median

PROFILES = {
    "rio-negro": ("codigo", "unidad_mandante",
                  (("oferta-publicada", "cantidad_oferente_publicada", "unidad_oferente"),)),
    "favet": ("partida", "unidad",
              (("CA-PDF", "cantidad_CA_PDF", "unidad"), ("Espina-XLSX", "cantidad_Espina_XLSX", "unidad"))),
}
_UNITS = {"m": "ml", "ml": "ml", "m2": "m²", "m²": "m²", "m3": "m³", "m³": "m³",
          "un": "un", "unidad": "un"}


def normalize_unit(raw):
    value = raw.strip().lower()
    return _UNITS.get(value, value)


def parse_quantity(text):
    if text is None or not text.strip():
        return None
    value = float(text.strip())
    if not isfinite(value) or value < 0:
        raise ValueError("invalid offer quantity")
    return value


def inspect(profile, csv_path):
    code_key, unit_key, specs = PROFILES[profile]
    total = 0
    rows = {}
    with csv_path.open(encoding="utf-8-sig", newline="") as source:
        records = csv.DictReader(source)
        required = {code_key, unit_key, *(key for _, value, unit in specs for key in (value, unit))}
        if not required <= set(records.fieldnames or ()):
            raise ValueError("CSV format does not match the requested profile")
        for row in records:
            total += 1
            code, unit = row[code_key].strip(), normalize_unit(row[unit_key])
            if not code or not unit or code in rows:
                raise ValueError(f"missing or duplicate item: {code!r}")
            quantities = {
                name: parse_quantity(row[value])
                for name, value, offered_unit in specs
                if normalize_unit(row[offered_unit]) == unit
            }
            quantities = {name: q for name, q in quantities.items() if q is not None}
            values = list(quantities.values())
            rows[code] = {"id": code, "unit": unit, "quantities": quantities,
                          "n": len(values),
                          "spread": ({
                              "min": min(values), "median": median(values), "max": max(values),
                              "range": max(values) - min(values),
                          } if len(values) >= 2 else None)}
    return {"profile": profile, "match_level": "item_code_and_unit_only",
            "is_ground_truth": False, "n_items": total,
            "n_multi_offer_items": sum(r["n"] >= 2 for r in rows.values()),
            "items": list(rows.values())}


def promote(report, review):
    """Review is external evidence that explicitly names same-scope, same-revision rows."""
    scope = review.get("scope")
    if (not isinstance(scope, str) or not scope.strip() or
            not isinstance(review.get("scope_basis"), str) or not review["scope_basis"].strip()):
        raise ValueError("review must state scope and why the item/scope/revision match is valid")
    by_code = {r["id"]: r for r in report["items"]}
    required = review["required_item_ids"]
    verified = review["verified_offer_item_ids"]
    if (not required or len(required) != len(set(required)) or
            not set(required) <= by_code.keys() or len(verified) != len(set(verified)) or
            not set(verified) <= set(required)):
        raise ValueError("invalid reviewed item IDs")
    references = {}
    for code in verified:
        row = by_code[code]
        for name, quantity in row["quantities"].items():
            references.setdefault(name, []).append({"id": code, "unit": row["unit"], "quantity": quantity})
    return {"scope": scope, "scope_basis": review["scope_basis"],
            "items": [{"id": code, "unit": by_code[code]["unit"]} for code in required],
            "references": [{"id": name, "kind": "offer", "scope": scope, "items": rows}
                           for name, rows in references.items()]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("profile", choices=sorted(PROFILES))
    parser.add_argument("comparison_csv", type=Path)
    parser.add_argument("--review", type=Path,
                        help="optional scope/revision review; without it, diagnostic only")
    args = parser.parse_args()
    try:
        report = inspect(args.profile, args.comparison_csv)
        if args.review:
            report = promote(report, json.loads(args.review.read_text(encoding="utf-8")))
        print(json.dumps(report, ensure_ascii=False, allow_nan=False, indent=2))
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        parser.exit(2, f"prepare-offer-proxy: {exc}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
