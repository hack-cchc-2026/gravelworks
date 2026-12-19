"""Prepare an economic proposal for professional review. Never submit it."""
import csv
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import json
from pathlib import Path

from evaluate_takeoff import _unit

COMPLETE = {"measured", "calculated", "estimated"}
IVA = Decimal("0.19")


def _decimal(value, label):
    try:
        number = Decimal(str(value))
        if not number.is_finite() or number < 0:
            raise ValueError
        return number
    except (InvalidOperation, ValueError, TypeError):
        raise ValueError(f"{label} must be a finite nonnegative decimal") from None


def _index(rows, id_key="id"):
    result = {}
    for row in rows:
        key = row.get(id_key)
        if not isinstance(key, str) or not key.strip() or key in result:
            raise ValueError(f"missing or repeated {id_key}")
        result[key] = row
    return result


def _text(value):
    return isinstance(value, str) and bool(value.strip())


def _clp(value):
    return int(value.quantize(Decimal(1), rounding=ROUND_HALF_UP))


def evaluate_economic_proposal(takeoff, decisions, prices, *, uf_clp=None,
                                gg_rate=0, utility_rate=0, critical_items=()):
    """Value eligible items in CLP at net unit prices; leave gaps as null."""
    items = _index(takeoff["items"])
    choices = _index(decisions)
    catalog = _index(prices)
    if set(choices) - items.keys():
        raise ValueError("decision refers to an unknown item")
    critical = set(critical_items)
    if critical - items.keys():
        raise ValueError("critical item list refers to an unknown item")
    uf = _decimal(uf_clp, "UF/CLP") if uf_clp is not None else None
    if uf is not None and uf == 0:
        raise ValueError("UF/CLP must be positive")
    gg, utility = _decimal(gg_rate, "GG rate"), _decimal(utility_rate, "utility rate")
    if gg > 1 or utility > 1:
        raise ValueError("GG and utility rates must be fractions between 0 and 1")
    result = []
    for code, row in items.items():
        decision = choices.get(code, {})
        selected = catalog.get(decision.get("price_id"))
        amount = qty = price_clp = None
        notes = []
        state = "blocked"
        reason = decision.get("reason")
        if not _text(reason) or type(decision.get("include")) is not bool:
            notes.append("Falta decisión profesional explícita con justificación.")
        elif decision["include"] is False:
            state = "excluded"
            if code in critical or row.get("critical") is True:
                notes.append("Exclusión de partida crítica: requiere revisión.")
        elif row.get("status") not in COMPLETE or row.get("quantity") is None:
            notes.append("No valorizar faltantes ni cubicaciones parciales.")
        elif decision.get("quantity_approved") is not True:
            notes.append("La cantidad completa requiere aprobación profesional.")
        elif selected is None:
            notes.append("Falta precio unitario seleccionado.")
        elif (selected.get("item_id") != code or
              not _text(selected.get("unit")) or _unit(selected["unit"]) != _unit(row["unit"]) or
              selected.get("technical_compatible") is not True or
              selected.get("basis_compatible") is not True or selected.get("is_net") is not True or
              not _text(selected.get("source"))):
            notes.append("Precio incompatible o sin respaldo de partida, unidad, solución técnica o base neta.")
        elif selected.get("currency") not in {"CLP", "UF"}:
            notes.append("Moneda de precio no admitida.")
        elif selected["currency"] == "UF" and uf is None:
            notes.append("Falta conversión manual UF a CLP.")
        else:
            qty = _decimal(row["quantity"], "quantity")
            price = _decimal(selected["unit_price"], "unit price")
            price_clp = price * uf if selected["currency"] == "UF" else price
            amount = _clp(qty * price_clp)
            state = "valued"
        result.append({
            "id": code, "description": row.get("description"), "unit": row["unit"],
            "takeoff_status": row.get("status"), "valuation_status": state,
            "included": decision.get("include"), "decision_reason": reason,
            "selected_price_id": decision.get("price_id"),
            "price_source": selected.get("source") if selected else None,
            "price_date": selected.get("price_date") if selected else None,
            "price_currency": selected.get("currency") if selected else None,
            "quantity": str(qty) if qty is not None else None,
            "unit_price_clp": str(price_clp) if price_clp is not None else None,
            "direct_clp": amount, "notes": notes,
        })
    direct = sum(row["direct_clp"] for row in result if row["direct_clp"] is not None)
    gg_clp, utility_clp = _clp(Decimal(direct) * gg), _clp(Decimal(direct) * utility)
    net = direct + gg_clp + utility_clp
    vat = _clp(Decimal(net) * IVA)
    incomplete = not result or any(r["notes"] for r in result)
    return {
        "scope": takeoff.get("scope"), "status": "draft" if incomplete else "ready_for_review",
        "requires_professional_review": True, "currency": "CLP",
        "uf_clp": str(uf) if uf is not None else None,
        "gg_rate": str(gg), "utility_rate": str(utility), "iva_rate": str(IVA),
        "totals_clp": {"direct": direct, "gg": gg_clp, "utility": utility_clp,
                       "net": net, "iva": vat, "total": net + vat},
        "totals_scope": "valued_items_only",
        "items": result,
    }


def write_economic_proposal(result, prefix):
    root = Path(prefix)
    csv_path, json_path = Path(str(root) + ".csv"), Path(str(root) + ".json")
    if csv_path.exists() or json_path.exists():
        raise FileExistsError("proposal export already exists")
    with json_path.open("x", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=2, allow_nan=False)
        f.write("\n")
    fields = ("id", "description", "unit", "takeoff_status", "valuation_status", "included",
              "decision_reason", "quantity", "selected_price_id", "price_source", "price_date",
              "price_currency", "unit_price_clp", "direct_clp", "notes")
    with csv_path.open("x", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        for item in result["items"]:
            cells = item | {"notes": "; ".join(item["notes"])}
            for key, value in cells.items():
                if isinstance(value, str) and value.lstrip()[:1] in {"=", "+", "-", "@"}:
                    cells[key] = "'" + value
            writer.writerow(cells)
    return json_path, csv_path
