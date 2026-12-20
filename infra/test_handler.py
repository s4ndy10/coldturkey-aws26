"""Run after build.py; exercise the packaged backend with mocked RailRadar."""

import asyncio
import importlib
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).parent / ".package"))
with patch.dict(os.environ, {"API_KEY": "test-only", "PYTHON_DOTENV_DISABLED": "1"}):
    probe = importlib.import_module("handler")


class ProbeTests(unittest.TestCase):
    def setUp(self):
        # Some imported ASGI dependencies create a default loop; the scheduled
        # handler uses asyncio.run() and should not inherit that test-only loop.
        try:
            loop = asyncio.get_event_loop()
        except RuntimeError:
            pass
        else:
            loop.close()
            asyncio.set_event_loop(None)
        self.environment = patch.dict(os.environ, {"API_KEY": "test-only"})
        self.environment.start()
        self.addCleanup(self.environment.stop)
        self.event = {"station_code": "indb", "train_1": "12919", "train_2": "12920"}

    def test_calls_existing_backend_with_station_and_train_ids(self):
        first = {"train": {"number": "12919"}}
        second = {"train": {"number": "12920"}}
        response = Mock()
        response.json.return_value = {
            "data": {"station": {"code": "INDB"}, "trains": [first, second]}
        }
        with patch.object(probe.backend_app.requests, "get", return_value=response) as fetch:
            result = probe.handler(self.event, None)
        self.assertEqual(result["trains"], [first, second])
        self.assertEqual(fetch.call_args.args[0], "https://api.railradar.in/v1/stations/INDB/live")

    def test_invalid_event_makes_no_request(self):
        with patch.object(probe.backend_app.requests, "get") as fetch:
            with self.assertRaises(ValueError):
                probe.handler({**self.event, "train_2": "12919"}, None)
            fetch.assert_not_called()

    def test_provider_failure_raises_without_leaking_error_body(self):
        with patch.object(probe.backend_app.requests, "get", side_effect=RuntimeError("secret-body")):
            with self.assertRaisesRegex(RuntimeError, "^Backend fetch failed;") as error:
                probe.handler(self.event, None)
        self.assertNotIn("secret-body", str(error.exception))

    def test_missing_train_is_preserved(self):
        response = Mock()
        response.json.return_value = {"data": {"station": {"code": "INDB"}, "trains": []}}
        with patch.object(probe.backend_app.requests, "get", return_value=response):
            result = probe.handler(self.event, None)
        self.assertEqual(result["trains"], [None, None])


if __name__ == "__main__":
    unittest.main()
