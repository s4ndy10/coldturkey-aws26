"""AWS integration tests use Moto; never call live AWS or RailRadar."""

from datetime import datetime, timedelta, timezone
import importlib
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parent / ".package"))
import boto3
from moto import mock_aws

monitor = importlib.import_module("connection_monitor")
NOW = datetime(2026, 12, 20, 10, tzinfo=timezone.utc)


class MonitorTests(unittest.TestCase):
    def setUp(self):
        self.aws = mock_aws()
        self.aws.start()
        self.addCleanup(self.aws.stop)
        self.env = patch.dict(os.environ, {
            "AWS_DEFAULT_REGION": "ap-south-1", "MONITOR_TABLE": "test-monitor",
            "TRANSFER_MINUTES": "8", "STATION_CODE": "INDB",
            "TRAIN_1": "12919", "TRAIN_2": "12920",
        })
        self.env.start()
        self.addCleanup(self.env.stop)
        monitor.table.cache_clear()
        monitor.sns.cache_clear()
        boto3.client("dynamodb").create_table(
            TableName="test-monitor",
            KeySchema=[{"AttributeName": "record_id", "KeyType": "HASH"}],
            AttributeDefinitions=[{"AttributeName": "record_id", "AttributeType": "S"}],
            BillingMode="PAY_PER_REQUEST",
        )
        topic = boto3.client("sns").create_topic(Name="test-alerts")["TopicArn"]
        os.environ["ALERT_TOPIC_ARN"] = topic

    def replay(self, scenario, event_id, offset=0):
        return monitor.process(
            {"mode": "replay", "scenario": scenario, "event_id": event_id},
            NOW + timedelta(seconds=offset),
        )

    def test_safe_critical_duplicate_and_recovery(self):
        self.assertFalse(self.replay("safe", "1")["alert_published"])
        self.assertTrue(self.replay("critical", "2", 1)["alert_published"])
        self.assertEqual(self.replay("critical", "2", 2)["status"], "duplicate")
        self.assertFalse(self.replay("critical", "3", 3)["alert_published"])
        self.replay("safe", "4", 4)
        self.assertTrue(self.replay("critical", "5", 5)["alert_published"])

    def test_unknown_does_not_reset_alert_episode(self):
        self.replay("critical", "1")
        self.assertEqual(self.replay("missing", "2", 1)["status"], "unknown")
        self.assertFalse(self.replay("critical", "3", 2)["alert_published"])
        self.assertEqual(self.replay("stale", "4", 3)["status"], "unknown")

    def test_warning_needs_two_fresh_observations(self):
        self.assertFalse(self.replay("warning", "1")["alert_published"])
        self.assertEqual(self.replay("warning", "2")["status"], "unchanged_observation")
        self.assertTrue(self.replay("warning", "3", 1)["alert_published"])

    def test_publish_failure_leaves_retryable_outbox(self):
        with patch.object(monitor.sns(), "publish", side_effect=RuntimeError("publish failed")):
            with self.assertRaises(RuntimeError):
                self.replay("critical", "1")
        self.assertIn("pending_alert", monitor.get_state("replay"))
        self.assertEqual(self.replay("critical", "1", 1)["status"], "duplicate")
        self.assertNotIn("pending_alert", monitor.get_state("replay"))
        self.assertIn("last_message_id", monitor.get_state("replay"))

    def test_lease_prevents_parallel_execution(self):
        monitor.table().put_item(Item={
            "record_id": "monitor-lock", "owner": "other",
            "lease_until": 9999999999,
        })
        self.assertEqual(monitor.handler({"mode": "live"}, None), {"status": "busy"})

    def test_monthly_cap_blocks_provider_call(self):
        monitor.table().put_item(Item={"record_id": "usage#2026-12", "request_count": 50})
        with patch.object(monitor.requests, "get") as get:
            result = monitor.process({"mode": "live"}, NOW)
            get.assert_not_called()
        self.assertEqual(result["status"], "unknown")

    def test_bad_timestamp_does_not_prevent_next_valid_observation(self):
        with patch.object(monitor, "live_snapshot", return_value={
            "source": "railradar", "observed_at": "invalid",
        }):
            self.assertEqual(monitor.process({"mode": "live"}, NOW)["status"], "unknown")
        later = NOW + timedelta(minutes=6)
        with patch.object(monitor, "live_snapshot", return_value=monitor.replay_snapshot("safe", later)):
            self.assertEqual(monitor.process({"mode": "live"}, later)["status"], "safe")

    def test_manual_live_rechecks_use_cache(self):
        with patch.object(monitor, "live_snapshot", return_value=monitor.replay_snapshot("safe", NOW)) as fetch:
            monitor.process({"mode": "live"}, NOW)
            self.assertEqual(monitor.process({"mode": "live"}, NOW + timedelta(seconds=1))["status"], "cached")
            self.assertEqual(fetch.call_count, 1)

    def test_midnight_and_transfer_boundary(self):
        snapshot = {
            "observed_at": NOW.isoformat(),
            "arrival": "2026-12-20T23:55:00+05:30",
            "departure": "2026-12-21T00:03:00+05:30",
        }
        result = monitor.assess(snapshot, 8, NOW)
        self.assertEqual(result["slack_seconds"], 0)
        self.assertEqual(result["status"], "warning")


if __name__ == "__main__":
    unittest.main()
