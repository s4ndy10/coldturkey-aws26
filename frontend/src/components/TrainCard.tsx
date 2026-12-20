import type { TrainAtStation } from '../types'
import { arrivalTimes, departureTimes, formatTime } from '../lib/time'

interface Props {
  role: 'arriving' | 'departing'
  number: string
  data: TrainAtStation | null
}

const LIVE_LABEL: Record<string, string> = {
  'not-started': 'Not started',
  upcoming: 'On the way',
  'at-station': 'At station',
  departed: 'Departed',
}

function DelayBadge({ minutes }: { minutes?: number }) {
  if (minutes == null) return null
  if (minutes <= 0)
    return <span className="badge ok">{minutes < 0 ? `${-minutes} min early` : 'On time'}</span>
  return <span className={`badge ${minutes >= 30 ? 'bad' : 'warn'}`}>{minutes} min late</span>
}

function TimeRow({ label, scheduled, expected }: { label: string; scheduled: Date | null; expected: Date | null }) {
  if (!scheduled && !expected) return null
  const changed = scheduled && expected && scheduled.getTime() !== expected.getTime()
  return (
    <div className="time-row">
      <span className="muted">{label}</span>
      <span>
        {changed && <s className="muted">{formatTime(scheduled)}</s>}{' '}
        <strong>{formatTime(expected ?? scheduled)}</strong>
      </span>
    </div>
  )
}

export function TrainCard({ role, number, data }: Props) {
  const title = role === 'arriving' ? 'You arrive on' : 'You connect to'
  if (!data) {
    return (
      <article className={`card train-card ${role} missing`}>
        <p className="eyebrow">{title}</p>
        <h3>Train {number}</h3>
        <p className="muted">Not in the station's live window right now (it may have already left, or not be due yet).</p>
      </article>
    )
  }

  const { train, stop, live } = data
  const arr = arrivalTimes(data)
  const dep = departureTimes(data)

  return (
    <article className={`card train-card ${role}`}>
      <p className="eyebrow">{title}</p>
      <h3>
        {train.name} <span className="muted num">#{train.number}</span>
      </h3>
      <p className="muted small">
        {train.source} → {train.destination} · {train.type}
      </p>

      <div className="badges">
        <span className={`badge live-${live.type}`}>{LIVE_LABEL[live.type] ?? live.type}</span>
        <DelayBadge minutes={live.delayMinutes} />
        {stop.platform && <span className="badge neutral">Platform {stop.platform}</span>}
      </div>

      <div className="times">
        <TimeRow label={stop.arrival ? 'Arrives' : 'Starts here'} scheduled={arr.scheduled} expected={arr.expected} />
        <TimeRow
          label={live.type === 'departed' ? 'Departed' : 'Departs'}
          scheduled={dep.scheduled}
          expected={dep.expected}
        />
        {!stop.departure && <p className="muted small">Terminates at this station.</p>}
      </div>
    </article>
  )
}
