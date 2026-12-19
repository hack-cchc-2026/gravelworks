"""Run view calibration from structured evidence without a model or service."""
import argparse
from dataclasses import asdict
import json
from math import dist, isfinite
from pathlib import Path
import sys

from extraction_adapter import ViewRender, to_calibration_payload
from scale_calibration import Calibration, Dimension, calibrate


def _object(value):
    if not isinstance(value, dict):
        raise ValueError("expected a JSON object")
    return value


def _text(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError("expected nonempty text")
    return value


def _number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError("expected a number")
    result = float(value)
    if not isfinite(result):
        raise ValueError("expected a finite number")
    return result


def _point(value):
    if not isinstance(value, list) or len(value) != 2:
        raise ValueError("expected a pixel pair [x, y]")
    return (_number(value[0]), _number(value[1]))


def _dimension(data):
    data = _object(data)
    unit = data.get("unit")
    if unit is not None and not isinstance(unit, str):
        raise ValueError("unit must be a string or null")
    return Dimension(
        _text(data["view_id"]),
        _point(data["start"]),
        _point(data["end"]),
        _number(data["value"]),
        unit,
    )


def evaluate_evidence(payload, *, tolerance):
    """Evaluate a single render; missing or disputed scale produces no length."""
    payload = _object(payload)
    source = _object(payload["source"])
    _text(source["document"])
    _text(source["render_id"])
    primary = payload.get("primary")
    control = payload.get("control")
    if primary is None:
        result = Calibration(_text(payload["view_id"]), None, "missing_scale")
    else:
        result = calibrate(
            _dimension(primary), _dimension(control) if control is not None else None,
            tolerance=tolerance,
        )
    lengths = []
    for sample in payload.get("lengths", []):
        sample = _object(sample)
        length = dist(_point(sample["start"]), _point(sample["end"]))
        if not isfinite(length):
            raise ValueError("invalid pixel length")
        sample_view = _text(sample["view_id"])
        reason = result.reason if sample_view == result.view_id else "view_mismatch"
        meters = None if reason else length * result.meters_per_pixel
        if meters is not None and not isfinite(meters):
            raise ValueError("invalid measured length")
        lengths.append({"id": _text(sample["id"]), "meters": meters, "reason": reason})
    review = result.reason is not None or any(item["reason"] for item in lengths)
    return {
        "source": source, "status": "review_required" if review else "calibrated",
        "calibration": asdict(result), "lengths": lengths,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("evidence", help="JSON path or - for stdin")
    parser.add_argument("--tolerance", type=float, required=True)
    parser.add_argument("--normalized", action="store_true", help="use normalized extraction schema v1")
    args = parser.parse_args()
    try:
        raw = sys.stdin.read() if args.evidence == "-" else Path(args.evidence).read_text(encoding="utf-8")
        payload = json.loads(raw)
        if args.normalized:
            payload = to_calibration_payload(
                ViewRender(**_object(payload["render"])), payload["extraction"],
                evidence_type=payload["evidence_type"],
            )
        result = evaluate_evidence(payload, tolerance=args.tolerance)
    except (ValueError, KeyError, TypeError, OverflowError, OSError) as exc:
        print(json.dumps({"status": "invalid_input", "reason": str(exc)}))
        return 2
    print(json.dumps(result, indent=2, allow_nan=False))
    return 0 if result["status"] == "calibrated" else 1


if __name__ == "__main__":
    raise SystemExit(main())
