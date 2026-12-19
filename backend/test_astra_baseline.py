import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError

from astra_baseline import API_URL, allowed_pdfs, build_request, call_responses, estimate


WORK = {"scope": "test-rev1", "items": [{"id": "a", "unit": "m²", "quantity": 91},
                                         {"id": "b", "unit": "un"}]}
ROW = {"id": "a", "unit": "m²", "status": "measured", "quantity": 2, "reason": None,
       "evidence": [{"file": "p.pdf", "page": 1, "location": "planta",
                     "basis": "dos cuadrados de 1 m²"}]}


class AstraBaselineTests(unittest.TestCase):
    def test_explicit_owner_payload_does_not_embed_answer(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "mandante"
            root.mkdir()
            file = root / "p.pdf"
            file.write_bytes(b"%PDF-1.4\n")
            req = build_request(WORK | {"offers": ["hidden"]},
                                allowed_pdfs(root, ["p.pdf"]), "gpt-6.3-astra")
            content = req["input"][0]["content"]
            self.assertEqual(content[0]["filename"], "p.pdf")
            self.assertTrue(content[0]["file_data"].startswith("data:application/pdf;base64,"))
            task = json.loads(content[-1]["text"])
            self.assertNotIn("offers", task)
            self.assertIsNone(task["items"][0]["quantity"])
            self.assertFalse(req["store"])

    def test_rejects_nested_fields_and_padded_identity_before_building_request(self):
        for field in ({"description": {"answer": 91}}, {"rule": ["private field"]},
                      {"id": " a"}, {"unit": "m² "}, {"rule": " "}):
            work = WORK | {"items": [WORK["items"][0] | field]}
            with self.assertRaises(ValueError):
                build_request(work, [], "gpt-6.3-astra")

    def test_omitted_item_remains_pending(self):
        d = estimate(WORK, {"items": [ROW]}, {"p.pdf"}, "offline_simulation", "gpt-6.3-astra")
        self.assertEqual(d["items"][1]["reason"], "omitted_by_model")
        self.assertIsNone(d["items"][1]["quantity"])

    def test_rejects_invalid_evidence_and_phantom_quantity(self):
        for bad in (ROW | {"evidence": []}, ROW | {"quantity": 2, "status": "pending",
                                                    "reason": "missing"},
                    ROW | {"unit": "un"}, ROW | {"quantity": float("nan")}):
            with self.assertRaises(ValueError):
                estimate(WORK, {"items": [bad]}, {"p.pdf"}, "offline_simulation", "gpt-6.3-astra")

    def test_rejects_reference_pdf_path(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / "mandante"
            root.mkdir()
            (root.parent / "offer.pdf").write_bytes(b"%PDF-1.4")
            (root / "symlink.pdf").symlink_to(root.parent / "offer.pdf")
            for path in ("../offer.pdf", "symlink.pdf"):
                with self.assertRaises(ValueError):
                    allowed_pdfs(root, [path])


class ResponsesTransportTests(unittest.TestCase):
    def simulate(self, payload):
        opener = Mock()
        opener.open.return_value = io.BytesIO(json.dumps(payload).encode())
        return opener

    @staticmethod
    def response(*parts, status="completed"):
        return {"status": status, "output": [
            {"type": "reasoning", "summary": []},
            {"type": "message", "content": list(parts)},
        ]}

    def test_extracts_structured_output_from_completed_response_without_network(self):
        request = {"model": "gpt-6.3-astra", "store": False}
        response = self.response({"type": "output_text", "text": json.dumps({"items": [ROW]})})
        opener = self.simulate(response)
        with patch("astra_baseline.build_opener", return_value=opener):
            self.assertEqual(call_responses(request, "fake-for-local-test"), {"items": [ROW]})
        sent = opener.open.call_args.args[0]
        self.assertEqual(sent.full_url, API_URL)
        self.assertEqual(sent.get_method(), "POST")
        self.assertEqual(sent.get_header("Authorization"), "Bearer fake-for-local-test")
        self.assertEqual(json.loads(sent.data), request)

    def test_refusals_incomplete_and_ambiguous_outputs_are_not_estimates(self):
        good = {"type": "output_text", "text": "{}"}
        for response in (self.response(good, status="incomplete"),
                         self.response({"type": "refusal", "refusal": "not available"}),
                         self.response(good, good),
                         self.response({"type": "output_text", "text": "not JSON"})):
            with self.subTest(response=response):
                with patch("astra_baseline.build_opener", return_value=self.simulate(response)):
                    with self.assertRaises(ValueError):
                        call_responses({}, "fake-for-local-test")

    def test_http_error_does_not_print_body_or_credential(self):
        opener = Mock()
        opener.open.side_effect = HTTPError(API_URL, 401, "secret-looking body", None, None)
        with patch("astra_baseline.build_opener", return_value=opener):
            with self.assertRaisesRegex(ValueError, "^Responses API HTTP 401$"):
                call_responses({}, "fake-for-local-test")

    def test_429_reports_only_an_allowlisted_reason(self):
        for body, suffix in (
            (b'{"error":{"code":"credit_balance_exhausted","message":"private"}}',
             " (credit_balance_exhausted)"),
            (b'{"error":{"code":"unknown-secret","type":"rate_limit_error"}}',
             " (rate_limit_error)"),
            (b'{"error":{"code":"unknown-secret"}}', ""),
            (b'{"error":null}', ""),
            (b'invalid JSON', ""),
        ):
            opener = Mock()
            opener.open.side_effect = HTTPError(API_URL, 429, "", None, io.BytesIO(body))
            with patch("astra_baseline.build_opener", return_value=opener):
                with self.assertRaises(ValueError) as cm:
                    call_responses({}, "fake-for-local-test")
            self.assertEqual(str(cm.exception), "Responses API HTTP 429" + suffix)
