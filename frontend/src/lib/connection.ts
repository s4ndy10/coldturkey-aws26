import type { TrainAtStation } from '../types'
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
  message: string
}

export const STATUS_LABEL: Record<ConnectionStatus, string> = {
  comfortable: 'On track',
  tight: 'Tight',
  'at-risk': 'At risk',
  missed: 'Likely missed',
  unknown: 'Unknown',
}

const TIGHT_THRESHOLD = 10 // minutes of spare slack below which we call it tight

export function evaluateConnection(
  t1: TrainAtStation | null,
  t2: TrainAtStation | null,
  transferMinutes: number,
): ConnectionInfo {
  const empty = { arrive: null, depart: null, scheduledBufferMin: null, liveBufferMin: null, slackMin: null }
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
  const slackMin = liveBufferMin - transferMinutes

  let status: ConnectionStatus
  let message: string
  if (t2.live.type === 'departed' && t1.live.type !== 'departed' && t1.live.type !== 'at-station') {
    status = 'missed'
    message = `Train ${t2.train.number} has already departed.`
  } else if (liveBufferMin < 0) {
    status = 'missed'
    message = `Train ${t1.train.number} is expected after ${t2.train.number} leaves.`
  } else if (slackMin < 0) {
    status = 'at-risk'
    message = `Only ${liveBufferMin} min to change trains — less than the ${transferMinutes} min you need.`
  } else if (slackMin < TIGHT_THRESHOLD) {
    status = 'tight'
    message = `You need ${transferMinutes} min to transfer. Any further delay over ${slackMin} min would make you miss ${t2.train.number}.`
  } else {
    status = 'comfortable'
    message = `You need ${transferMinutes} min to transfer. ${t1.train.number} can absorb another ${slackMin} min of delay.`
  }

  return { status, arrive, depart: d.expected, scheduledBufferMin, liveBufferMin, slackMin, message }
}
