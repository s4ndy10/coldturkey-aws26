"""Expose the existing FastAPI application through API Gateway HTTP API."""

from mangum import Mangum
from backend_app import app
from fastapi import HTTPException
from datetime import datetime, timezone
from connection_monitor import assess, get_state


@app.get("/health")
def health():
    return {"status": "ok", "service": "coldturkey-backend"}


@app.get("/monitoring/{mode}")
def monitoring(mode: str):
    if mode not in {"live", "replay"}:
        raise HTTPException(422, "mode must be live or replay")
    state = get_state(mode)
    if not state:
        raise HTTPException(404, "No monitoring check has run yet")
    if mode == "live":
        state["assessment"] = assess(
            state["snapshot"], int(state["trip"]["transfer_minutes"]),
            datetime.now(timezone.utc),
        )
    # This is a public, single-demo-trip status view, not private user storage.
    return {key: state.get(key) for key in (
        "mode", "trip", "snapshot", "assessment", "checked_at",
    )}


handler = Mangum(app)
