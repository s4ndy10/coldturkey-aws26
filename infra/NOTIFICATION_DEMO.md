# Connection notification demo

## Scope

One deployment-configured trip, one confirmed demo email address. This is not
per-user notification enrollment. Existing backend/frontend files are untouched.
The frontend still uses its existing routes; `/monitoring/replay` and
`/monitoring/live` are additional read-only status endpoints for integration.
These are public demo records: do not put personal passenger information in them.

## Flow

EventBridge Scheduler → ConnectionMonitor Lambda → RailRadar →
DynamoDB assessment/outbox → SNS email.

`ScheduleState` now controls the new monitor. The original probe schedule is
always disabled, so it does not double the live requests.

The monitor's trip comes from SAM parameters: StationCode, Train1, Train2 and
TransferMinutes. Each check persists those inputs with its snapshot. The table
has one string key `record_id`:

| Record | Access | Contents |
|---|---|---|
| `trip#live` / `trip#replay` | Strong GetItem; PutItem under a lease | Trip, snapshot, assessment, alert state, bounded processed event IDs, pending alert |
| `monitor-lock` | Conditional PutItem/DeleteItem | Owner and short lease expiry |
| `usage#YYYY-MM` | Conditional UpdateItem | Monitor-only request count |

Single-region, on-demand demo table, default encryption, no streams or PITR.
Trip records expire after seven days via TTL; the live API separately checks
data freshness because TTL deletion is asynchronous. The records are small
summaries, not whole station responses. No cost estimate has been generated.
The table is deleted with the stack. Preserve evidence before cleanup.

## Alert rules

- Slack = expected departure - expected arrival - user-specified transfer time.
- Negative slack: immediate critical alert on entering/escalating to critical.
- Slack between zero and five minutes: warning after two distinct fresh
  observations. This is a demo policy, not a validated railway risk model.
- More than five minutes: safe timing assessment; a fresh safe observation
  resets the previous alert episode.
- Missing, timezone-less or older-than-five-minute data: unknown, no risk alert.
  Unknown data does not reset the previous alert episode.
- Repeated provider timestamp: does not count as new confirmation.
- Departures already in the past: closed; no new alert.
- No repeat alert while remaining at the same severity.

RailRadar's metadata timestamp is a provider-response timestamp, not verified
per-train observation freshness. This remains a live-data limitation.
Repeated event IDs are retained for the most recent 32 events.

The outbox survives SNS publish failure. A retry after SNS accepted a message
but before DynamoDB recorded success can send a duplicate; SNS standard delivery
also permits duplicates. Alert IDs identify these. Exactly-once email delivery
is not claimed.

## Build and verify

From the repo root:

```bash
uv pip install --python .venv/bin/python -r infra/requirements-test.txt
.venv/bin/python infra/build.py
.venv/bin/python -B -m unittest discover -s infra -p 'test_*.py'
sam validate --lint --template-file infra/template.yaml
```

Moto tests mock AWS. They do not send real emails or consume RailRadar requests.

## Deploy

```bash
sam deploy --guided --template-file infra/template.yaml --profile coldturkey --region ap-south-1
```

Keep stack name `coldturkey-backend-test`, the existing secret ARN and CORS origins.
Set `ScheduleState=DISABLED`, `TransferMinutes=8`, and **AlertEmail to your own
demo email address**. Other trip parameters can remain unchanged for replay.
Confirm IAM role creation and the existing anonymous HTTP endpoints.

This adds an on-demand DynamoDB table, an SNS topic/email subscription and a
monitor Lambda/schedule/log group. These services have usage charges.
Click **Confirm subscription** in the AWS SNS email. Check the spam folder.
An unconfirmed email will not receive published alerts.

## Fastest demonstration (zero RailRadar calls)

Find `MonitorFunctionName` under CloudFormation Outputs, then open that Lambda.

1. Create a test event from `infra/events/safe.json` and run it.
   Expect `status: safe`, `alert_published: false`.
2. Run `infra/events/critical.json`.
   Expect `status: critical`, `alert_published: true` and a **SIMULATED DEMO**
   email. The times are synthetic and deliberately generated relative to now.
3. Run the exact same critical event again.
   Expect `status: duplicate`, no new application publish.
4. Run `infra/events/missing.json`.
   Expect `status: unknown`, no new risk alert.
5. Open your API's `/monitoring/replay` to show persistence.

The default 8-minute transfer produces a critical result for the replay's
5-minute connection. Changing TransferMinutes changes the result intentionally.
For a second demo, change all event IDs (for example `demo-safe-002` and
`demo-critical-002`) and run safe before critical.

The message explicitly states that no verified alternative service is available.
This demonstrates connection warning, not the full alternative-service theme.

## Real/scheduled test

Run `infra/events/live.json` manually. Missing trains or timestamps legitimately
produce unknown, not an artificial alert. Choose trains actually in the current
station window to observe a useful assessment.

For a short scheduled demo, deploy with `ScheduleState=ENABLED` and
`ScheduleExpression=rate(5 minutes)`. Disable immediately after verifying one
scheduled execution. Hourly polling is not timely enough for short connections.

Live checks reuse a result for five minutes and have a hard monitor-only cap of
50 attempted provider requests per UTC calendar month. Failed attempts count.
This is an application budget, not a representation of RailRadar's billing cycle
or remaining allowance. Existing frontend/API live routes bypass this counter;
the overall 500-request quota is not enforced across the entire app.

## Demo evidence and cleanup

Capture the confirmed subscription status, the critical email, DynamoDB record,
CloudWatch `connection_checked` log and persisted HTTP response. Do not show
the API key. Keep SNS confirmation links private.

Disable the schedule after the demo. Delete the stack using the existing cleanup
instructions when finished; the separately created RailRadar secret remains.
