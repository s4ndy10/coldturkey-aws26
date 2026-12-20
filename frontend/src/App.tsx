import { ConnectionSummary } from './components/ConnectionSummary'
import { TrainCard } from './components/TrainCard'
import { TripForm } from './components/TripForm'
import { evaluateConnection } from './lib/connection'
import { formatDate, formatTime } from './lib/time'
import { useRisk } from './useRisk'
import { useTrip } from './useTrip'
import './App.css'

function App() {
  const { trip, data, busy, error, updatedAt, start, refresh, clear } = useTrip()
  const [t1, t2] = data?.trains ?? [null, null]
  const risk = useRisk(t1, t2)

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <svg className="logo" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M7 23V13a6 6 0 0 1 6-6h12" className="logo-line-a" />
            <path d="M13 23v-5a3 3 0 0 1 3-3h9" className="logo-line-b" />
            <circle cx="25" cy="15" r="2.6" className="logo-dot" />
          </svg>
          <div>
            <h1>Connection Tracker</h1>
            <p className="muted small">Live status for your train change</p>
          </div>
        </div>
        {trip && (
          <button className="ghost" onClick={clear}>
            New trip
          </button>
        )}
      </header>

      <main>
        {!trip && <TripForm busy={busy} onSubmit={start} />}
        {!trip && error && (
          <p className="banner error" role="alert">
            {error}
          </p>
        )}

        {trip && (
          <>
            <section className="station-bar">
              <div>
                <p className="eyebrow">Changing at</p>
                <h2>
                  {data?.station.name ?? trip.stationCode} <span className="muted num">{trip.stationCode}</span>
                </h2>
              </div>
              <div className="refresh">
                <span className="muted small">
                  {updatedAt ? `Updated ${formatDate(updatedAt)}, ${formatTime(updatedAt)} IST` : 'Loading…'}
                </span>
                <button onClick={() => void refresh()} disabled={busy}>
                  {busy ? 'Refreshing…' : 'Refresh'}
                </button>
              </div>
            </section>

            {trip.mock && <p className="banner info">Showing sample data from a fixed Indore Jn snapshot, not live.</p>}

            {error && (
              <p className="banner error" role="alert">
                Update failed: {error}.{data && ' Showing the last successful result.'}{' '}
                <button className="link" onClick={() => void refresh()}>
                  Retry
                </button>
              </p>
            )}

            {data && (
              <>
                <ConnectionSummary
                  info={evaluateConnection(t1, t2, risk.risk)}
                  platforms={{ from: risk.fromPlatform, to: risk.toPlatform }}
                  riskLoading={risk.loading}
                  riskError={risk.error}
                />
                <div className="trains">
                  <TrainCard role="arriving" number={trip.train1} data={t1} />
                  <TrainCard role="departing" number={trip.train2} data={t2} />
                </div>
              </>
            )}

            {!data && !error && <p className="muted center">Fetching live status…</p>}
          </>
        )}
      </main>

      <footer className="muted small">Live data via RailRadar · times in IST · refreshes every minute</footer>
    </div>
  )
}

export default App
