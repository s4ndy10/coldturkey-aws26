"""Single-trip notification demo. Independent of the team's backend source."""

from datetime import datetime, timedelta, timezone
from functools import lru_cache
import json
import os
import uuid

import boto3
from boto3.dynamodb.conditions import Attr
import requests

UTC = timezone.utc


def timestamp(value):
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("Timestamps must include a timezone")
    return parsed


def assess(snapshot, transfer_minutes, now):
    """Timing assessment, not a probability or a guarantee of boarding."""
    unknown = {"status": "unknown", "reason": "Missing or stale train information"}
    try:
        observed = timestamp(snapshot["observed_at"])
        age = (now - observed).total_seconds()
        if age < -60 or age > 300:
            return unknown
        arrival = timestamp(snapshot["arrival"])
        departure = timestamp(snapshot["departure"])
    except (KeyError, TypeError, ValueError, AttributeError):
        return unknown
    if departure <= now:
        return {"status": "closed", "reason": "Connecting departure time has passed"}
    buffer_seconds = int((departure - arrival).total_seconds())
    slack_seconds = buffer_seconds - transfer_minutes * 60
    status = "critical" if slack_seconds < 0 else "warning" if slack_seconds <= 300 else "safe"
    return {
        "status": status,
        "buffer_seconds": buffer_seconds,
        "slack_seconds": slack_seconds,
        "transfer_minutes": transfer_minutes,
        "reason": "Timing estimate; confirm platform and service information",
    }


def transition(previous, assessment):
    """Unknown data does not count as recovery; warn on two fresh low-slack samples."""
    status = assessment["status"]
    streak = int(previous.get("warning_streak", 0)) + 1 if status == "warning" else 0
    last_alert = previous.get("last_alert_level")
    alert = None
    if status == "safe":
        last_alert = None
    elif status == "critical" and last_alert != "critical":
        alert = "critical"
    elif status == "warning" and streak >= 2 and last_alert is None:
        alert = "warning"
    return streak, alert, last_alert


@lru_cache
def table():
    return boto3.resource("dynamodb").Table(os.environ["MONITOR_TABLE"])


@lru_cache
def sns():
    return boto3.client("sns")


def get_state(mode):
    return table().get_item(Key={"record_id": f"trip#{mode}"}, ConsistentRead=True).get("Item")


def replay_snapshot(scenario, now):
    if scenario not in {"safe", "warning", "critical", "missing", "stale"}:
        raise ValueError("Unknown replay scenario")
    arrival = now + timedelta(minutes=20)
    buffer = {"safe": 28, "warning": 10, "critical": 5, "missing": 28, "stale": 28}[scenario]
    return {
        "observed_at": (now - timedelta(minutes=15) if scenario == "stale" else now).isoformat(),
        "arrival": None if scenario == "missing" else arrival.isoformat(),
        "departure": (arrival + timedelta(minutes=buffer)).isoformat(),
        "source": "simulated",
    }


def live_snapshot(trip, now):
    # This counter covers THIS monitor only, not existing frontend/API requests.
    db = table()
    usage_id = f"usage#{now:%Y-%m}"
    try:
        db.update_item(
            Key={"record_id": usage_id},
            UpdateExpression="SET expires_at = :expiry ADD request_count :one",
            ConditionExpression=Attr("request_count").not_exists() | Attr("request_count").lt(50),
            ExpressionAttributeValues={":expiry": int(now.timestamp()) + 90 * 86400, ":one": 1},
        )
    except db.meta.client.exceptions.ConditionalCheckFailedException:
        raise RuntimeError("Monitor's 50-request monthly allowance exhausted") from None
    key = os.environ.get("API_KEY", "").strip()
    if not key:
        raise RuntimeError("API_KEY is not configured")
    response = requests.get(
        f"https://api.railradar.in/v1/stations/{trip['station_code']}/live",
        headers={"Authorization": f"Bearer {key}"},
        timeout=(5, 15),
    )
    response.raise_for_status()
    payload = response.json()
    if payload.get("success") is not True:
        raise ValueError("RailRadar reported failure")
    trains = payload["data"]["trains"]
    by_number = {str(train["train"]["number"]): train for train in trains}
    first = by_number.get(trip["train_1"], {}).get("live", {})
    second = by_number.get(trip["train_2"], {}).get("live", {})
    return {
        # Provider response time is NOT necessarily the train observation time.
        "observed_at": payload.get("meta", {}).get("timestamp"),
        "arrival": first.get("expectedArrivalTime"),
        "departure": second.get("departedAt") or second.get("expectedDepartureTime"),
        "source": "railradar",
        "freshness_basis": "provider_response_timestamp",
    }


def alert_message(trip, snapshot, assessment, mode, alert_id):
    prefix = "[SIMULATED DEMO] " if mode == "replay" else ""
    return (
        f"{prefix}Connection {assessment['status']} at {trip['station_code']}.\n"
        f"Arriving train: {trip['train_1']}; connecting train: {trip['train_2']}.\n"
        f"Expected arrival: {snapshot.get('arrival')}\n"
        f"Expected departure: {snapshot.get('departure')}\n"
        f"Transfer time requested: {trip['transfer_minutes']} minutes.\n"
        f"Spare time after transfer: {assessment['slack_seconds'] / 60:g} minutes.\n"
        f"Data timestamp: {snapshot.get('observed_at')}.\n"
        "Timing estimate, not a guarantee. Updates may be delayed.\n"
        "No verified alternative service is available in this demo; check with station staff.\n"
        f"Alert ID: {alert_id}"
    )


def flush_pending(state):
    pending = state.get("pending_alert")
    if not pending:
        return state
    result = sns().publish(
        TopicArn=os.environ["ALERT_TOPIC_ARN"],
        Subject=pending["subject"],
        Message=pending["message"],
    )
    # Standard SNS can duplicate delivery; retaining an outbox avoids silently
    # losing an alert on publish failure. Alert ID allows duplicates to be identified.
    table().update_item(
        Key={"record_id": state["record_id"]},
        UpdateExpression="SET last_message_id = :message REMOVE pending_alert",
        ConditionExpression=Attr("pending_alert.alert_id").eq(pending["alert_id"]),
        ExpressionAttributeValues={":message": result["MessageId"]},
    )
    state.pop("pending_alert")
    state["last_message_id"] = result["MessageId"]
    return state


def process(event, now):
    mode = event.get("mode", "live")
    if mode not in {"live", "replay"}:
        raise ValueError("mode must be live or replay")
    if mode == "replay" and not event.get("event_id"):
        raise ValueError("Replay requires a stable event_id for retry deduplication")
    state = get_state(mode) or {}
    state = flush_pending(state)
    event_id = event.get("event_id") or event.get("id")
    if event_id and event_id in state.get("processed_events", []):
        return {"status": "duplicate", "mode": mode}
    if mode == "live" and int(state.get("next_fetch_at", 0)) > now.timestamp():
        return {"status": "cached", "mode": mode}

    trip = {
        "station_code": os.environ.get("STATION_CODE", "INDB"),
        "train_1": os.environ.get("TRAIN_1", "12919"),
        "train_2": os.environ.get("TRAIN_2", "12920"),
        "transfer_minutes": int(os.environ.get("TRANSFER_MINUTES", "8")),
    }
    fetch_error = None
    try:
        snapshot = replay_snapshot(event.get("scenario", "safe"), now) if mode == "replay" else live_snapshot(trip, now)
    except (requests.RequestException, ValueError, KeyError, TypeError, RuntimeError) as exc:
        if mode == "replay":
            raise
        snapshot = {"source": "railradar", "observed_at": None}
        fetch_error = type(exc).__name__
    assessment = assess(snapshot, trip["transfer_minutes"], now)
    previous_snapshot = state.get("snapshot", {})
    # Repeated provider timestamps must not count as independent confirmation.
    previous_observed = previous_snapshot.get("observed_at")
    observed = snapshot.get("observed_at")
    if assessment["status"] not in {"unknown", "closed"} and previous_observed and observed:
        try:
            repeated = timestamp(observed) <= timestamp(previous_observed)
        except (ValueError, TypeError, AttributeError):
            repeated = False
        if repeated:
            return {"status": "unchanged_observation", "mode": mode}
    streak, alert, last_alert = transition(state, assessment)
    # A changed trip configuration must start a new alert episode.
    if state.get("trip") != trip:
        streak, alert, last_alert = transition({}, assessment)
    record = {
        "record_id": f"trip#{mode}",
        "mode": mode,
        "trip": trip,
        "snapshot": snapshot,
        "assessment": assessment,
        "warning_streak": streak,
        "last_alert_level": alert or last_alert,
        "checked_at": now.isoformat(),
        "next_fetch_at": int(now.timestamp()) + 300,
        "processed_events": (state.get("processed_events", []) + ([event_id] if event_id else []))[-32:],
        "expires_at": int(now.timestamp()) + 7 * 86400,
    }
    if state.get("last_message_id"):
        record["last_message_id"] = state["last_message_id"]
    if fetch_error:
        record["fetch_error"] = fetch_error
    if alert:
        alert_id = str(uuid.uuid4())
        record["pending_alert"] = {
            "alert_id": alert_id,
            "subject": ("SIMULATED DEMO: " if mode == "replay" else "") + "Train connection at risk",
            "message": alert_message(trip, snapshot, assessment, mode, alert_id),
        }
    table().put_item(Item=record)
    record = flush_pending(record)
    summary = {"mode": mode, "status": assessment["status"], "alert_published": bool(alert)}
    print(json.dumps({"event": "connection_checked", **summary}))
    return summary


def handler(event, context):
    now = datetime.now(UTC)
    db = table()
    owner = str(uuid.uuid4())
    # One short lease serializes manual and scheduled checks for this single-trip
    # demo. Its lifetime exceeds the configured Lambda timeout.
    try:
        db.put_item(
            Item={"record_id": "monitor-lock", "owner": owner, "lease_until": int(now.timestamp()) + 120},
            ConditionExpression=Attr("record_id").not_exists() | Attr("lease_until").lt(int(now.timestamp())),
        )
    except db.meta.client.exceptions.ConditionalCheckFailedException:
        return {"status": "busy"}
    try:
        return process(event, now)
    finally:
        db.delete_item(
            Key={"record_id": "monitor-lock"},
            ConditionExpression=Attr("owner").eq(owner),
        )
