import { ConnectionSummary } from './components/ConnectionSummary'
import { TrainCard } from './components/TrainCard'
import { ThemeToggle } from './components/ThemeToggle'
import { TripForm } from './components/TripForm'
import { evaluateConnection } from './lib/connection'
import { DEMO_SCENARIOS } from './lib/demo'
import { formatDate, formatTime } from './lib/time'
import { useRisk } from './useRisk'
import { useTheme } from './useTheme'
import { useTrip } from './useTrip'
import './App.css'

function App() {
  const { trip, data, busy, error, updatedAt, start, refresh, clear } = useTrip()
  const [t1, t2] = data?.trains ?? [null, null]
  const risk = useRisk(t1, t2, trip?.mock)
  const { theme, toggle } = useTheme()

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <img className="logo" src="/brand/rayleigh-mark.svg" alt="" />
          <h1>
            rayleigh<span className="brand-dot">.</span>
          </h1>
        </div>
        <div className="top-actions">
          {trip && (
            <button className="ghost" onClick={clear}>
              New trip
            </button>
          )}
          <ThemeToggle theme={theme} onToggle={toggle} />
        </div>
      </header>

      <main>
        {!trip && <TripForm busy={busy} onSubmit={start} />}
        {!trip && error && (
          <p className="banner error" role="alert">
            {error}
          </p>
        )}
        {(!trip || trip.mock) && (
          <section className="card trip-form" aria-label="Judge demo">
            <h2>Try the demo — available anytime</h2>
            <p className="muted">Explore a simulated Indore connection. No backend or live train availability needed.</p>
            <div className="actions">
              {DEMO_SCENARIOS.map(({ id, label }) => (
                <button
                  key={id}
                  className={id === 'on-track' ? 'primary' : 'ghost'}
                  disabled={busy}
                  aria-pressed={trip?.mock && trip.scenario === id}
                  onClick={() => void start({ stationCode: 'INDB', train1: '12919', train2: '19343', mock: true, scenario: id })}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>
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

            {trip.mock && <p className="banner info"><strong>Sample data — not live.</strong> Simulated times are relative to when you load or refresh the demo. Risk is calculated locally. Choose New trip to use live tracking.</p>}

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

      <footer className="muted small">{trip?.mock ? 'Simulated demo data' : 'Live data via RailRadar'} · times in IST</footer>
    </div>
  )
}

export default App
