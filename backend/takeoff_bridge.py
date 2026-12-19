"""Convert approved pixel geometry to the reference takeoff_quant engine.

The caller provides the reference engine (or imports it through load_reference).
This bridge does not infer geometries, scope, thickness, or measurement rules.
"""
from dataclasses import dataclass
from importlib import import_module
from math import isfinite
from typing import Literal

from extraction_adapter import ViewRender
from scale_calibration import Calibration

Metric = Literal["length", "area_gross", "area_net", "volume_gross", "count"]
PxPoint = tuple[float, float]
_RULES = {
    "length": ("linear", "line", "lineLength", "LM", "ml", 2),
    "area_gross": ("area", "polygon", "areaNoBackouts", "SM", "m²", 3),
    "area_net": ("area", "polygon", "areaBackouts", "SM", "m²", 3),
    "volume_gross": ("area", "polygon", "volume", "M3", "m³", 3),
    "count": ("count", "countItem", "count", "EA", "un", 1),
}


@dataclass(frozen=True)
class Element:
    element_id: str
    render_id: str
    points: tuple[PxPoint, ...]
    cutouts: tuple[tuple[PxPoint, ...], ...] = ()


@dataclass(frozen=True)
class Measurement:
    quantity: float | None
    unit: str
    reason: str | None
    warnings: tuple[str, ...] = ()


def load_reference():
    return import_module("takeoff_quant")


def measure(engine, render: ViewRender, calibration: Calibration,
            metric: Metric, elements: list[Element], *, calibration_render_id: str,
            depth_m: float | None = None):
    """Measure one explicit rule in one view; pass no assumed scale or depth."""
    kind, shape_type, qtype, uom, unit, min_points = _RULES[metric]

    def blocked(reason):
        return Measurement(None, unit, reason)

    if calibration.view_id != render.view_id:
        return blocked("view_mismatch")
    if calibration_render_id != render.render_id:
        return blocked("calibration_render_mismatch")
    if not elements:
        return blocked("missing_geometry")
    if any(e.render_id != render.render_id for e in elements):
        return blocked("render_mismatch")
    if any(not e.element_id.strip() for e in elements):
        return blocked("missing_element_id")
    if len({e.element_id for e in elements}) != len(elements):
        return blocked("duplicate_element_id")
    if metric != "area_net" and any(e.cutouts for e in elements):
        return blocked("unsupported_deductions")

    factor = calibration.meters_per_pixel
    if metric != "count":
        if calibration.reason is not None:
            return blocked(calibration.reason)
        if factor is None or not isfinite(factor) or factor <= 0:
            return blocked("missing_scale")

    if metric == "volume_gross":
        if depth_m is None or not isfinite(depth_m) or depth_m <= 0:
            return blocked("missing_dimension")
    elif depth_m is not None:
        return blocked("unexpected_depth")

    def normalized(points):
        for x, y in points:
            if not 0 <= x <= render.width_px or not 0 <= y <= render.height_px:
                raise ValueError("invalid_geometry")
        return [engine.Point(x / render.width_px, y / render.height_px) for x, y in points]

    shapes = []
    for element in elements:
        if len(element.points) < min_points or (
            metric == "count" and len(element.points) != 1
        ) or any(len(hole) < 3 for hole in element.cutouts):
            return blocked("invalid_geometry")
        try:
            shapes.append(engine.Shape(shape_type, normalized(element.points),
                                       [normalized(hole) for hole in element.cutouts]))
        except ValueError:
            return blocked("invalid_geometry")

    # Convenience calibration: with 1 pixel per paper inch in the abstract Page,
    # its required scale is px per real foot. No physical DPI is assumed.
    page_scale = None if metric == "count" else 0.3048 / factor
    page = engine.Page(render.width_px, render.height_px, 1, page_scale)
    condition = engine.Condition(kind, [(qtype, uom)],
                                 height_in=depth_m / 0.0254 if depth_m is not None else None)
    result = engine.compute(page, condition, shapes)[f"{qtype}.{uom}"]
    if result.value is not None and result.value < 0:
        return Measurement(None, unit, "invalid_geometry", tuple(result.warnings))
    return Measurement(result.value, unit, result.reason, tuple(result.warnings))
