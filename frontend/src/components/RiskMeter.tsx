import type { RiskLevel, RiskResponse } from '../types'

/**
 * Bands match the backend formula: risk_index = 75 − 5 × margin, clamped 0–100,
 * with labels at margin 10 / 6 / 3 / 0 min → index 25 / 45 / 60 / 75.
 */
const BANDS: { level: RiskLevel; from: number; to: number; cls: string }[] = [
  { level: 'Very low', from: 0, to: 25, cls: 'vlow' },
  { level: 'Low', from: 25, to: 45, cls: 'low' },
  { level: 'Medium', from: 45, to: 60, cls: 'med' },
  { level: 'High', from: 60, to: 75, cls: 'high' },
  { level: 'Very high', from: 75, to: 100, cls: 'vhigh' },
]

export function RiskMeter({ risk }: { risk: RiskResponse }) {
  const index = Math.max(0, Math.min(100, risk.risk_index))
  const band = BANDS.find((b) => b.level === risk.risk) ?? BANDS[0]
  const margin = Math.round(risk.time_left_after_transfer_minutes)

  return (
    <div className={`risk-meter risk-${band.cls}`}>
      <div className="risk-readout">
        <div>
          <span className="risk-value">{index}</span>
          <span className="risk-scale">/100</span>
        </div>
        <div className="risk-text">
          <strong>Risk score</strong>
          <span className="muted small">
            0 = safe connection · 100 = very likely to miss
            {margin < 0 && ` · ${-margin} min short for the platform change`}
          </span>
        </div>
      </div>

      <div
        className="risk-track"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={index}
        aria-valuetext={`${index} out of 100, ${risk.risk} risk`}
      >
        {BANDS.map((b) => (
          <span
            key={b.level}
            className={`risk-band band-${b.cls}${b.level === band.level ? ' active' : ''}`}
            style={{ flexGrow: b.to - b.from }}
          />
        ))}
        <span className="risk-marker" style={{ left: `${index}%` }} aria-hidden="true" />
      </div>
      <div className="risk-labels" aria-hidden="true">
        {BANDS.map((b) => (
          <span key={b.level} style={{ flexGrow: b.to - b.from }} className={b.level === band.level ? 'active' : ''}>
            {b.level}
          </span>
        ))}
      </div>
    </div>
  )
}
