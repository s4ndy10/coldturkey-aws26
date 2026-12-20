# Rayleigh

Live status for your train change. Enter the station where you change trains, the train you arrive on and the one you need to catch. Rayleigh tracks both trains in near real time and gives you a 0–100 risk score for making the connection, based on the delays and the platforms involved.

Live data comes from the [RailRadar API](https://api.railradar.in). Built for AWS Winter Hacks, December 2026.

## Live demo

| What          | Link |
|---------------|------|
| Frontend      | http://rayleigh-frontend.s3-website.ap-south-1.amazonaws.com |
| Backend API   | https://ezkyfel4m9.execute-api.ap-south-1.amazonaws.com (try `/health`) |

Both run in AWS Mumbai (`ap-south-1`). The frontend is served over plain HTTP from an S3 website.

## Features

- Track a connection from a station code plus an arriving train and a connecting train
- Live status for both trains: scheduled vs. expected times, delay badge, platform, and whether each has departed
- Platform-aware **risk score (0–100)** with a plain-language verdict (On track, Tight, At risk, Likely missed, Unknown)
- Auto-refresh every minute while the tab is visible, plus a manual Refresh button
- Keeps the last successful result on screen if an update fails, with a Retry link
- Your trip is saved in the browser and restored on reload
- Light and dark theme
- AWS connection-alert demo: a scheduled Lambda checks one configured trip and emails an alert through SNS when the connection becomes critical (see [AWS architecture](#aws-architecture))

## Tech stack

| Layer          | Tools                                                                 |
|----------------|-----------------------------------------------------------------------|
| Frontend       | React 19, TypeScript, Vite                                            |
| Backend        | Python, FastAPI, Requests, python-dotenv                              |
| Cloud          | AWS SAM, Lambda, API Gateway (HTTP API), DynamoDB, SNS, EventBridge Scheduler, Secrets Manager, CloudWatch, S3 |
| Data           | RailRadar API                                                         |

## Project structure

```
.
├── backend/                     # FastAPI app
│   ├── app.py
│   └── requirements.txt
├── frontend/                    # React + Vite app
│   ├── src/
│   │   ├── components/          # TripForm, TrainCard, ConnectionSummary, RiskMeter, ThemeToggle
│   │   ├── lib/                 # connection.ts (status logic), time.ts (IST helpers)
│   │   ├── api.ts               # backend calls
│   │   ├── useTrip.ts           # trip state, polling, persistence
│   │   ├── useRisk.ts           # fetches the risk score
│   │   └── useTheme.ts
│   └── .env.example
├── infra/                       # AWS deployment (SAM) and tests
│   ├── template.yaml            # all AWS resources
│   ├── handler.py               # scheduled probe Lambda
│   ├── http_handler.py          # FastAPI on Lambda via Mangum, plus /health and /monitoring
│   ├── connection_monitor.py    # monitor Lambda: DynamoDB state and SNS alerts
│   ├── build.py                 # builds the Lambda package
│   ├── events/                  # sample test events (safe, critical, missing, live)
│   ├── README.md
│   ├── NOTIFICATION_DEMO.md
│   └── RELEASE_CHECK.md
└── AWS_DesignDoc.md             # original design brief
```

## Getting started (run locally)

### Prerequisites

- Python 3.10+
- A current Node.js LTS
- A RailRadar API key (all trip lookups are live)

### 1. Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
pip install uvicorn              # see Known issues
```

Create `backend/.env`:

```
API_KEY=your_railradar_api_key
# Optional, comma-separated. Defaults to the Vite dev server origins.
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
```

Start the server:

```bash
uvicorn app:app --reload
```

The API runs at `http://127.0.0.1:8000`, with interactive docs at `/docs`.

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env             # Windows: copy .env.example .env
npm run dev
```

Open `http://localhost:5173`.

`frontend/.env`:

```
# Base URL of the FastAPI backend (no trailing slash)
VITE_API_URL=http://127.0.0.1:8000
```

To use the deployed API instead of a local backend, set `VITE_API_URL` to the API URL above.

### Other frontend scripts

| Command           | What it does                         |
|-------------------|--------------------------------------|
| `npm run build`   | Type-check and build for production  |
| `npm run preview` | Preview the production build         |
| `npm run lint`    | Run ESLint                           |

## How it works

1. **Create a trip.** The form calls `/add`, which checks that both trains stop at the station and that train 1 arrives before train 2 departs. The trip is saved to `localStorage` only after this succeeds.
2. **Keep it fresh.** The app calls `/trainandstation` every 60 seconds (while the tab is visible) and on demand.
3. **Score the connection.** The frontend sends both expected times and both platform numbers to `/calculaterisk` and shows the result as a risk meter and a status.

### Risk score

`/calculaterisk` estimates how long the walk between platforms takes, then compares it with the time you have.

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

The platform pairs reflect one station's layout, so treat the transfer times as estimates, not official walking times.

## API reference

| Method | Endpoint              | Query params                                                     | Description |
|--------|-----------------------|------------------------------------------------------------------|-------------|
| GET    | `/add`                | `station_code`, `train_1`, `train_2`                             | Validates a new trip and returns station info plus live data for both trains. |
| GET    | `/trainandstation`    | `station_code`, `train_1`, `train_2`                             | Current live data for the trip. A train is `null` if it has left the live window. |
| GET    | `/calculaterisk`      | `arrival_text`, `departure_text`, `from_platform`, `to_platform` | Risk score for a platform change. Times are ISO 8601, platforms are integers. Does not call RailRadar. |
| GET    | `/`                   | `station_code`                                                   | Returns a fixed Indore Jn sample snapshot. Does not call RailRadar. |
| GET    | `/health`             | none                                                             | Health check. Deployed API only. |
| GET    | `/monitoring/{mode}`  | none                                                             | Latest saved monitor result, where `mode` is `live` or `replay`. Deployed API only. |

Example:

```
GET /add?station_code=INDB&train_1=22983&train_2=22984
```

```json
{
  "station": { "code": "INDB", "name": "Indore Jn", "city": "Indore" },
  "trains": [ { "...": "train 1 live data" }, { "...": "train 2 live data" } ]
}
```

Validation failures come back as `{ "error": "..." }`. HTTP 502 means RailRadar was unreachable or returned bad data.

## AWS architecture

```
Browser ──► S3 static website
   │
   └──► API Gateway (HTTP API) ──► HttpBackend Lambda (FastAPI via Mangum) ──► RailRadar

EventBridge Scheduler ──► ConnectionMonitor Lambda ──► RailRadar
                                  │
                                  ├──► DynamoDB (assessments, alert state, usage counter)
                                  └──► SNS ──► email alert
```

The RailRadar key is stored in Secrets Manager. All resources are defined in `infra/template.yaml`.

**What the notification demo does.** One trip, set at deploy time (`StationCode`, `Train1`, `Train2`, `TransferMinutes`), is checked on a schedule. Slack is the expected departure minus the expected arrival minus the transfer time:

- Negative slack: critical alert right away.
- 0 to 5 minutes: warning, after two distinct fresh observations.
- More than 5 minutes: safe, and the alert state resets.
- Missing or stale data: unknown, with no alert.

These rules are a demo policy, not a validated railway risk model.

**Replay mode** runs the same logic on synthetic events (`infra/events/`), so you can demo the alert flow with zero RailRadar calls.

### Deploy and test

Requires an AWS account and profile, the SAM CLI and `uv`. Commands run from the repo root; on Windows use `.venv\Scripts\python` instead of `.venv/bin/python`.

```bash
uv pip install --python .venv/bin/python -r infra/requirements-test.txt
.venv/bin/python infra/build.py
.venv/bin/python -B -m unittest discover -s infra -p 'test_*.py'
sam validate --lint --template-file infra/template.yaml
sam deploy --guided --template-file infra/template.yaml --region ap-south-1
```

Create the Secrets Manager secret first and keep `ScheduleState=DISABLED` except during short tests. Full steps, the demo script and cleanup are in [`infra/README.md`](infra/README.md) and [`infra/NOTIFICATION_DEMO.md`](infra/NOTIFICATION_DEMO.md). Verification results are in [`infra/RELEASE_CHECK.md`](infra/RELEASE_CHECK.md).

## Configuration

| Variable       | Where    | Description                                                      |
|----------------|----------|------------------------------------------------------------------|
| `API_KEY`      | backend  | RailRadar API key (a Secrets Manager secret when deployed)       |
| `CORS_ORIGINS` | backend  | Allowed frontend origins, comma-separated (the `CorsOrigins` parameter when deployed) |
| `VITE_API_URL` | frontend | Backend base URL (defaults to `http://127.0.0.1:8000`)           |

`.env` files are git-ignored. Never commit your API key.


## Team

[Add names and roles.]

## License

[Add a license.]

## Acknowledgements

Live train data by [RailRadar](https://api.railradar.in). Scaffolded with [Vite](https://vite.dev).
