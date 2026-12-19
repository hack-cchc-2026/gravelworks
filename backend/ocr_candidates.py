"""Build reviewable dimension-label candidates from pdf_ocr.swift JSON.

OCR boxes describe the ink of a text label, never the endpoints of a dimension
line. A separate, explicitly confirmed source for endpoints is required.
"""
import argparse
from decimal import Decimal
import json
from math import isfinite
from pathlib import Path
import re

_LENGTH = re.compile(r"(?P<value>\d+(?:[.,]\d+)?)\s*(?P<unit>mm|cm|m)?", re.I)
_SCALE = re.compile(r"(?:escala\s*)?1\s*[:/]\s*([1-9]\d*)", re.I)
_UNITS = {"m", "cm", "mm"}


def parse_labels(ocr, *, declared_unit=None, min_confidence=0.55):
    """Never infer a drawing unit from a ratio, a title block, or another label."""
    if declared_unit is not None and declared_unit not in _UNITS:
        raise ValueError("declared_unit must be a verified m, cm, or mm")
    if not isfinite(min_confidence) or not 0 <= min_confidence <= 1:
        raise ValueError("invalid OCR confidence threshold")
    result = []
    for index, token in enumerate(ocr["tokens"]):
        text = token["text"].strip()
        confidence = token["confidence"]
        box = token["box"]
        if (not isinstance(box, list) or len(box) != 4
                or any(type(value) not in (int, float) or not 0 <= value <= 1 for value in box)
                or min(box[2:]) <= 0 or box[0] + box[2] > 1.000001
                or box[1] + box[3] > 1.000001):
            raise ValueError(f"invalid OCR box for token {index}")
        if type(confidence) not in (int, float) or not 0 <= confidence <= 1:
            raise ValueError(f"invalid OCR confidence for token {index}")
        scale = _SCALE.fullmatch(text)
        length = _LENGTH.fullmatch(text)
        if not scale and not length:
            continue
        item = {"id": f"token-{index}", "label": text, "box": box, "confidence": confidence}
        if scale:
            item |= {"kind": "printed_ratio", "ratio_denominator": int(scale[1]),
                     "reason": "ratio_is_not_calibration"}
        else:
            label = length["value"]
            parts = re.split("[.,]", label)
            ambiguous = len(parts) == 2 and len(parts[1]) == 3 and int(parts[0]) != 0
            unit = (length["unit"] or "").lower() or declared_unit
            value = float(Decimal(label.replace(",", "."))) if not ambiguous else None
            reason = ("low_confidence" if confidence < min_confidence else
                      "ambiguous_number" if ambiguous else
                      "unverified_unit" if unit is None else
                      "invalid_dimension" if not isfinite(value) or value <= 0 else None)
            item |= {"kind": "length_label", "unit": unit,
                     "value": value if reason is None else None,
                     "reason": reason or "missing_verified_endpoints"}
        result.append(item)
    return {"page": ocr["page"], "candidates": result}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ocr_json", type=Path)
    parser.add_argument("--declared-unit", choices=sorted(_UNITS),
                        help="only if an external source verifies units for this view")
    parser.add_argument("--min-confidence", type=float, default=0.55)
    args = parser.parse_args()
    try:
        result = parse_labels(json.loads(args.ocr_json.read_text(encoding="utf-8")),
                              declared_unit=args.declared_unit, min_confidence=args.min_confidence)
        print(json.dumps(result, ensure_ascii=False, allow_nan=False, indent=2))
    except (OSError, ValueError, TypeError, KeyError, OverflowError) as exc:
        parser.exit(2, f"ocr-candidates: {exc}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
