import { useState, type FormEvent } from 'react'
import type { SavedTrip, StationLiveResponse, TrainAtStation } from '../types'
import { findStationTrains } from '../api'
import { arrivalTimes, departureTimes, formatDate, formatTime } from '../lib/time'
import { StationSearch } from './StationSearch'

interface Props {
  initial?: Partial<SavedTrip>
  busy: boolean
  onSubmit: (trip: SavedTrip) => void
}

export function TripForm({ initial, busy, onSubmit }: Props) {
  const [stationCode, setStation] = useState(initial?.stationCode ?? '')
  const [train1, setTrain1] = useState(initial?.train1 ?? '')
  const [train2, setTrain2] = useState(initial?.train2 ?? '')
  const [stationData, setStationData] = useState<StationLiveResponse | null>(null)
  const [finding, setFinding] = useState(false)
  const [checkedAt, setCheckedAt] = useState<Date | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function findTrains() {
    const code = stationCode.trim().toUpperCase()
    if (!/^[A-Z0-9]{2,10}$/.test(code)) {
      setError('Enter a valid station code, such as INDB.')
      return
    }
    setFinding(true)
    setError(null)
    setStationData(null)
    setTrain1('')
    setTrain2('')
    setStation(code)
    try {
      setStationData(await findStationTrains(code))
      setCheckedAt(new Date())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setFinding(false)
    }
  }

  const arriving = stationData?.trains.filter(t =>
    t.live.type !== 'departed' && Boolean(t.live.expectedArrivalTime),
  ) ?? []
  const selectedArrival = arriving.find(t => t.train.number === train1)
  const connecting = stationData?.trains.filter(t => {
    if (!selectedArrival || t.train.number === train1 || t.live.type === 'departed') return false
    const arrival = arrivalTimes(selectedArrival).expected
    const departure = departureTimes(t).expected
    if (!t.live.expectedDepartureTime || !arrival || !departure) return false
    // Match the backend's scheduled-order validation as well as live availability.
    const scheduledArrival = arrival.getTime() - (selectedArrival.live.delayMinutes ?? 0) * 60000
    const scheduledDeparture = departure.getTime() - (t.live.delayMinutes ?? 0) * 60000
    return departure.getTime() > Math.max(arrival.getTime(), checkedAt?.getTime() ?? 0)
      && scheduledDeparture > scheduledArrival
  }) ?? []
  const optionLabel = (t: TrainAtStation, incoming: boolean) => {
    const time = (incoming ? arrivalTimes(t) : departureTimes(t)).expected
    return `${t.train.number} · ${t.train.name} · ${time ? formatDate(time) : ''} ${formatTime(time)} IST · Platform ${t.stop.platform ?? '?'} · ${t.live.delayMinutes ?? 0} min delay`
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const s = stationCode.trim().toUpperCase()
    const a = train1.trim()
    const b = train2.trim()
    if (!s || !a || !b) return setError('Fill in the station and both train numbers.')
    if (!/^\d{4,6}$/.test(a) || !/^\d{4,6}$/.test(b)) return setError('Train numbers should be 4–6 digits.')
    if (a === b) return setError('The incoming and connecting trains must be different.')
    setError(null)
    onSubmit({ stationCode: s, train1: a, train2: b, mock: false })
  }

  return (
    <form className="card trip-form" onSubmit={submit} noValidate>
      <h2>Track a live connection</h2>
      <p className="muted">
        Enter the station where you change trains and two trains currently in its live window.
        Find available trains first, then choose your arrival and a later departure.
        For testing at any time, use the sample demo below.
      </p>

      <StationSearch
        value={stationCode}
        onChange={value => { setStation(value); setStationData(null); setTrain1(''); setTrain2(''); setError(null) }}
        disabled={finding || busy}
      />
      <button type="button" onClick={() => void findTrains()} disabled={finding || busy}>
        {finding ? 'Finding trains…' : 'Find trains at this station'}
      </button>

      {stationData && (
        <section aria-label="Live station results">
          <h3>{stationData.station.name} — trains in the live window</h3>
          <p className="muted small">
            {stationData.trains.length} trains reported.
            {stationData.window?.from && stationData.window?.to && ` Window: ${stationData.window.from}–${stationData.window.to} IST.`}
            {checkedAt && ` Fetched ${formatTime(checkedAt)} IST.`}
            {' '}Availability can change; tracking checks again.
          </p>
          {stationData.trains.length === 0 ? (
            <p>No trains reported right now. Refresh the search, change station, or try the sample demo below.</p>
          ) : (
            <>
              <label>
                Choose arriving train
                <select value={train1} onChange={e => { setTrain1(e.target.value); setTrain2('') }} disabled={busy}>
                  <option value="">Select an arriving train</option>
                  {arriving.map((t, i) => <option key={`${t.train.number}-${i}`} value={t.train.number}>{optionLabel(t, true)}</option>)}
                </select>
              </label>
              {arriving.length === 0 && <p>No arriving trains available to select. Try another station or the sample demo.</p>}
              <label>
                Choose connecting train
                <select value={train2} onChange={e => setTrain2(e.target.value)} disabled={!selectedArrival || busy}>
                  <option value="">Select a later departing train</option>
                  {connecting.map((t, i) => <option key={`${t.train.number}-${i}`} value={t.train.number}>{optionLabel(t, false)}</option>)}
                </select>
              </label>
              {selectedArrival && connecting.length === 0 && <p>No later connection in this live window. Choose another arrival, refresh the search, change station, or try the demo.</p>}
              <details>
                <summary>View all {stationData.trains.length} reported trains</summary>
                {stationData.trains.map((t, i) => (
                  <p key={`${t.train.number}-${i}`} className="small">
                    <strong>{t.train.number} · {t.train.name}</strong><br />
                    Arrives {formatTime(arrivalTimes(t).expected)} · Departs {formatTime(departureTimes(t).expected)} IST
                    {' · '}Platform {t.stop.platform ?? 'unknown'} · {t.live.delayMinutes ?? 0} min delay · {t.live.type}
                  </p>
                ))}
              </details>
            </>
          )}
        </section>
      )}

      {!stationData && <div className="row">
        <label>
          Arriving train (1)
          <input value={train1} onChange={(e) => setTrain1(e.target.value)} placeholder="e.g. 12919" inputMode="numeric" required />
        </label>
        <span className="arrow" aria-hidden="true">→</span>
        <label>
          Connecting train (2)
          <input value={train2} onChange={(e) => setTrain2(e.target.value)} placeholder="e.g. 19343" inputMode="numeric" required />
        </label>
      </div>}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="actions">
        <button type="submit" className="primary" disabled={busy || finding || !train1 || !train2}>
          {busy ? 'Checking…' : 'Track connection'}
        </button>
      </div>
    </form>
  )
}
