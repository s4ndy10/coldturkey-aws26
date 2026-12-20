# Backend AWS smoke test

For the DynamoDB + SNS connection-alert demo, follow
[`NOTIFICATION_DEMO.md`](NOTIFICATION_DEMO.md). `ScheduleState` now controls
that monitor; the original fetch-only probe schedule remains disabled.

EventBridge Scheduler → Python Lambda adapter → existing
`station_and_train_data()` → RailRadar.

The build copies `backend/app.py` unchanged. No backend source edits are needed.
This tests that function, not the FastAPI HTTP routes. The `/` route still uses
sample data; `/trainandstation` makes a live request.

## Build (repository root)

```bash
.venv/bin/python infra/build.py
.venv/bin/python -B -m unittest discover -s infra -p 'test_*.py'
sam validate --lint --template-file infra/template.yaml
```

Requires `uv`, SAM CLI, and network access to the Python package index.
The builder installs Linux x86_64/Python 3.12 wheels under `infra/.package/`.
Only the application source and handler are copied; `.env` is never packaged.
Rebuild after pulling backend updates.

## Deploy

1. In Secrets Manager in Mumbai (`ap-south-1`), create an **Other type of secret**.
   Use **Plaintext** containing only the RailRadar API key (not JSON, not
   `API_KEY=...`). Name it `coldturkey/railradar-test`. Copy its ARN.
   Secrets Manager has a separate storage charge.
2. From the repository root:

   ```bash
   sam deploy --guided --template-file infra/template.yaml --profile coldturkey --region ap-south-1
   ```

3. Choose stack name `coldturkey-backend-test`, provide the secret ARN, and
   keep `ScheduleState=DISABLED`. Allow SAM to create the IAM roles.
   The deploying identity needs permission to read that secret. CloudFormation
   resolves its value into the Lambda environment; no key is put in SAM config.
   Secret rotations require refreshing the function configuration.
4. Open Lambda in the console, find the function from the stack outputs, and
   create a test event using `infra/event.json`. Invoke it manually.
5. Inspect the response and CloudWatch log entry `fetch_completed`.
   `matched_trains` can be 0, 1, or 2: the station's live window may not contain
   both example trains. Choose current train numbers to test two matches.
6. The original probe is now manual-only. For scheduled checks and email alerts,
   use the monitor setup in `NOTIFICATION_DEMO.md`. Keep scheduling disabled
   except during short tests: RailRadar allows 500 calls/month.

This test logs a summary and returns the backend result. Scheduled return values
are not persisted. Duplicate delivery remains possible even with retries disabled.
The existing backend lacks HTTP timeouts and status checking; the Lambda has a
30-second overall timeout. Coordinate those backend improvements with Rudransh.

## Pause / clean up

Redeploy with `ScheduleState=DISABLED` to stop scheduled polling.
Delete the test stack with:

```bash
sam delete --stack-name coldturkey-backend-test --profile coldturkey --region ap-south-1
```

The separately created secret is not deleted with the stack. Delete it in
Secrets Manager when no longer needed.

## HTTP API

The same stack also deploys a separate `HttpBackend` Lambda behind API Gateway
HTTP API. `http_handler.py` wraps the copied FastAPI app with Mangum and adds
`GET /health`. The scheduled probe still uses `handler.handler`.

Build, test and validate using the commands above, then redeploy with the same
stack name and secret ARN. Set `ScheduleState=DISABLED`. Set `CorsOrigins` to
comma-separated frontend origins without spaces or trailing slashes. CORS is
handled by the existing FastAPI middleware, including OPTIONS requests.

Copy `ApiUrl` from the stack outputs, then:

```bash
API_URL="https://YOUR_API_ID.execute-api.ap-south-1.amazonaws.com"
curl -i "$API_URL/health"
curl -i "$API_URL/?station_code=INDB"
curl -i "$API_URL/"
curl -i -X OPTIONS "$API_URL/" \
  -H "Origin: http://localhost:5173" \
  -H "Access-Control-Request-Method: GET"
```

Expect 200, 200 with a sample train list, 422, and 200 with the matching
`access-control-allow-origin` header respectively. These calls do not use RailRadar.
API Gateway throttles bursts, so space out requests if you receive 429.

Set `VITE_API_URL` in `frontend/.env.local` to the output URL, restart Vite (or
rebuild for deployment), and use **Fill demo trip** in sample mode. Add the
deployed frontend origin to `CorsOrigins` when publishing the frontend.

The HTTP API is anonymous as intended for the demo. CORS is not authentication.
Live endpoints consume RailRadar quota; throttling does not enforce the monthly
quota. Keep live polling off until the team implements cache/quota controls.
Health tests only application startup, not provider availability.
