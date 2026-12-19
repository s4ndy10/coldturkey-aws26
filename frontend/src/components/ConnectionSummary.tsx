import { STATUS_LABEL, type ConnectionInfo } from '../lib/connection'
import { formatDuration, formatTime } from '../lib/time'

const ICON: Record<ConnectionInfo['status'], string> = {
  comfortable: '✓',
  tight: '!',
  'at-risk': '!',
  missed: '✕',
  unknown: '?',
}

export function ConnectionSummary({ info, transferMinutes }: { info: ConnectionInfo; transferMinutes: number }) {
  return (
    <section className={`card summary status-${info.status}`} aria-live="polite">
      <div className="summary-head">
        <span className="status-icon" aria-hidden="true">
          {ICON[info.status]}
        </span>
        <div>
          <p className="eyebrow">Will I make my connection?</p>
          <h2>{STATUS_LABEL[info.status]}</h2>
        </div>
      </div>
      <p>{info.message}</p>

      {info.liveBufferMin != null && (
        <>
          <dl className="stats">
            <div>
              <dt>Time to change</dt>
              <dd>{formatDuration(info.liveBufferMin)}</dd>
            </div>
            <div>
              <dt>Scheduled</dt>
              <dd>{info.scheduledBufferMin != null ? formatDuration(info.scheduledBufferMin) : '—'}</dd>
            </div>
            <div>
              <dt>Spare after walk</dt>
              <dd>{info.slackMin != null ? formatDuration(info.slackMin) : '—'}</dd>
            </div>
          </dl>

          <Timeline arrive={info.arrive} depart={info.depart} bufferMin={info.liveBufferMin} transferMinutes={transferMinutes} />
        </>
      )}
    </section>
  )
}

function Timeline({
  arrive,
  depart,
  bufferMin,
  transferMinutes,
}: {
  arrive: Date | null
  depart: Date | null
  bufferMin: number
  transferMinutes: number
}) {
  const total = Math.max(bufferMin, transferMinutes, 1)
  const walkPct = Math.min(100, (transferMinutes / total) * 100)
  const bufferPct = Math.max(0, (bufferMin / total) * 100)
  return (
    <div className="timeline" aria-hidden="true">
      <div className="timeline-labels">
        <span>Arrive {formatTime(arrive)}</span>
        <span>Depart {formatTime(depart)}</span>
      </div>
      <div className="bar">
        <div className="bar-buffer" style={{ width: `${bufferPct}%` }} />
        <div className="bar-walk" style={{ width: `${walkPct}%` }} title="Transfer walk" />
      </div>
      <p className="muted small">Shaded: the {transferMinutes} min you need to change platforms.</p>
    </div>
  )
}
