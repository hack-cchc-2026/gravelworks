"""Write a local, offline comparison and review packet for two takeoff runs."""
import argparse
import csv
import json
from pathlib import Path

from evaluate_takeoff import STATES, evaluate

LABELS = dict(zip(STATES, ("Cubicado", "Calculado", "Estimado", "Parcial", "Pendiente")))
DETAIL = ("description", "measurement_method", "formula", "calculation_inputs",
          "dependencies", "evidence", "assumptions", "included_scope", "excluded_scope",
          "missing_information", "reason", "requires_review", "suggested_rfi",
          "partial_type", "partial_kind", "pending_adjustments", "adjustments_pending",
          "recalculation_dependents", "validation_issue")


def comparison(before, after, benchmark, work=None):
    old, new = evaluate(before, benchmark), evaluate(after, benchmark)
    if new["extra_items"] or any(row["status"] in {"missing_item", "unit_mismatch"} for row in new["items"]):
        raise ValueError("the new takeoff must cover exactly the requested item IDs and units")
    legacy = {row["id"]: row for row in old["items"]}
    detail = {row["id"].strip(): row for row in after["items"]}
    names = {row["id"]: row.get("description") for row in (work or {}).get("items", [])}
    items, review, assumptions, rfis = [], [], [], []
    for row in new["items"]:
        code, state = row["id"], row["status"]
        d = detail[code]
        fields = {field: d.get(field) for field in DETAIL}
        fields["description"] = fields["description"] or names.get(code)
        fields["requires_review"] = bool(fields["requires_review"]) or state in {"estimated", "partial", "pending"}
        full = row | fields | {"before_status": legacy[code]["status"], "before_quantity": legacy[code]["quantity"]}
        items.append(full)
        if fields["requires_review"]:
            review.append({"id": code, "status": state, "reason": fields["reason"],
                           "missing_information": fields["missing_information"]})
        if fields["assumptions"]:
            assumptions.append({"id": code, "assumptions": fields["assumptions"]})
        if fields["suggested_rfi"]:
            rfis.append({"id": code, "question": fields["suggested_rfi"]})
    return {"scope": new["scope"], "before": {k: v for k, v in old.items() if k != "items"},
            "after": {k: v for k, v in new.items() if k != "items"}, "items": items,
            "review": review, "assumptions": assumptions, "suggested_rfis": rfis}


def write_report(packet, prefix):
    def output(ext):
        return Path(f"{prefix}.{ext}")
    with output("json").open("x", encoding="utf-8") as f:
        json.dump(packet, f, ensure_ascii=False, allow_nan=False, indent=2)
        f.write("\n")
    with output("csv").open("x", encoding="utf-8-sig", newline="") as f:
        keys = ("id", "description", "unit", "before_status", "before_quantity",
                "status", "quantity", "reference_quantity", "signed_delta", "signed_delta_pct",
                "absolute_error", "absolute_error_pct", "comparisons", *DETAIL[1:])
        writer = csv.DictWriter(f, fieldnames=keys)
        writer.writeheader()
        for item in packet["items"]:
            first = next(iter(item["comparisons"]), {})
            row = item | {k: first.get(k) for k in ("signed_delta", "signed_delta_pct", "absolute_error", "absolute_error_pct")}
            row["reference_quantity"] = first.get("quantity")
            writer.writerow({k: json.dumps(row[k], ensure_ascii=False) if isinstance(row.get(k), (dict, list))
                             else row.get(k) for k in keys})
    with output("md").open("x", encoding="utf-8") as f:
        def show(metric):
            return f'{metric["count"]} ({metric["pct"]:.1f} %)' if metric["pct"] is not None else "—"
        f.write(f'# Cubicación antes y después\n\n{packet["scope"]}\n\n')
        f.write("| Estado | Antes | Después |\n|---|---:|---:|\n")
        for state in STATES:
            f.write(f'| {LABELS[state]} | {show(packet["before"]["status_counts"][state])} | {show(packet["after"]["status_counts"][state])} |\n')
        n = packet["after"]["coverage"]["required"]
        f.write(f"| Total | {n} (100 %) | {n} (100 %) |\n\n")
        f.write("| Cobertura | Antes | Después |\n|---|---:|---:|\n")
        for key, label in (("direct", "Directa"), ("verified", "Verificada"), ("complete_preliminary", "Preliminar completa"), ("usable", "Información aprovechable"), ("pending", "Pendiente")):
            f.write(f'| {label} | {show(packet["before"]["coverage_by_class"][key])} | {show(packet["after"]["coverage_by_class"][key])} |\n')
        f.write("\nEl CSV contiene diferencias por partida. No se compara una cantidad parcial con el total de referencia.\n")
        f.write("\n## Revisión de Roberto Torres\n")
        for row in packet["review"]:
            f.write(f'- {row["id"]} ({LABELS[row["status"]]}): {row["reason"] or row["missing_information"] or "revisar evidencia y criterios"}\n')
        f.write("\n## Supuestos utilizados\n")
        for row in packet["assumptions"]:
            f.write(f'- {row["id"]}: {json.dumps(row["assumptions"], ensure_ascii=False)}\n')
        f.write("\n## Consultas al mandante\n")
        for row in packet["suggested_rfis"]:
            f.write(f'- {row["id"]}: {row["question"]}\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("before", "after", "benchmark", "prefix"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--work", type=Path)
    args = parser.parse_args()
    def load(path):
        return json.loads(path.read_text(encoding="utf-8")) if path else None
    packet = comparison(load(args.before), load(args.after), load(args.benchmark), load(args.work))
    write_report(packet, args.prefix)


if __name__ == "__main__":
    main()
