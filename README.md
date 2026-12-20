# Reindeers

Live status for your train change. Enter the station where you change trains, the train you arrive on and the one you need to catch. The app tracks both in near real time and tells you whether the connection is still makeable.

Live data comes from the [RailRadar API](https://api.railradar.in). Built for AWS Winter Hacks, December 2026.

## Features

- Track a connection from a station code plus an arriving train and a connecting train
- Live status for both trains: scheduled vs. expected times, delay badge, platform, and whether each has departed
- A plain-language verdict (On track, Tight, At risk, Likely missed, Unknown) with a timeline of your spare time after the platform walk
- Configurable transfer time (default 8 minutes)
- Auto-refresh every minute while the tab is visible, plus a manual Refresh button
- Keeps the last successful result on screen if an update fails, with a Retry link
- Your trip is saved in the browser and restored on reload
- Sample-data mode (fixed Indore Jn snapshot) so you can demo the UI without an API key

## Tech stack

| Layer    | Tools                                               |
|----------|-----------------------------------------------------|
| Frontend | React 19, TypeScript, Vite                          |
| Backend  | Python, FastAPI, Uvicorn, Requests, python-dotenv   |
| Data     | RailRadar API                                       |

## Project structure

```
.
├── backend/
│   ├── app.py                  # FastAPI app and endpoints
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/         # TripForm, TrainCard, ConnectionSummary
│   │   ├── lib/
│   │   │   ├── connection.ts   # connection status logic
│   │   │   └── time.ts         # IST date/time helpers
│   │   ├── api.ts              # backend calls (+ sample-data mode)
│   │   ├── useTrip.ts          # trip state, polling, persistence
│   │   ├── types.ts
│   │   └── App.tsx
│   ├── .env.example
│   └── vite.config.ts
└── AWS_DesignDoc.md            # original design brief
```

## Getting started

### Prerequisites

- Python 3.10+
- A current Node.js LTS
- A RailRadar API key (not needed for sample-data mode)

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
cp .env.example .env
npm run dev
```

Open `http://localhost:5173`.

`frontend/.env`:

```
# Base URL of the FastAPI backend (no trailing slash)
VITE_API_URL=http://127.0.0.1:8000
```

### Try it without an API key

On the first screen, click **Fill demo trip** (Indore Jn, train 12919 → 19343, sample data ticked) and then **Track connection**. This reads a fixed snapshot from the backend's `/` route and never calls RailRadar.

### Other frontend scripts

| Command           | What it does                         |
|-------------------|--------------------------------------|
| `npm run build`   | Type-check and build for production  |
| `npm run preview` | Preview the production build         |
| `npm run lint`    | Run ESLint                           |

## How it works

1. **Create a trip.** The form calls `/add`, which checks that both trains stop at the station and that train 1 arrives before train 2 departs. The trip is saved to `localStorage` only after this succeeds.
2. **Keep it fresh.** The app calls `/trainandstation` every 60 seconds (while the tab is visible) and on demand.
3. **Judge the connection.** The frontend compares train 1's expected arrival with train 2's expected departure, subtracts your transfer time, and picks a status.

### Connection status

```
time to change = train 2 expected departure − train 1 expected arrival
spare time     = time to change − your transfer time
```

| Status        | When                                                                  |
|---------------|-----------------------------------------------------------------------|
| Likely missed | Train 2 has already left, or train 1 arrives after train 2 departs    |
| At risk       | Time to change is less than the transfer time you entered             |
| Tight         | Spare time is under 10 minutes                                        |
| On track      | Spare time is 10 minutes or more                                      |
| Unknown       | A train is outside the live window, or timing data is missing         |

If train 1 starts at the interchange station, its departure time is used in place of an arrival time.

## API reference

| Method | Endpoint           | Query params                                                     | Description |
|--------|--------------------|------------------------------------------------------------------|-------------|
| GET    | `/add`             | `station_code`, `train_1`, `train_2`                             | Validates a new trip and returns station info plus live data for both trains. |
| GET    | `/trainandstation` | `station_code`, `train_1`, `train_2`                             | Returns current live data for the trip. Either train is `null` if it has left the live window. |
| GET    | `/`                | `station_code`                                                   | Sample-data route: returns a fixed Indore Jn snapshot (no RailRadar call). |
| GET    | `/calculaterisk`   | `arrival_text`, `departure_text`, `from_platform`, `to_platform` | Experimental platform-transfer risk estimator. Not used by the UI yet. |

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

## Configuration

| Variable       | Where    | Description                                                      |
|----------------|----------|------------------------------------------------------------------|
| `API_KEY`      | backend  | RailRadar API key                                                |
| `CORS_ORIGINS` | backend  | Allowed frontend origins, comma-separated                        |
| `VITE_API_URL` | frontend | Backend base URL (defaults to `http://127.0.0.1:8000`)          |

`.env` files are git-ignored. Never commit your API key.


## Deployment

[Not deployed yet. Add the link and host here.]

## Team

[Add names and roles.]

## License

[Add a license.]

## Acknowledgements

Live train data by [RailRadar](https://api.railradar.in). Scaffolded with [Vite](https://vite.dev).
