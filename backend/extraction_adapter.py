"""Convert normalized extractor evidence to calibrated-view input.

This module does not call a model. A caller supplies the exact render context
and a validated response from a model, OCR pipeline or manual fixture.
"""
from dataclasses import dataclass
from math import isfinite
from typing import Mapping


@dataclass(frozen=True)
class ViewRender:
    document: str
    page: int
    view_id: str
    render_id: str
    width_px: int
    height_px: int

    def __post_init__(self):
        for field in ("document", "view_id", "render_id"):
            value = getattr(self, field)
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"invalid {field}")
        for field in ("page", "width_px", "height_px"):
            value = getattr(self, field)
            if type(value) is not int or value <= 0:
                raise ValueError(f"invalid {field}")

    def pixel_point(self, value):
        if not isinstance(value, list) or len(value) != 2:
            raise ValueError("expected [x, y] normalized to the exact view render")
        for point in value:
            if type(point) not in (int, float) or not 0 <= point <= 1:
                raise ValueError("coordinate outside [0, 1]")
        return [value[0] * self.width_px, value[1] * self.height_px]


def _record(value):
    if not isinstance(value, Mapping):
        raise ValueError("expected an object")
    return value


def _number(value):
    if type(value) not in (int, float) or not isfinite(value) or value <= 0:
        raise ValueError("expected a positive finite dimension")
    return value


def to_calibration_payload(render: ViewRender, raw, *, evidence_type: str):
    """The model cannot change the originating page, crop or pixel dimensions."""
    raw = _record(raw)
    if type(raw.get("schema_version")) is not int or raw["schema_version"] != 1:
        raise ValueError("unsupported extraction schema")
    if evidence_type not in ("manual", "ocr", "model"):
        raise ValueError("invalid evidence type")
    if raw.get("render_id") != render.render_id:
        raise ValueError("evidence is from a different render")

    audit = {}
    def convert(role):
        item = raw.get(role)
        if item is None:
            return None
        item = _record(item)
        label = item.get("label")
        if not isinstance(label, str) or not label.strip():
            raise ValueError(f"missing label: {role}")
        unit = item.get("unit")
        if unit is not None and unit not in ("m", "cm", "mm"):
            raise ValueError(f"unsupported unit: {role}")
        audit[role] = label
        return {
            "view_id": render.view_id, "start": render.pixel_point(item["start_norm"]),
            "end": render.pixel_point(item["end_norm"]), "value": _number(item["value"]),
            "unit": unit,
        }

    primary, control = convert("primary"), convert("control")
    measurements = raw.get("lengths", [])
    if not isinstance(measurements, list):
        raise ValueError("lengths must be an array")
    lengths = []
    for item in measurements:
        item = _record(item)
        lengths.append({
            "id": item["id"], "view_id": render.view_id,
            "start": render.pixel_point(item["start_norm"]),
            "end": render.pixel_point(item["end_norm"]),
        })
    return {
        "source": {
            "document": render.document, "page": render.page, "render_id": render.render_id,
            "evidence_type": evidence_type, "dimension_labels": audit,
        },
        "view_id": render.view_id, "primary": primary, "control": control, "lengths": lengths,
    }
