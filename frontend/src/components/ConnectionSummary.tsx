import { STATUS_LABEL, type ConnectionInfo } from '../lib/connection'
import { formatDuration, formatTime } from '../lib/time'
import type { RiskResponse } from '../types'

const ICON: Record<ConnectionInfo['status'], string> = {
  comfortable: '✓',
  tight: '!',
  'at-risk': '!',
  missed: '✕',
  unknown: '?',
}

const ROUTE_LABEL: Record<RiskResponse['route'], string> = {
  same_platform: 'Same platform',
  shared_island: 'Across the island platform',
  stairs: 'Via footbridge / stairs',
}

interface Props {
  info: ConnectionInfo
  platforms: { from: number | null; to: number | null }
  riskLoading: boolean
  riskError: string | null
}

export function ConnectionSummary({ info, platforms, riskLoading, riskError }: Props) {
  // Times are known but there's no risk yet: either platforms aren't announced, the call is in flight, or it failed.
  const awaitingRisk = info.status === 'unknown' && info.liveBufferMin != null
  const heading =
    info.risk && info.status !== 'missed'
      ? `${info.risk.risk} risk`
      : awaitingRisk
        ? riskLoading
          ? 'Calculating risk…'
          : riskError
            ? 'Risk unavailable'
            : 'Waiting for platforms'
        : STATUS_LABEL[info.status]
  const message =
    awaitingRisk && riskError
      ? `You'll have ${info.liveBufferMin} min between trains. Couldn't calculate the risk: ${riskError}.`
      : awaitingRisk && riskLoading
        ? `You'll have ${info.liveBufferMin} min between trains.`
        : info.message

  return (
    <section className={`card summary status-${info.status}`} aria-live="polite">
      <div className="summary-head">
        <span className="status-icon" aria-hidden="true">
          {ICON[info.status]}
        </span>
        <div>
          <p className="eyebrow">Will I make my connection?</p>
          <h2>{heading}</h2>
        </div>
        {info.risk && (
          <div className="risk-index" title="Backend risk index, 0 (safe) to 100 (very likely to miss)">
            <span className="risk-index-value">{info.risk.risk_index}</span>
            <span className="muted small">/ 100 risk</span>
          </div>
        )}
      </div>
      <p>{message}</p>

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

          {info.risk && platforms.from != null && platforms.to != null && (
            <p className="muted small transfer-note">
              Platform {platforms.from} → {platforms.to}: {ROUTE_LABEL[info.risk.route]}, about {info.transferMinutes} min.
            </p>
          )}

          <Timeline
            arrive={info.arrive}
            depart={info.depart}
            bufferMin={info.liveBufferMin}
            transferMinutes={info.transferMinutes}
          />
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
  transferMinutes: number | null
}) {
  const walk = transferMinutes ?? 0
  const total = Math.max(bufferMin, walk, 1)
  const walkPct = Math.min(100, (walk / total) * 100)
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
      {transferMinutes != null && (
        <p className="muted small">Shaded: the {transferMinutes} min needed to change platforms.</p>
      )}
    </div>
  )
}
