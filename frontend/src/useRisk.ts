import { useEffect, useState } from 'react'
import { calculateRisk } from './api'
import { demoRisk } from './lib/demo'
import { arrivalTimes, departureTimes } from './lib/time'
import type { RiskResponse, TrainAtStation } from './types'

function platformNumber(t: TrainAtStation | null): number | null {
  const n = Number.parseInt(t?.stop.platform ?? '', 10)
  return Number.isFinite(n) ? n : null
}

export interface RiskInputs {
  arrival: Date
  departure: Date
  fromPlatform: number
  toPlatform: number
}

/** Everything /calculaterisk needs, or null if a time or platform is unknown. */
export function riskInputs(t1: TrainAtStation | null, t2: TrainAtStation | null): RiskInputs | null {
  if (!t1 || !t2) return null
  const arrival = arrivalTimes(t1).expected
  const departure = departureTimes(t2).expected
  const fromPlatform = platformNumber(t1)
  const toPlatform = platformNumber(t2)
  if (!arrival || !departure || fromPlatform == null || toPlatform == null) return null
  return { arrival, departure, fromPlatform, toPlatform }
}

/**
 * Asks the backend for a platform-aware risk whenever the expected times or platforms change.
 * Results are keyed by their inputs, so stale answers are never shown for new inputs.
 */
export function useRisk(t1: TrainAtStation | null, t2: TrainAtStation | null, demo = false) {
  const inputs = riskInputs(t1, t2)
  const key = inputs
    ? `${inputs.arrival.getTime()}|${inputs.departure.getTime()}|${inputs.fromPlatform}|${inputs.toPlatform}`
    : null
  const [state, setState] = useState<{ key: string; risk: RiskResponse | null; error: string | null } | null>(null)

  useEffect(() => {
    if (demo || !key || !inputs) return
    let cancelled = false
    calculateRisk(inputs.arrival, inputs.departure, inputs.fromPlatform, inputs.toPlatform)
      .then((risk) => !cancelled && setState({ key, risk, error: null }))
      .catch((e: Error) => !cancelled && setState({ key, risk: null, error: e.message }))
    return () => {
      cancelled = true
    }
    // inputs is derived from key; key captures every value that matters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, demo])

  const current = state && state.key === key ? state : null
  if (demo) {
    return {
      risk: inputs ? demoRisk(inputs.arrival, inputs.departure, inputs.fromPlatform, inputs.toPlatform) : null,
      error: null,
      loading: false,
      available: inputs !== null,
      fromPlatform: inputs?.fromPlatform ?? null,
      toPlatform: inputs?.toPlatform ?? null,
    }
  }
  return {
    risk: current?.risk ?? null,
    error: current?.error ?? null,
    loading: key !== null && current === null,
    available: key !== null,
    fromPlatform: inputs?.fromPlatform ?? null,
    toPlatform: inputs?.toPlatform ?? null,
  }
}
