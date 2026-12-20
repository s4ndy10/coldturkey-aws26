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

    def test_browser_preflight(self):
        result = adapter.handler(event("/", method="OPTIONS", headers={
            "origin": "http://localhost:5173",
            "access-control-request-method": "GET",
        }), None)
        self.assertEqual(result["statusCode"], 200)
        self.assertEqual(result["headers"]["access-control-allow-origin"], "http://localhost:5173")


if __name__ == "__main__":
    unittest.main()
