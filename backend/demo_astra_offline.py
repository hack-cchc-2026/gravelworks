"""Reproduce the Río Negro integration check locally without calling a model."""
import argparse
import hashlib
import json
from pathlib import Path

from astra_baseline import DEFAULT_MODEL, allowed_pdfs, estimate
from evaluate_takeoff import evaluate

BACKEND = Path(__file__).resolve().parent
FIXTURES = BACKEND / "fixtures"
OWNER_ROOT = (BACKEND.parent / "data" / "Rio-Negro_y_Chaiten" /
              "GravelWorks-MercadoPublico" / "656-33-O125_Rio-Negro" / "mandante")


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def validate_case(work, benchmark):
    """A demo measures every requested item against the same declared scope."""
    if work["scope"] != benchmark["scope"]:
        raise ValueError("demo input and evaluation scope differ")
    work_items = {item["id"]: item["unit"] for item in work["items"]}
    required = {item["id"]: item["unit"] for item in benchmark["items"]}
    if work_items != required or len(required) != len(benchmark["items"]):
        raise ValueError("demo evaluation must declare all requested item IDs and units")


def run(owner_root):
    work = load_json(FIXTURES / "rio_negro_astra_work.json")
    benchmark = load_json(FIXTURES / "rio_negro_takeoff_benchmark.json")
    validate_case(work, benchmark)
    pdfs = allowed_pdfs(owner_root, work["public_plan_pdfs"])
    files = []
    for pdf in pdfs:
        with pdf.open("rb") as f:
            fingerprint = hashlib.file_digest(f, "sha256").hexdigest()
        files.append({"file": pdf.name, "bytes": pdf.stat().st_size, "sha256": fingerprint})
    answer = load_json(FIXTURES / "rio_negro_astra_simulated.json")
    result = estimate(work, answer, {pdf.name for pdf in pdfs}, "offline_simulation", DEFAULT_MODEL)
    return {
        "notice": "Simulación sin API ni modelo: no mide rendimiento de Astra.",
        "input": {"scope": work["scope"], "pdfs": files,
                  "requested_items": len(work["items"])},
        "reference_note": benchmark["note"],
        "estimate": result,
        "evaluation": evaluate(result, benchmark),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--owner-root", type=Path, default=OWNER_ROOT)
    args = parser.parse_args()
    try:
        print(json.dumps(run(args.owner_root), ensure_ascii=False, allow_nan=False, indent=2))
    except (OSError, KeyError, TypeError, ValueError, AttributeError) as exc:
        parser.exit(2, f"demo-astra-offline: {exc}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
