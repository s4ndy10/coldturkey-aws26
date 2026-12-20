"""EventBridge adapter for the existing backend; no HTTP server is needed."""

import asyncio
import json
import os
import re

import backend_app


def handler(event, context):
    if not os.environ.get("API_KEY", "").strip():
        raise RuntimeError("API_KEY is not configured")
    station = event.get("station_code", "")
    trains = [event.get("train_1", ""), event.get("train_2", "")]
    if not isinstance(station, str) or not re.fullmatch(r"[A-Za-z0-9]{2,10}", station):
        raise ValueError("station_code must be a valid station code")
    if any(not isinstance(train, str) or not re.fullmatch(r"\d{5}", train) for train in trains):
        raise ValueError("Provide train_1 and train_2 as five-digit strings")
    if trains[0] == trains[1]:
        raise ValueError("Choose two different trains")

    try:
        result = asyncio.run(
            backend_app.station_and_train_data(station.upper(), *trains)
        )
        if not isinstance(result, dict) or "error" in result:
            raise ValueError("Backend returned an unsuccessful result")
        matches = result.get("trains")
        if not isinstance(matches, list) or len(matches) != 2:
            raise ValueError("Backend returned an unexpected train response")
    except Exception as exc:
        # Avoid logging upstream response bodies or credentials.
        print(json.dumps({"event": "fetch_failed", "error_type": type(exc).__name__}))
        raise RuntimeError("Backend fetch failed; check RailRadar availability and credentials") from None

    print(json.dumps({
        "event": "fetch_completed",
        "request_id": getattr(context, "aws_request_id", "local"),
        "station_code": station.upper(),
        "requested_trains": trains,
        "matched_trains": sum(train is not None for train in matches),
    }))
    return result
