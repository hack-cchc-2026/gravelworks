from io import BytesIO
import json
import unittest
from xml.etree import ElementTree
from zipfile import ZipFile
from demo_api import PREFIX, app_for


class DemoApiTests(unittest.TestCase):
    def test_saved_takeoff_and_economic_approval_roundtrip(self):
        fixture = {"scope": "x", "run_kind": "offline_simulation", "items": [
            {"id":"1", "unit":"un", "description":"Puerta & cierre", "status":"measured", "quantity":10},
            {"id":"2", "unit":"un", "status":"partial", "quantity":1},
        ]}
        catalog = [{"price_id":"a","sku":"x","unit":"un","unit_price":"100",
                    "currency":"CLP","source_path":"private/path/ref.csv","source_row":2}]
        fake_api = app_for(fixture, catalog)
        def get(name, payload=None, query=""):
            body = json.dumps(payload).encode() if payload is not None else b""
            env = {"PATH_INFO":PREFIX+name, "QUERY_STRING":query,
                   "REQUEST_METHOD":"GET" if payload is None else "POST",
                   "CONTENT_LENGTH":str(len(body)), "CONTENT_TYPE":"application/json",
                   "wsgi.input":BytesIO(body)}
            status = []
            response = b"".join(fake_api(env, lambda s,h: status.append(s)))
            self.assertEqual(status[0], "200 OK")
            return response
        self.assertEqual(json.loads(get("/takeoff"))["items"], fixture["items"])
        self.assertEqual(json.loads(get("/prices"))["records"][0]["source_path"], "ref.csv")
        self.assertEqual(json.loads(get("/proposal", {}))["totals_clp"]["total"], 0)
        choices = [{"id": x, "include": True, "quantity_approved": True, "reason":"demo",
                    "price_id":"a", "technical_compatible": True, "basis_compatible":True,
                    "is_net": True} for x in ("1","2")]
        payload = {"decisions": choices, "gg_rate": ".15", "utility_rate": ".1"}
        result = json.loads(get("/proposal", payload))
        self.assertEqual(result["totals_clp"]["total"], 1488)
        self.assertEqual(result["items"][1]["valuation_status"], "blocked")
        with ZipFile(BytesIO(get("/proposal", payload, "format=xlsx"))) as workbook:
            for name in workbook.namelist():
                ElementTree.fromstring(workbook.read(name))
            self.assertIn(b"Puerta &amp; cierre", workbook.read("xl/worksheets/sheet1.xml"))
