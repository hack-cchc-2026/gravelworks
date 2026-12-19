from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from price_catalog import FAVET, RIO, catalog, postgres_script


class PriceCatalogTests(unittest.TestCase):
    def fixture(self, root, rio_price="12", ca="5.72"):
        for p in (root / RIO, root / FAVET):
            p.parent.mkdir(parents=True, exist_ok=True)
        (root / RIO).write_text(
            "codigo,partida_mandante,unidad_oferente,precio_unitario_oferente_CLP_publicado\n"
            f"2.2.10,Radier,m2,{rio_price}\n", encoding="utf-8-sig")
        (root / FAVET).write_text(
            "partida,descripcion_excel,unidad,pu_CA_UF_PDF_redondeado,pu_Espina_UF\n"
            f"1.1.1,Salas,MENSUAL,{ca},11.348056875797377\n", encoding="utf-8-sig")

    def test_preserves_offer_currency_decimal_and_provenance(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            self.fixture(root)
            data = catalog(root)
        self.assertEqual(data["counts"], {"CLP": 1, "UF": 2})
        self.assertEqual(data["records"][2]["unit_price"], "11.348056875797377")
        self.assertEqual(data["records"][2]["original_code"], "1.1.1")
        self.assertIsNone(data["records"][2]["date"])
        self.assertEqual(data["records"][2]["source_path"], FAVET)
        self.assertEqual(data["records"][2]["source_row"], 2)
        self.assertEqual(len({x["price_id"] for x in data["records"]}), 3)

    def test_never_invents_price_from_missing_and_rejects_zero(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            self.fixture(root, ca="")
            self.assertEqual(catalog(root)["counts"], {"CLP": 1, "UF": 1})
            self.fixture(root, rio_price="0")
            with self.assertRaises(ValueError):
                catalog(root)

    def test_postgres_staging_is_transactional_and_idempotent(self):
        with TemporaryDirectory() as temp:
            root = Path(temp)
            self.fixture(root)
            records = catalog(root)["records"]
        script = postgres_script(records)
        self.assertTrue(script.startswith("BEGIN;\n"))
        self.assertTrue(script.endswith("COMMIT;\n"))
        self.assertIn("ON CONFLICT (price_id) DO UPDATE", script)
        self.assertIn("COPY price_catalog_stage", script)
        self.assertEqual(script.count("\n\\.\n"), 1)
        self.assertIn("11.348056875797377", script)
