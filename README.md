# Rayleigh

**Will you make your connection? Rayleigh tells you, live.**
Enter the station where you change trains, the train you arrive on and the one you need to catch. Rayleigh tracks both trains in near real time and gives you a 0–100 risk score. The score accounts for current delays and for how far you have to walk between the two platforms.

Built for **WeMakeDevs × AWS Winter Hacks 2026** (17–20 December 2026) on AWS in Mumbai (`ap-south-1`).

| | |
|---|---|
| ▶ **Try the app** | [http://rayleigh-frontend.s3-website.ap-south-1.amazonaws.com](http://coldturkey-frontend-2026.s3-website.ap-south-1.amazonaws.com/) |
| 🔌 **Live API** | https://ezkyfel4m9.execute-api.ap-south-1.amazonaws.com ([`/health`](https://ezkyfel4m9.execute-api.ap-south-1.amazonaws.com/health), [`/monitoring/replay`](https://ezkyfel4m9.execute-api.ap-south-1.amazonaws.com/monitoring/replay)) |
| 🎬 **Demo video** | https://youtu.be/T_vMczpsMts |
| 📐 **Architecture** | [AWS architecture](#aws-architecture) |
| ✅ **Verification report** | [infra/RELEASE_CHECK.md](infra/RELEASE_CHECK.md) |

Homepage
![Homepage](images/i1.png)
Toggle for light mode
![Light mode](images/i6.png)
Search for station by city
![Search station](images/i2.png)
Select trains
![Select trains](images/i4.png)
Check risk
![Check risk](images/i5.png)
SNS Alert sent to mail
 <img width="1424" height="457" alt="Screenshot From 2026-12-21 01-55-32" src="https://github.com/user-attachments/assets/0ec714c8-135a-450c-bd87-a5720d69a3e1" />

## The problem

You are travelling home for winter break on two trains. The first one runs late, and now you have to guess whether you'll still catch the second. Train apps show you each delay separately, so you have to do the sums yourself. They also ignore the part that decides many close connections: how long it takes to walk from platform 1 to platform 9 with a bag.

## What Rayleigh does

| | |
|---|---|
| 🚆 **Live status for both trains** | Scheduled vs. expected times, delay, platform, and whether each train has already departed. Data comes from the [RailRadar API](https://api.railradar.in). |
| 🎯 **A risk score you can act on** | A 0–100 meter with a plain verdict: On track, Tight, At risk, Likely missed or Unknown. |
| 🚶 **Platform-aware walking time** | The backend estimates the change from the two platforms: same platform, a shared island, or stairs. |
| 🔄 **Stays fresh** | Refreshes every minute while the tab is visible, and keeps the last good result on screen if an update fails. |
| 💾 **Remembers your trip** | Your trip is stored in your browser and restored on reload. |
| 📧 **Connection alerts (demo)** | A scheduled Lambda checks one configured trip and emails you through SNS when the connection becomes critical. |
| 🌗 **Light and dark theme** | Follows your system setting, with a toggle. |

## Try it in 2 minutes (for judges)

1. Open the [app](http://rayleigh-frontend.s3-website.ap-south-1.amazonaws.com).
2. Enter a station code and two train numbers that both stop there within the next few hours. RailRadar's live window covers about 2 hours back and 4 hours ahead. [Add a known-good example here, e.g. `INDB`, `22983`, `22984`.]
3. Press **Track connection**. You'll see both trains, the risk meter, and a verdict. Press **Refresh** to re-check.
4. Reload the page. Your trip is restored from browser storage.
5. Open [`/monitoring/replay`](https://ezkyfel4m9.execute-api.ap-south-1.amazonaws.com/monitoring/replay). This shows the alert pipeline's saved result, a simulated critical connection that was stored in DynamoDB and emailed through SNS. It uses no RailRadar calls.

The alert email and `/monitoring/replay` data are **simulated** and labelled that way. The trip tracker itself uses real live data.

## How the risk score works

`/calculaterisk` estimates the walk between platforms, then compares it with the time you actually have:

| Route                                           | Transfer time          |
|-------------------------------------------------|------------------------|
| Same platform                                   | 3 min                  |
| Shared island platform (2–3, 4–5, 6–7, … 20–21) | 5 min                  |
| Stairs between any other platforms              | 3 + 2 × platform gap   |

```
margin     = (train 2 departure − train 1 arrival) − transfer time
risk index = 75 − 5 × margin, clamped to 0–100
```

| Margin (min) | Risk      | Status in the app |
|--------------|-----------|-------------------|
| ≥ 10         | Very low  | On track          |
| 6 to < 10    | Low       | On track          |
| 3 to < 6     | Medium    | Tight             |
| 0 to < 3     | High      | At risk           |
| < 0          | Very high | At risk           |

Two cases override the score: **Likely missed** (train 2 already left, or train 1 arrives after train 2 departs) and **Unknown** (a train is outside the live window, or a platform isn't announced yet).

This is a simple rule-based estimate, not a validated railway model. The platform pairs reflect one station's layout.

## How the alerts work

One trip, set at deploy time (`StationCode`, `Train1`, `Train2`, `TransferMinutes`), is checked by a scheduled Lambda. Slack is the expected departure minus the expected arrival minus the transfer time:

| Slack | Result |
|---|---|
| Negative | **Critical** alert right away |
| 0 to 5 minutes | **Warning**, only after two distinct fresh observations |
| More than 5 minutes | **Safe**, and the alert state resets |
| Missing or stale data | **Unknown**, and no alert |

Guards against bad alerts:
- Repeated provider timestamps don't count as new confirmation.
- The same event ID is never processed twice, and the same severity never alerts twice.
- A DynamoDB lock stops two monitor runs from overlapping.
- Live checks are reused for 5 minutes and capped at 50 provider requests per month, to protect the RailRadar quota.
- If SNS fails, the alert stays in an outbox and is retried.

These rules are a demo policy, not a validated risk model.

## How AWS is used

| Service | What it does in Rayleigh |
|---|---|
| **Amazon S3** (static website) | Hosts the React frontend |
| **Amazon API Gateway** (HTTP API) | Public API in front of the backend, with throttling |
| **AWS Lambda** ×3 | `HttpBackend` runs the FastAPI app through Mangum. `ConnectionMonitor` runs the alert logic. `BackendProbe` is a manual smoke test. |
| **Amazon DynamoDB** (on-demand) | Saved assessments, alert state, a lock and a monthly usage counter. Records expire after 7 days. |
| **Amazon SNS** | Emails the connection alert |
| **Amazon EventBridge Scheduler** | Triggers the monitor on a schedule (off by default, enabled for short tests) |
| **AWS Secrets Manager** | Holds the RailRadar API key. It is never placed in code or config files. |
| **Amazon CloudWatch Logs** | Structured logs for every function |
| **AWS SAM / CloudFormation** | The backend resources are defined in [`infra/template.yaml`](infra/template.yaml) |

## AWS architecture

```mermaid
flowchart LR
  U([Traveller]) --> S3[S3 website<br/>React app]
  S3 -->|HTTPS| API[API Gateway<br/>HTTP API]
  API --> H[Lambda: HttpBackend<br/>FastAPI + Mangum]
  H --> RR[(RailRadar API)]
  SM[Secrets Manager] -.API key.-> H
  SCH[EventBridge Scheduler] --> M[Lambda: ConnectionMonitor]
  SM -.API key.-> M
  M --> RR
  M --> DDB[(DynamoDB<br/>assessments + alert state)]
  M --> SNS[SNS topic] --> E([Alert email])
  H -->|/monitoring| DDB
```

## Verified on AWS

On 20 December 2026 we checked the deployed stack (details in [`infra/RELEASE_CHECK.md`](infra/RELEASE_CHECK.md)):

- CloudFormation stack `UPDATE_COMPLETE`
- `/health` returns 200, `/` without a station code returns 422 as expected
- CORS preflight from `localhost:5173` and from the S3 site returns the right header
- A one-time scheduled run executed the monitor, wrote a critical assessment to DynamoDB and published to SNS
- Re-running the same event returned `duplicate`, with no second alert
- The alert email was received and confirmed by a person
- 17 automated infra tests pass (AWS mocked with Moto), plus frontend lint and a production build

## Run it locally

**Prerequisites:** Python 3.10+, a current Node.js LTS, and a RailRadar API key.

### 1. Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
pip install uvicorn
```

Create `backend/.env`:

```
API_KEY=your_railradar_api_key
# Optional, comma-separated. Defaults to the Vite dev server origins.
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

```bash
uvicorn app:app --reload         # http://127.0.0.1:8000, docs at /docs
```

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env             # Windows: copy .env.example .env
npm run dev                      # http://localhost:5173
```

`frontend/.env` sets the backend URL (`VITE_API_URL=http://127.0.0.1:8000`). Point it at the deployed API URL above to skip running the backend.

| Frontend command  | What it does                         |
|-------------------|--------------------------------------|
| `npm run build`   | Type-check and build for production  |
| `npm run preview` | Preview the production build         |
| `npm run lint`    | Run ESLint                           |

## Deploy your own

Requires an AWS account and profile, the SAM CLI and `uv`. Run from the repo root (on Windows use `.venv\Scripts\python`):

```bash
uv pip install --python .venv/bin/python -r infra/requirements-test.txt
.venv/bin/python infra/build.py
.venv/bin/python -B -m unittest discover -s infra -p 'test_*.py'
sam validate --lint --template-file infra/template.yaml
sam deploy --guided --template-file infra/template.yaml --region ap-south-1
```

Create the Secrets Manager secret (plain-text RailRadar key) first, and keep `ScheduleState=DISABLED` except during short tests. To clean up, run `sam delete`, then delete the secret yourself. Full steps are in [`infra/README.md`](infra/README.md) and [`infra/NOTIFICATION_DEMO.md`](infra/NOTIFICATION_DEMO.md).

| Parameter / variable | Where | Description |
|---|---|---|
| `API_KEY` | backend | RailRadar key (a Secrets Manager secret when deployed) |
| `CORS_ORIGINS` / `CorsOrigins` | backend / SAM | Allowed frontend origins, comma-separated |
| `VITE_API_URL` | frontend | Backend base URL |
| `StationCode`, `Train1`, `Train2`, `TransferMinutes` | SAM | The one trip the alert monitor watches |
| `AlertEmail`, `ScheduleState`, `ScheduleExpression` | SAM | Where alerts go, and whether the monitor runs on a schedule |

`.env` files are git-ignored. Never commit your API key.

## API reference

| Method | Endpoint              | Query params                                                     | Description |
|--------|-----------------------|------------------------------------------------------------------|-------------|
| GET    | `/add`                | `station_code`, `train_1`, `train_2`                             | Validates a new trip and returns station info plus live data for both trains |
| GET    | `/trainandstation`    | `station_code`, `train_1`, `train_2`                             | Current live data for the trip. A train is `null` if it has left the live window. |
| GET    | `/calculaterisk`      | `arrival_text`, `departure_text`, `from_platform`, `to_platform` | Risk score for a platform change. Times are ISO 8601. No RailRadar call. |
| GET    | `/`                   | `station_code`                                                   | Fixed Indore Jn sample snapshot. No RailRadar call. |
| GET    | `/health`             | none                                                             | Health check (deployed API only) |
| GET    | `/monitoring/{mode}`  | none                                                             | Latest saved monitor result, `mode` = `live` or `replay` (deployed API only) |

Validation failures return `{ "error": "..." }`. HTTP 502 means RailRadar was unreachable or returned bad data.

## Repo layout

| Path | What |
|---|---|
| `backend/` | FastAPI app: live lookups and the risk calculation |
| `frontend/` | React 19 + TypeScript + Vite app (trip form, train cards, risk meter, theme) |
| `infra/` | AWS SAM template, Lambda handlers, build script, test events and tests |
| `infra/events/` | Sample events: `safe`, `critical`, `missing`, `live` |
| `AWS_DesignDoc.md` | Original design brief. The shipped scope is narrower; see below. |

## Docs

| Doc | What's in it |
|---|---|
| [infra/README.md](infra/README.md) | Build, deploy, HTTP API checks and cleanup |
| [infra/NOTIFICATION_DEMO.md](infra/NOTIFICATION_DEMO.md) | The alert pipeline, rules, data model and demo script |
| [infra/RELEASE_CHECK.md](infra/RELEASE_CHECK.md) | What was verified on AWS and what is still a gap |
| [AWS_DesignDoc.md](AWS_DesignDoc.md) | The original plan |

## License

Licensed under the GNU General Public License v3.0. See [LICENSE](LICENSE).

## Credits

Live train data by [RailRadar](https://api.railradar.in). Frontend scaffolded with [Vite](https://vite.dev).

## Team Roles and Responsibilities

| | |
|---|---|
| **Sandeep Balaji** | Team Lead, Backend Integration and AWS Deployment  |
| **Rudransh Mathur** | Core backend logic and connection-risk algorithm |
| **Mohamed Saif Ali** | Documentation,  project communication, and submission preparation |
| **Ananya Sahani** | Frontend development and UI/UX |
