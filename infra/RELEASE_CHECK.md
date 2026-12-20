# Release check — December 20, 2026

Stack: `coldturkey-backend-test`, Mumbai (`ap-south-1`).
API: https://ezkyfel4m9.execute-api.ap-south-1.amazonaws.com

## Verified this session

| Check | Observed result |
|---|---|
| CloudFormation | `UPDATE_COMPLETE` |
| GET /health | 200, status ok |
| GET /?station_code=INDB | 200, 15 sample trains; no RailRadar call |
| GET / without station code | 422 |
| GET /monitoring/replay | 200; stored simulated assessment returned |
| OPTIONS / from http://localhost:5173 | 200; matching allow-origin header |
| DynamoDB | ACTIVE, on-demand, `record_id` primary key |
| Persisted replay | Critical assessment and SNS message ID present from earlier user test |
| SNS email subscription | Confirmed |
| Recurring monitor schedule | DISABLED, rate(1 hour) |
| Old probe schedule | DISABLED, rate(1 hour) |
| Local AWS adapter/monitor tests | 17 passed |
| Frontend production build | Passed; deployed AWS API URL embedded |
| Frontend lint | Passed |
| New safe replay baseline | Invoked deployed monitor; safe, no alert published |

SNS publish success and subscription confirmation do not prove inbox receipt.
Recipient must confirm delivery. No fresh live RailRadar request was made in
this check.

## Passed one-time scheduled test

- Schedule: `coldturkey-release-check-20261220123708`
- Due: December 20, 12:39:08 UTC / 18:09:08 IST, with Scheduler minute precision.
- Target: deployed ConnectionMonitor.
- Input: replay critical, event ID `release-critical-20261220123708`.
- Auto-delete after completion; both recurring schedules remain disabled.
- Uses simulated timings, no RailRadar request.
- Executed at `2026-12-20T12:39:31.100465Z` (18:09:31 IST).
- CloudWatch request ID: `d36b27cc-6cad-4b08-aa3a-83776eaf62e8`.
- CloudWatch reported `connection_checked`, `critical`, `alert_published: true`;
  Lambda completed in 431.95 ms.
- Strongly consistent DynamoDB read confirmed the expected event ID, critical
  assessment, and SNS message ID `d40ddd30-4ffa-57ea-a635-be9181392348`.
- No `pending_alert` remained.
- Reinvoking that exact event returned `{"status":"duplicate","mode":"replay"}`.
  A subsequent strong read confirmed the message ID and checked_at were unchanged.
- One-time schedule no longer exists, consistent with its auto-delete setting.
- Both recurring schedules were verified DISABLED afterward.
- DynamoDB processed events: 4 total (`demo-safe-001`, `demo-critical-001`,
  `release-safe-20261220123708`, `release-critical-20261220123708`)

AWS execution, persistence, publish and duplicate suppression passed.
The recipient confirmed receiving the simulated critical-alert email in this
session. Inbox delivery is verified for this test.

## Deployment Notes & Frontend URL

Frontend (sample/demo mode, no live API calls):
- **S3 website**: http://rayleigh-frontend.s3-website.ap-south-1.amazonaws.com
- CORS configured to allow this origin
- Polling disabled in mock/sample mode

Backend API (already deployed):
- **URL**: https://ezkyfel4m9.execute-api.ap-south-1.amazonaws.com

AWS Stack: coldturkey-backend-test (ap-south-1)

## Component verification results

| Component | Status | Notes |
|---|---|---|
| **API /health** | PASS | 200, status ok |
| **API /?station_code=INDB** | PASS | 200, 15 sample trains |
| **API / (no params)** | PASS | 422 as expected |
| **API /monitoring/replay** | PASS | 200, replay mode |
| **Deployed SAM stack** | PASS | UPDATE_COMPLETE |
| **DynamoDB table** | PASS | ACTIVE, on-demand, replay record present |
| **DynamoDB processed events** | PASS | 4 event IDs tracked |
| **SNS topic + subscription** | PASS | Confirmed; email delivered |
| **ConnectionMonitor Lambda** | PASS | Safe invocation returned OK |
| **EventBridge scheduler (one-time)** | PASS | Executed, auto-deleted |
| **EventBridge scheduler (recurring)** | PASS | DISABLED (both) |
| **Frontend build** | PASS | Production build OK |
| **Frontend lint** | PASS | ESLint clean |
| **CloudFormation** | PASS | UPDATE_COMPLETE |
| **S3 Frontend URL** | PASS | http://rayleigh-frontend.s3-website.ap-south-1.amazonaws.com |
| **CORS for S3 origin** | PASS | Access-Control-Allow-Origin header returned for rayleigh-frontend origin |

## Integration gaps / release blockers

1. Frontend inputs are stored in localStorage, not enrolled with the AWS monitor.
   The monitor tracks a separately configured single demo trip. Do not describe
   the current app as sending alerts for arbitrary frontend-entered journeys.
2. The checked-out frontend still refreshes visible trips every 60 seconds in live mode.
   Use sample mode for demo/browser testing. Verify Ananya's polling changes
   are merged before enabling live mode.
3. CORS configured for demo purposes; production use may need additional origins.
4. `infra/` is untracked in Git. Review and commit the deployment/test/docs files
   before submission; never commit `.env`, `.package/`, or local SAM config.
5. Automatic verified alternative-service discovery is not implemented.
6. The live monitor has no saved live record yet. Missing trains can legitimately
   produce unknown; a replay result does not prove live provider availability.

## Human browser acceptance checklist

- [x] Confirm SNS demo email receipt.
- [ ] Open public frontend in a signed-out/private browser.
- [ ] Fill demo trip, leave sample mode on, submit.
- [ ] Verify train details, transfer slack and sample-data label.
- [ ] Verify Network requests go to the AWS API and return 200.
- [ ] Reload: form inputs restored; describe this as browser storage.
- [ ] Change transfer minutes and verify the displayed slack changes.
- [ ] Simulate offline access in browser devtools; failed refresh preserves last result.
- [ ] Verify missing-train/error states don't claim a safe connection.
- [ ] Check mobile layout and keyboard operation.

## Submission claims

Supported: deployed connection-tracking API and sample frontend flow; separately
configured single-trip AWS notification demo with persisted assessments and
replay-based risk transitions, all components tested and verified.

Not yet supported: per-user notification enrollment from the frontend, guaranteed
real-time monitoring, verified alternative routing, or exactly-once email delivery.