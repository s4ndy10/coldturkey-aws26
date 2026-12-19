import { useState, type FormEvent } from 'react'
import type { SavedTrip } from '../types'

interface Props {
  initial?: Partial<SavedTrip>
  busy: boolean
  onSubmit: (trip: SavedTrip) => void
}

export function TripForm({ initial, busy, onSubmit }: Props) {
  const [stationCode, setStation] = useState(initial?.stationCode ?? '')
  const [train1, setTrain1] = useState(initial?.train1 ?? '')
  const [train2, setTrain2] = useState(initial?.train2 ?? '')
  const [transferMinutes, setTransfer] = useState(initial?.transferMinutes ?? 8)
  const [mock, setMock] = useState(initial?.mock ?? false)
  const [error, setError] = useState<string | null>(null)

  function submit(e: FormEvent) {
    e.preventDefault()
    const s = stationCode.trim().toUpperCase()
    const a = train1.trim()
    const b = train2.trim()
    if (!s || !a || !b) return setError('Fill in the station and both train numbers.')
    if (!/^\d{4,6}$/.test(a) || !/^\d{4,6}$/.test(b)) return setError('Train numbers should be 4–6 digits.')
    if (a === b) return setError('The incoming and connecting trains must be different.')
    setError(null)
    onSubmit({ stationCode: s, train1: a, train2: b, transferMinutes, mock })
  }

  function fillDemo() {
    setStation('INDB')
    setTrain1('12919')
    setTrain2('19343')
    setMock(true)
  }

  return (
    <form className="card trip-form" onSubmit={submit} noValidate>
      <h2>Track a connection</h2>
      <p className="muted">
        Enter the station where you change trains, the train you arrive on and the one you need to catch.
      </p>

      <label>
        Interchange station code
        <input
          value={stationCode}
          onChange={(e) => setStation(e.target.value)}
          placeholder="e.g. INDB"
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={6}
          required
        />
      </label>

      <div className="row">
        <label>
          Arriving train (1)
          <input value={train1} onChange={(e) => setTrain1(e.target.value)} placeholder="e.g. 12919" inputMode="numeric" required />
        </label>
        <span className="arrow" aria-hidden="true">→</span>
        <label>
          Connecting train (2)
          <input value={train2} onChange={(e) => setTrain2(e.target.value)} placeholder="e.g. 19343" inputMode="numeric" required />
        </label>
      </div>

      <label>
        Minutes you need to change platforms
        <input
          type="number"
          min={0}
          max={120}
          value={transferMinutes}
          onChange={(e) => setTransfer(Math.max(0, Number(e.target.value) || 0))}
        />
      </label>

      <label className="check">
        <input type="checkbox" checked={mock} onChange={(e) => setMock(e.target.checked)} />
        Use sample data (Indore Jn snapshot, no API key needed)
      </label>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Checking…' : 'Track connection'}
        </button>
        <button type="button" className="ghost" onClick={fillDemo} disabled={busy}>
          Fill demo trip
        </button>
      </div>
    </form>
  )
}
