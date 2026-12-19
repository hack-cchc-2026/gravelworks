"""Calibración verificable por vista para el motor de cubicación.

Los extremos provienen del mismo render y se expresan en píxeles, no en
coordenadas normalizadas. La escala impresa del plano no calibra un render.
"""
from dataclasses import dataclass
from math import dist, isfinite
from typing import Literal

Unit = Literal["m", "cm", "mm"]
Point = tuple[float, float]
_IN_METERS = {"m": 1.0, "cm": 0.01, "mm": 0.001}


@dataclass(frozen=True)
class Dimension:
    view_id: str
    start: Point
    end: Point
    value: float
    unit: Unit | None


@dataclass(frozen=True)
class Calibration:
    view_id: str
    meters_per_pixel: float | None
    reason: str | None
    relative_disagreement: float | None = None


def _factor(dimension: Dimension) -> float:
    if dimension.unit not in _IN_METERS:
        raise ValueError("unverified_unit")
    if not isfinite(dimension.value) or dimension.value <= 0:
        raise ValueError("invalid_dimension")
    pixels = dist(dimension.start, dimension.end)
    if not isfinite(pixels) or pixels <= 0:
        raise ValueError("invalid_segment")
    factor = dimension.value * _IN_METERS[dimension.unit] / pixels
    if not isfinite(factor) or factor <= 0:
        raise ValueError("invalid_scale")
    return factor


def calibrate(
    primary: Dimension, control: Dimension | None, *, tolerance: float
) -> Calibration:
    """Valida contra una segunda cota. Nunca convierte un conflicto en escala."""
    if not isfinite(tolerance) or not 0 <= tolerance < 1:
        raise ValueError("tolerance must be a relative fraction in [0, 1)")
    view_id = primary.view_id
    if not view_id.strip() or (
        control is not None and control.view_id != view_id
    ):
        return Calibration(view_id, None, "view_mismatch")
    try:
        scale = _factor(primary)
        if control is None:
            return Calibration(view_id, None, "missing_control")
        if {primary.start, primary.end} == {control.start, control.end}:
            return Calibration(view_id, None, "duplicate_control")
        check = _factor(control)
    except ValueError as exc:
        return Calibration(view_id, None, str(exc))

    disagreement = abs(scale - check) / scale
    if disagreement > tolerance:
        return Calibration(view_id, None, "conflicting_scale", disagreement)
    return Calibration(view_id, scale, None, disagreement)
