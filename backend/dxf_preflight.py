"""Conservative, no-API evidence check for metre-unit ASCII DXF architectural views."""
import argparse
import json
import math
import re
from pathlib import Path


def entities(path):
    lines = path.read_text(encoding="utf-8-sig").splitlines()
    if len(lines) % 2:
        raise ValueError("incomplete DXF data")
    pairs = list(zip(map(str.strip, lines[::2]), map(str.strip, lines[1::2])))
    if ("9", "$INSUNITS") not in pairs:
        raise ValueError("missing unit declaration")
    if pairs[pairs.index(("9", "$INSUNITS")) + 1] != ("70", "6"):
        raise ValueError("preflight only accepts DXF with declared metres")
    start = pairs.index(("2", "ENTITIES")) + 1
    stop = pairs.index(("0", "ENDSEC"), start)
    starts = [i for i in range(start, stop) if pairs[i][0] == "0"] + [stop]
    return [(pairs[i][1], dict(pairs[i+1:j])) for i, j in zip(starts, starts[1:])]


def point(item, x="10", y="20"):
    value = float(item[x]), float(item[y])
    if not all(map(math.isfinite, value)):
        raise ValueError("invalid coordinate")
    return value


def preflight(path):
    groups = entities(path)
    text = [v for kind, v in groups if kind == "TEXT" and v.get("8") == "A-TEXTO"]
    levels = [(v, re.search(r"PLANTA TIPO PISOS (\d+) AL (\d+)", v.get("1", ""), re.I))
              for v in text]
    instances = [[int(m[1]), int(m[2])] for _, m in levels if m]
    level_numbers = (list(range(instances[0][0], instances[0][1]+1))
                     if len(instances) == 1 and 0 < instances[0][1]-instances[0][0] <= 100 else [])
    arcs = [v for k, v in groups if k == "ARC" and v.get("8") == "A-PUERTA"]
    leaves = [v for k, v in groups if k == "LINE" and v.get("8") == "A-PUERTA"]
    doors = []
    for a in arcs:
        hinge = point(a)
        matching = [v for v in leaves if point(v) == hinge
                    and math.isclose(math.dist(hinge, point(v, "11", "21")), float(a["40"]))]
        if len(matching) == 1:
            doors.append({"identity": a["5"], "leaf_handle": matching[0]["5"], "hinge_m": hinge})
    doors_complete = len({tuple(e["hinge_m"]) for e in doors}) == len(doors) == len(arcs) == len(leaves) and bool(doors)
    rooms = []
    for label, area in zip(text, text[1:]):
        m = re.fullmatch(r"(\d+(?:[.,]\d+)?) m²", area.get("1", ""))
        if label.get("1", "") not in {"Baño 1", "Baño 2", "Cocina"} or not m:
            continue
        if math.dist(point(label), point(area)) <= 1:
            rooms.append({"identity": label["5"], "area_handle": area["5"], "room": label["1"],
                          "labeled_m2": float(m[1].replace(",", ".")), "location_m": point(label)})
    x_axis, y_axis = set(), set()
    for kind, v in groups:
        if kind == "LINE" and v.get("8") == "A-EJES":
            p, q = point(v), point(v, "11", "21")
            if p[0] == q[0]: x_axis.add(p[0])
            if p[1] == q[1]: y_axis.add(p[1])
    span = None
    if len(x_axis) > 1 and len(y_axis) > 1:
        dx, dy = max(x_axis)-min(x_axis), max(y_axis)-min(y_axis)
        span = {"length_m": dx, "width_m": dy, "rectangle_m2": dx*dy,
                "scope": "axis rectangle only; not slab-on-grade extent"}
    return {"source": path.name, "units": "m", "published_type_levels": level_numbers,
            "repeat_evidence": [v["1"] for v, m in levels if m],
            "door_symbols": doors, "door_symbols_complete": doors_complete,
            "door_instances": [{"identity": f"{f}:{d['identity']}", "floor": f, **{k:v for k,v in d.items() if k!="identity"}}
                               for f in level_numbers for d in doors] if doors_complete else [],
            "wet_room_area_labels": rooms, "wet_rooms_labeled_m2_per_type": math.fsum(x["labeled_m2"] for x in rooms),
            "axis_outline": span,
            "scope_annotations": [v["1"] for v in text if any(t in v.get("1","").lower()
                                                         for t in ("superficie bruta","voladizo"))]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", type=Path)
    print(json.dumps(preflight(parser.parse_args().file), ensure_ascii=False, indent=2))
