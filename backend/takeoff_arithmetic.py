"""Bounded arithmetic and dimensional validation for construction quantities."""
import ast
import math
import operator
import re

# Length, mass and time. Counts and lump sums are dimensionless multipliers.
_ZERO = (0, 0, 0)
_UNITS = {
    "1": (_ZERO, 1), "un": (_ZERO, 1), "gl": (_ZERO, 1),
    "u": (_ZERO, 1), "unidad": (_ZERO, 1), "adimensional": (_ZERO, 1),
    "%": (_ZERO, .01), "m": ((1, 0, 0), 1), "ml": ((1, 0, 0), 1),
    "cm": ((1, 0, 0), .01), "mm": ((1, 0, 0), .001),
    "m2": ((2, 0, 0), 1), "m3": ((3, 0, 0), 1),
    "kg": ((0, 1, 0), 1), "t": ((0, 1, 0), 1000),
    "mes": ((0, 0, 1), 1), "meses": ((0, 0, 1), 1),
}


def _unit(unit):
    if not isinstance(unit, str) or not unit.strip():
        raise ValueError("unit required")
    raw = re.sub(r"\s+", "", unit.strip().lower()).translate(str.maketrans("²³·", "23*"))
    raw = raw.replace("^", "")
    parts = re.split(r"([*/])", raw)
    dim = _ZERO
    scale = 1
    for index in range(0, len(parts), 2):
        if parts[index] not in _UNITS:
            raise ValueError(f"unsupported unit: {unit}")
        incoming, factor = _UNITS[parts[index]]
        sign = -1 if index and parts[index - 1] == "/" else 1
        dim = tuple(a + sign*b for a, b in zip(dim, incoming))
        scale *= factor ** sign
    return dim, scale


def _finite(number):
    # bool is not a quantity; huge integers must not overflow conversion.
    if type(number) not in (int, float) or abs(number) > 1e100 or not math.isfinite(number):
        raise ValueError("numeric quantity outside supported finite range")
    return number


def calculate(expression, inputs, output_unit):
    """Calculate using named input values; reject invalid geometry or units."""
    if not isinstance(expression, str) or not expression.strip() or len(expression) > 512:
        raise ValueError("formula is empty or too long")
    try:
        tree = ast.parse(expression.strip(), mode="eval")
    except (SyntaxError, RecursionError) as exc:
        raise ValueError("invalid arithmetic formula") from exc
    if len(list(ast.walk(tree))) > 100:
        raise ValueError("formula exceeds complexity limit")
    used = set()

    def visit(node):
        if isinstance(node, ast.Name) and node.id in inputs:
            used.add(node.id)
            number, unit = inputs[node.id]
            dims, factor = _unit(unit)
            if _finite(number) < 0:
                raise ValueError("input quantity must be nonnegative")
            return _finite(number * factor), dims
        if isinstance(node, ast.Constant) and type(node.value) is int and 0 <= node.value <= 100:
            return node.value, _ZERO
        if not isinstance(node, ast.BinOp) or type(node.op) not in (ast.Add, ast.Sub, ast.Mult, ast.Div):
            raise ValueError("unsupported arithmetic or unknown input")
        left, dleft = visit(node.left)
        right, dright = visit(node.right)
        op = type(node.op)
        if op in (ast.Add, ast.Sub):
            if dleft != dright:
                raise ValueError("incompatible units in sum or difference")
            return _finite((operator.add if op is ast.Add else operator.sub)(left, right)), dleft
        if op is ast.Div and right == 0:
            raise ValueError("division by zero")
        sign = 1 if op is ast.Mult else -1
        dims = tuple(a + sign*b for a, b in zip(dleft, dright))
        return _finite((operator.mul if op is ast.Mult else operator.truediv)(left, right)), dims

    result, dim = visit(tree.body)
    expected, divisor = _unit(output_unit)
    if not used:
        raise ValueError("formula must use a documented named input")
    if used != set(inputs):
        raise ValueError("formula has unused inputs")
    if dim != expected:
        raise ValueError("formula units do not match requested quantity")
    result = _finite(result / divisor)
    if result < 0:
        raise ValueError("formula quantity must be nonnegative")
    return result
