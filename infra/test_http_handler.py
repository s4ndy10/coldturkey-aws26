"""Exercise actual HTTP API v2 events without consuming RailRadar quota."""

import asyncio
import importlib
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parent / ".package"))
with patch.dict(os.environ, {
    "API_KEY": "test-only",
    "PYTHON_DOTENV_DISABLED": "1",
}):
    adapter = importlib.import_module("http_handler")


def event(path, query="", method="GET", headers=None):
    return {
        "version": "2.0",
        "routeKey": "$default",
        "rawPath": path,
        "rawQueryString": query,
        "headers": {"host": "example.execute-api.ap-south-1.amazonaws.com", **(headers or {})},
        "requestContext": {
            "stage": "$default",
            "http": {"method": method, "path": path, "sourceIp": "127.0.0.1", "protocol": "HTTP/1.1"},
        },
        "isBase64Encoded": False,
    }


class HttpTests(unittest.TestCase):
    def setUp(self):
        # The scheduled handler's asyncio.run() closes its own loop. Lambda
        # runs the HTTP handler in a separate environment; reproduce that here.
        self.loop = asyncio.new_event_loop()
        asyncio.set_event_loop(self.loop)

    def tearDown(self):
        self.loop.close()
        asyncio.set_event_loop(None)

    def test_health(self):
        result = adapter.handler(event("/health"), None)
        self.assertEqual(result["statusCode"], 200)
        self.assertEqual(json.loads(result["body"])["status"], "ok")

    def test_sample_route_does_not_call_provider(self):
        with patch("backend_app.requests.get") as fetch:
            result = adapter.handler(event("/", "station_code=INDB"), None)
            fetch.assert_not_called()
        self.assertEqual(result["statusCode"], 200)
        self.assertIsInstance(json.loads(result["body"]), list)

    def test_missing_station(self):
        result = adapter.handler(event("/"), None)
        self.assertEqual(result["statusCode"], 422)

    def test_live_station_normalizes_code_and_preserves_empty_results(self):
        payload = {
            "data": {"station": {"code": "INDB", "name": "Indore Jn"}, "trains": [],
                     "window": {"from": "10:00", "to": "16:00"}},
            "meta": {"timestamp": "2026-12-20T12:00:00+05:30"},
        }
        with patch("backend_app.fetch_station_live_data", return_value=payload) as fetch:
            result = adapter.handler(event("/stations/indb/live"), None)
            fetch.assert_called_once_with("INDB")
        self.assertEqual(result["statusCode"], 200)
        body = json.loads(result["body"])
        self.assertEqual(body["trains"], [])
        self.assertEqual(body["window"], payload["data"]["window"])
        self.assertEqual(body["updated_at"], payload["meta"]["timestamp"])

    def test_live_station_rejects_invalid_code_without_provider_call(self):
        with patch("backend_app.requests.get") as fetch:
            result = adapter.handler(event("/stations/!/live"), None)
        self.assertEqual(result["statusCode"], 422)
        fetch.assert_not_called()

    def test_provider_error_payload_has_browser_readable_error(self):
        with patch("backend_app.requests.get") as fetch:
            fetch.return_value.json.return_value = {"success": False, "error": "unavailable"}
            result = adapter.handler(event("/stations/INDB/live", headers={
                "origin": "http://localhost:5173",
            }), None)
        self.assertEqual(result["statusCode"], 502)
        self.assertIn("station data", json.loads(result["body"])["detail"])
        self.assertEqual(result["headers"]["access-control-allow-origin"], "http://localhost:5173")

    def test_browser_preflight(self):
        result = adapter.handler(event("/", method="OPTIONS", headers={
            "origin": "http://localhost:5173",
            "access-control-request-method": "GET",
        }), None)
        self.assertEqual(result["statusCode"], 200)
        self.assertEqual(result["headers"]["access-control-allow-origin"], "http://localhost:5173")


if __name__ == "__main__":
    unittest.main()
