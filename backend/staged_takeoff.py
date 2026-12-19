"""Run bounded, independent takeoff tasks and reconcile their results across groups."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import file_digest
import json
import os
from pathlib import Path
from time import monotonic

from astra_baseline import DEFAULT_MODEL, _index, allowed_pdfs, build_request, call_responses
from rich_takeoff import ROW, resolve

MAX_ITEMS_PER_TASK = 9

# Chapter grouping only; quantities, floors and geometry always come from evidence.
GROUPS = {
    "ground_structure": (("1", "2", "3"), ("ARQ-", "EST-")),
    "architecture": (("4",), ("ARQ-", "EST-", "SAN-")),
    "services": (("5", "6", "7"), ("ARQ-", "SAN-", "ELE-")),
    "site": (("8",), ("ARQ-", "EST-", "SAN-", "ELE-", "URB-", "CIV-")),
}


def fingerprint(path):
    with path.open("rb") as file:
        return file_digest(file, "sha256").hexdigest()


def inventory(paths):
    # Classify known sheet prefixes, with unknown material left available to all groups.
    recognized = set(p for _, prefixes in GROUPS.values() for p in prefixes)
    return [{"file": p.name, "path": p, "sha256": fingerprint(p), "bytes": p.stat().st_size,
             "prefix": next((prefix for prefix in sorted(recognized) if p.name.upper().startswith(prefix)), None)}
            for p in paths]


def plan(work, paths):
    manifest = inventory(paths)
    tasks = {}
    for item in _index(work).values():
        chapter = item["id"].split(".")[0]
        name = next((name for name, (chapters, _) in GROUPS.items() if chapter in chapters), "other")
        tasks.setdefault(name, []).append(item)
    workplan = []
    for name, items in tasks.items():
        prefixes = GROUPS.get(name, ((), ()))[1]
        selected = [f["path"] for f in manifest if not prefixes or f["prefix"] is None
                    or f["prefix"] in prefixes] or list(paths)
        for start in range(0, len(items), MAX_ITEMS_PER_TASK):
            label = name if len(items) <= MAX_ITEMS_PER_TASK else f"{name}-{start // MAX_ITEMS_PER_TASK + 1:02}"
            workplan.append((label, work | {"items": items[start:start + MAX_ITEMS_PER_TASK]}, selected))
    return manifest, workplan


def execute(work, paths, key, model=DEFAULT_MODEL, transport=call_responses, resume=None):
    retained, earlier_groups, earlier_inventory = [], [], []
    assigned = work
    if resume:
        if resume.get("scope") != work.get("scope") or resume.get("model") != model:
            raise ValueError("resume scope or model differs")
        earlier_groups = [g for g in resume["groups"] if g["state"] == "complete"]
        earlier_inventory = resume.get("inventory", [])
        retry_ids = {id for g in resume["groups"] if g["state"] == "failed" for id in g["item_ids"]}
        if not retry_ids or len({r["id"] for r in resume["items"]}) != len(work["items"]):
            raise ValueError("no retryable tasks, or resume has incompatible item IDs")
        assigned = work | {"items": [r for r in work["items"] if r["id"] in retry_ids]}
        retained = [{k: r[k] for k in ROW["properties"]} for r in resume["items"] if r["id"] not in retry_ids]
        # Rehydrate only directly declared assumptions; inherited ones are rebuilt through the graph.
        for row in retained:
            row["assumptions"] = [a for a in row["assumptions"] if ":" not in a["id"]]
    manifest, tasks = plan(assigned, paths)
    if resume and {r["file"]:r["sha256"] for r in resume["source_manifest"]} != {r["file"]:r["sha256"] for r in manifest}:
        raise ValueError("resume PDF inputs differ")
    started = monotonic()

    def group(task):
        label, part, documents = task
        start = monotonic()
        req = build_request(part, documents, model, rich=True)
        req["max_output_tokens"] = 12500
        req["instructions"] += """
Tarea acotada por especialidad. Conserva la identidad de elementos y niveles
en las ubicaciones, y deja explícito cuando una planta tipo no identifica
todos los niveles que repiten. No asumas alcance completo si una alternativa
razonable de inclusión cambia la cantidad: si hay un subtotal trazable usa
partial y explica la discrepancia y una consulta. Un elemento visible en dos
vistas debe contribuir una sola vez. Los criterios trazables prevalecen:
bases/EETT, NCh 353 si fue provista, luego criterio de constructora si fue provisto.
"""
        item_ids = {row["id"] for row in part["items"]}
        names = {p.name for p in documents}
        meta = {"group": label, "item_ids": [row["id"] for row in part["items"]],
                "documents": [p.name for p in documents]}
        try:
            raw = transport(req, key, telemetry=meta)
            seen = set()
            for row in raw["items"]:
                code = row["id"]
                if code in seen or code not in item_ids:
                    raise ValueError("identidad duplicada o fuera del grupo")
                seen.add(code)
                if any(e["file"] not in names for e in row["evidence"]):
                    row["status"] = "pending"
                    row["quantity"] = None
                    row["reason"] = "La extracción citó una lámina no incluida en su tarea."
                    row["missing_information"] = ["Evidencia verificable dentro de la tarea."]
                    row["evidence"] = [e for e in row["evidence"] if e["file"] in names]
            meta["returned"] = len(seen)
            meta["state"] = "complete"
        except (ValueError, KeyError, TypeError, AttributeError, OSError) as exc:
            meta["state"] = "failed"
            print_error = " ".join(str(exc).split())
            meta["error"] = print_error[:240]
            raw = {"items": [
                {"id": row["id"], "unit": row["unit"], "status": "pending", "quantity": None,
                 "reason": f"Tarea {label} falló: {meta['error']}",
                 "missing_information": ["Reejecutar la tarea con sus fuentes."],
                 "evidence": []} for row in part["items"]
            ]}
        meta["seconds"] = round(monotonic() - start, 3)
        return raw, meta

    with ThreadPoolExecutor(max_workers=3) as pool:
        groups = list(pool.map(group, tasks))
    if not any(meta["state"] == "complete" for _, meta in groups):
        raise ValueError("todas las tareas fallaron: " + "; ".join(m["error"] for _, m in groups))
    raw = {"items": retained + [row for reply, _ in groups for row in reply["items"]]}
    model_inventory = {r["file"]: r for r in earlier_inventory}
    for reply, meta in groups:
        for row in reply.get("inventory", []):
            if row["file"] in meta["documents"]:
                entry = model_inventory.setdefault(row["file"], {"file": row["file"],
                                       "discipline": row["discipline"], "facts": []})
                entry["facts"] = list(dict.fromkeys(entry["facts"] + row["facts"]))
    result = {"scope": work["scope"], "run_kind": "live_openai",
              "model": model, "contract_version": 2, "strategy": "bounded_specialty_tasks_v1",
              "inventory": list(model_inventory.values()),
              "source_manifest": [{k: v for k, v in row.items() if k != "path"} for row in manifest],
              "groups": earlier_groups + [meta for _, meta in groups],
              "previous_failed_attempts": [g for g in resume["groups"] if g["state"] == "failed"] if resume else [],
              "seconds": round(monotonic() - started, 3),
              "earlier_wall_seconds": resume.get("seconds") if resume else None,
              "items": resolve(work, raw, {p.name for p in paths})}
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("work", type=Path)
    parser.add_argument("--owner-root", required=True, type=Path)
    parser.add_argument("--plan-only", action="store_true")
    parser.add_argument("--resume", type=Path)
    args = parser.parse_args()
    try:
        work = json.loads(args.work.read_text())
        paths = allowed_pdfs(args.owner_root, work["public_plan_pdfs"])
        if args.plan_only:
            _, tasks = plan(work, paths)
            result = {"scope": work["scope"], "groups": [
                {"group": name, "items": [row["id"] for row in part["items"]],
                 "documents": [p.name for p in docs]} for name, part, docs in tasks]}
        else:
            key = os.environ.get("GRAVELWORKS_OPENAI_API_KEY")
            if not key:
                raise ValueError("no separately authorized GravelWorks API key configured")
            resume = json.loads(args.resume.read_text()) if args.resume else None
            if resume and resume["work_sha256"] != fingerprint(args.work):
                raise ValueError("resume work order differs")
            result = execute(work, paths, key, resume=resume)
        result["work_sha256"] = fingerprint(args.work)
        print(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2))
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        parser.exit(2, f"staged-takeoff: {exc}\n")


if __name__ == "__main__":
    main()
