import type { RiskLevel, RiskResponse, TrainAtStation } from '../types'
import { arrivalTimes, departureTimes, minutesBetween } from './time'

export type ConnectionStatus = 'comfortable' | 'tight' | 'at-risk' | 'missed' | 'unknown'

export interface ConnectionInfo {
  status: ConnectionStatus
  arrive: Date | null // when you get off train 1 (expected)
  depart: Date | null // when train 2 leaves (expected)
  scheduledBufferMin: number | null
  liveBufferMin: number | null
  /** Extra delay on train 1 that can still be absorbed after the walk between platforms. */
  slackMin: number | null
  /** Minutes needed to change platforms (from the backend); null until both platforms are known. */
  transferMinutes: number | null
  /** Backend risk (from /calculaterisk), when platforms are known. */
  risk: RiskResponse | null
  message: string
}

export const STATUS_LABEL: Record<ConnectionStatus, string> = {
  comfortable: 'On track',
  tight: 'Tight',
  'at-risk': 'At risk',
  missed: 'Likely missed',
  unknown: 'Unknown',
}

const RISK_STATUS: Record<RiskLevel, ConnectionStatus> = {
  'Very low': 'comfortable',
  Low: 'comfortable',
  Medium: 'tight',
  High: 'at-risk',
  'Very high': 'at-risk',
}

export function evaluateConnection(
  t1: TrainAtStation | null,
  t2: TrainAtStation | null,
  risk: RiskResponse | null = null,
): ConnectionInfo {
  const empty = {
    arrive: null,
    depart: null,
    scheduledBufferMin: null,
    liveBufferMin: null,
    slackMin: null,
    transferMinutes: null,
    risk: null,
  }
  if (!t1 || !t2) {
    return {
      ...empty,
      status: 'unknown',
      message: `${!t1 ? 'Incoming' : 'Connecting'} train is no longer in the station's live window.`,
    }
  }

  const a = arrivalTimes(t1)
  const d = departureTimes(t2)
  // A train originating here has no arrival — fall back to its departure.
  const arriveSched = a.scheduled ?? departureTimes(t1).scheduled
  const arrive = a.expected ?? departureTimes(t1).expected

  if (!arrive || !d.expected || !arriveSched || !d.scheduled) {
    return {
      ...empty,
      arrive,
      depart: d.expected,
      status: 'unknown',
      message: !d.scheduled
        ? `Train ${t2.train.number} terminates here, so it can't be a connection.`
        : 'Missing timing information for one of the trains.',
    }
  }

  const scheduledBufferMin = minutesBetween(arriveSched, d.scheduled)
  const liveBufferMin = minutesBetween(arrive, d.expected)
  const base = { arrive, depart: d.expected, scheduledBufferMin, liveBufferMin }

  if (t2.live.type === 'departed' && t1.live.type !== 'departed' && t1.live.type !== 'at-station') {
    return { ...base, slackMin: null, transferMinutes: null, risk, status: 'missed', message: `Train ${t2.train.number} has already departed.` }
  }
  if (liveBufferMin < 0) {
    return {
      ...base,
      slackMin: null,
      transferMinutes: null,
      risk,
      status: 'missed',
      message: `Train ${t1.train.number} is expected after ${t2.train.number} leaves.`,
    }
  }

  // Walking time comes only from the backend's platform-based calculation.
  if (!risk) {
    return {
      ...base,
      slackMin: null,
      transferMinutes: null,
      risk: null,
      status: 'unknown',
      message: `You'll have ${liveBufferMin} min between trains. Risk will be calculated once both platforms are announced.`,
    }
  }

  const transferMinutes = Math.max(0, Math.round(liveBufferMin - risk.time_left_after_transfer_minutes))
  const slackMin = Math.round(risk.time_left_after_transfer_minutes)
  const message =
    slackMin < 0
      ? `Only ${liveBufferMin} min to change trains — less than the ~${transferMinutes} min the platform change takes.`
      : `The platform change takes ~${transferMinutes} min. A further delay over ${slackMin} min on ${t1.train.number} would make you miss ${t2.train.number}.`

  return { ...base, slackMin, transferMinutes, risk, status: RISK_STATUS[risk.risk], message }
}
