"""Local backend demo server. Serve precomputed evidence, not a live model request."""
import argparse
from io import BytesIO
import json
from pathlib import Path
from urllib.parse import parse_qs
from wsgiref.simple_server import make_server
from xml.sax.saxutils import escape
from zipfile import ZIP_DEFLATED, ZipFile

from economic_proposal import evaluate_economic_proposal
from evaluate_takeoff import _unit

PREFIX = "/api/backend-demo"
MAX_BODY = 128_000


def spreadsheet(proposal):
    """Minimal Excel workbook from the demo template, not a rewrite of a source workbook."""
    def sheet(rows):
        out = []
        for n, row in enumerate(rows, 1):
            cells = []
            for value in row:
                if value is None:
                    cells.append("<c/>")
                elif isinstance(value, (int, float)) and type(value) is not bool:
                    cells.append(f"<c><v>{value}</v></c>")
                else:
                    cells.append('<c t="inlineStr"><is><t xml:space="preserve">' +
                                 escape(str(value)) + "</t></is></c>")
            out.append(f'<row r="{n}">' + "".join(cells) + "</row>")
        return ('<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
                "".join(out) + "</sheetData></worksheet>")

    data = [["Código","Descripción","Unidad","Estado","Cantidad","Precio unitario","Subtotal","Origen"]]
    notes = [["Código", "Notas"]]
    for i in proposal["items"]:
        data.append([i["id"], i["description"], i["unit"], i["valuation_status"], i["quantity"],
                     i.get("unit_price"), i.get("direct"), i["price_source"]])
        for note in i["notes"]:
            notes.append([i["id"], note])
    data.extend([[], ["Moneda", proposal["currency"]], ["Alcance", proposal["totals_scope"]]])
    data.extend([[key, amount] for key, amount in proposal["totals"].items()])
    buf = BytesIO()
    with ZipFile(buf, "w", ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", '''<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>''')
        z.writestr("_rels/.rels", '''<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>''')
        z.writestr("xl/workbook.xml", '''<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
 xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>
 <sheet name="Presupuesto" sheetId="1" r:id="rId1"/><sheet name="Notas" sheetId="2" r:id="rId2"/>
 </sheets></workbook>''')
        z.writestr("xl/_rels/workbook.xml.rels", '''<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
</Relationships>''')
        z.writestr("xl/worksheets/sheet1.xml", sheet(data))
        z.writestr("xl/worksheets/sheet2.xml", sheet(notes))
    return buf.getvalue()


def proposal_from_picks(takeoff, catalog, payload):
    choices = payload.get("decisions", [])
    picks = {p["price_id"]: p for p in catalog}
    selected = []
    for i in choices:
        entry = picks.get(i.get("price_id"))
        if not entry:
            manual = i.get("manual_price")
            if not isinstance(manual, dict) or not isinstance(manual.get("source"), str) or not manual["source"].strip():
                continue
            entry = {"price_id": f"manual:{i['id']}", "unit": manual["unit"], "currency": manual["currency"],
                     "unit_price": manual["unit_price"], "date": manual.get("date"),
                     "source_path": manual["source"], "source_row": None, "tender": "manual", "offer": ""}
            i = i | {"price_id": entry["price_id"]}
            choices = [i if c["id"] == i["id"] else c for c in choices]
        # Prices can be reused only after a separate equivalence decision for each takeoff item.
        alias = f"{entry['price_id']}@{i['id']}"
        selected.append({"id": alias, "item_id": i["id"], "unit": entry["unit"],
                         "unit_price": entry["unit_price"], "currency": entry["currency"],
                         "source": " / ".join(str(entry.get(k) or "") for k in
                                  ("tender", "offer", "source_path", "source_row")).strip(" /"),
                         "price_date": entry.get("date"),
                         "technical_compatible": i.get("technical_compatible") is True,
                         "basis_compatible": i.get("basis_compatible") is True,
                         "is_net": i.get("is_net") is True})
        choices = [c | {"price_id": alias} if c["id"] == i["id"] else c for c in choices]
    critical = sorted(set(payload.get("critical_items", [])) |
                      {i["id"] for i in takeoff["items"] if i.get("critical") is True})
    return evaluate_economic_proposal(takeoff, choices, selected, uf_clp=payload.get("uf_clp"),
                                     gg_rate=payload.get("gg_rate", 0),
                                     utility_rate=payload.get("utility_rate", 0),
                                     critical_items=critical, currency=payload.get("currency", "CLP"))


def app_for(takeoff, catalog, audit=None):
    def respond(start, status, value, content_type="application/json; charset=utf-8", extra=()):
        data = value if isinstance(value, bytes) else json.dumps(value, ensure_ascii=False,
                                                                 allow_nan=False).encode()
        start(status, [("Content-Type", content_type), ("Content-Length", str(len(data))),
                       ("Cache-Control", "no-store"), ("X-Content-Type-Options", "nosniff"), *extra])
        return [data]

    def app(env, start):
        path, verb = env["PATH_INFO"], env["REQUEST_METHOD"]
        q = parse_qs(env.get("QUERY_STRING", ""))
        try:
            if verb == "GET" and path == PREFIX + "/takeoff":
                return respond(start, "200 OK", takeoff)
            if verb == "GET" and path == PREFIX + "/audit":
                return respond(start, "200 OK", audit or {"available": False})
            if verb == "GET" and path == PREFIX + "/prices":
                unit = q.get("unit", [""])[0]
                matched = [x for x in catalog if not unit or _unit(x["unit"]) == _unit(unit)]
                # Do not expose the machine-local location of source files.
                return respond(start, "200 OK", {"count": len(matched),
                    "records": [r | {"source_path": Path(r.get("source_path") or "").name} for r in matched]})
            if verb == "POST" and path == PREFIX + "/proposal":
                n = int(env.get("CONTENT_LENGTH") or 0)
                if not 0 < n <= MAX_BODY or env.get("CONTENT_TYPE", "").split(";")[0] != "application/json":
                    return respond(start, "400 Bad Request", {"code": "invalid_request",
                                        "message": "Se requiere un cuerpo JSON acotado."})
                proposal = proposal_from_picks(takeoff, catalog, json.loads(env["wsgi.input"].read(n)))
                if q.get("format") == ["xlsx"]:
                    return respond(start, "200 OK", spreadsheet(proposal),
                                   "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                   [("Content-Disposition", 'attachment; filename="gravelworks-presupuesto.xlsx"')])
                return respond(start, "200 OK", proposal)
        except (ValueError, TypeError, KeyError, AttributeError, ArithmeticError):
            return respond(start, "422 Unprocessable Entity",
                           {"code": "invalid_proposal", "message": "Datos o decisiones inválidos."})
        return respond(start, "404 Not Found", {"code": "not_found", "message": "Ruta no disponible."})
    return app


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--takeoff", type=Path, required=True)
    parser.add_argument("--prices", type=Path, required=True)
    parser.add_argument("--audit", type=Path)
    parser.add_argument("--port", type=int, default=8011)
    args = parser.parse_args()
    def load(p):
        return json.loads(p.read_text()) if p else None
    catalog = load(args.prices)["records"]
    with make_server("127.0.0.1", args.port, app_for(load(args.takeoff), catalog, load(args.audit))) as service:
        print(f"http://127.0.0.1:{args.port}{PREFIX}", flush=True)
        service.serve_forever()


if __name__ == "__main__":
    main()
