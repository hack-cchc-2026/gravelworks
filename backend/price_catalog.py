"""Read scoped candidates from local files, or explicitly load them via psql."""
import argparse
import csv
from decimal import Decimal, InvalidOperation
from io import StringIO
import json
from pathlib import Path
import shutil
import subprocess

RIO = "Rio-Negro_y_Chaiten/GravelWorks-MercadoPublico/656-33-O125_Rio-Negro/muestra_contraste_por_partida.csv"
FAVET = "FAVET/FAVET_4794-3-LR26/contraste_arquitectura.csv"
PROFILES = (
    (RIO, "656-33-O125", "codigo", "partida_mandante", "CLP", (
        ("oferta-publicada", "unidad_oferente", "precio_unitario_oferente_CLP_publicado"),
    )),
    (FAVET, "4794-3-LR26", "partida", "descripcion_excel", "UF", (
        ("CA-PDF", "unidad", "pu_CA_UF_PDF_redondeado"),
        ("Espina-XLSX", "unidad", "pu_Espina_UF"),
    )),
)
FIELDS = ("price_id", "description", "original_code", "unit", "currency", "unit_price",
          "tender", "offer", "source_row", "source_path", "date", "status")


def text(value):
    return " ".join(value.split())


def catalog(root):
    rows = {}
    counts = {"CLP": 0, "UF": 0}
    for relative, tender, code_col, description_col, currency, offers in PROFILES:
        with (root / relative).open(encoding="utf-8-sig", newline="") as source:
            reader = csv.DictReader(source)
            required = {code_col, description_col, *[c for _, u, p in offers for c in (u, p)]}
            if not required <= set(reader.fieldnames or ()):
                raise ValueError(f"unexpected catalog columns: {relative}")
            for line, row in enumerate(reader, 2):
                for offer, unit_col, price_col in offers:
                    raw = text(row[price_col])
                    if not raw:
                        continue  # an unpublished price is not zero
                    try:
                        price = Decimal(raw)
                    except InvalidOperation as exc:
                        raise ValueError(f"invalid price in {relative}:{line}") from exc
                    code, unit, description = map(text, (row[code_col], row[unit_col], row[description_col]))
                    if (not all((code, unit, description)) or not price.is_finite() or price <= 0
                            or abs(price.adjusted()) > 50 ):
                        raise ValueError(f"invalid catalog row in {relative}:{line}")
                    key = f"{tender}:{offer}:{code}"
                    if key in rows:
                        raise ValueError(f"duplicate catalog identity: {key}")
                    rows[key] = dict(zip(FIELDS, (key, description, code, unit, currency,
                        format(price, "f"), tender, offer, line, relative, None, "candidate")))
                    counts[currency] += 1
    return {"records": list(rows.values()), "counts": counts}


def postgres_script(records):
    sql = (Path(__file__).parent / "sql" / "historical_unit_prices.sql").read_text()
    copy = StringIO()
    writer = csv.DictWriter(copy, fieldnames=FIELDS, lineterminator="\n")
    writer.writerows(records)
    names = ", ".join(FIELDS)
    update = ", ".join(f"{x}=EXCLUDED.{x}" for x in FIELDS if x != "price_id")
    return (f"BEGIN;\n{sql}\n"
            "CREATE TEMP TABLE price_catalog_stage (LIKE historical_unit_prices INCLUDING DEFAULTS) ON COMMIT DROP;\n"
            f"COPY price_catalog_stage ({names}) FROM STDIN WITH (FORMAT csv);\n"
            + copy.getvalue() + "\\.\n"
            + f"INSERT INTO historical_unit_prices ({names}) SELECT {names} FROM price_catalog_stage "
              f"ON CONFLICT (price_id) DO UPDATE SET {update};\n"
            + "SELECT count(*) AS loaded_candidates FROM price_catalog_stage;\nCOMMIT;\n")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--data-root", type=Path, default=Path("data"))
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--sql", action="store_true", help="print a transactional psql script without connecting")
    mode.add_argument("--load", action="store_true", help="explicitly use psql with connection settings from the environment")
    args = p.parse_args()
    try:
        report = catalog(args.data_root)
        if args.load:
            psql = shutil.which("psql")
            if not psql:
                raise ValueError("psql not installed; use --sql for offline staging")
            subprocess.run([psql, "-X", "-w", "-v", "ON_ERROR_STOP=1", "-f", "-"],
                           input=postgres_script(report["records"]), text=True, check=True)
        elif args.sql:
            print(postgres_script(report["records"]), end="")
        else:
            print(json.dumps(report, ensure_ascii=False, allow_nan=False, indent=2))
    except (OSError, KeyError, ValueError, AttributeError, subprocess.CalledProcessError) as exc:
        p.exit(2, f"price-catalog: {exc}\n")


if __name__ == "__main__":
    main()
