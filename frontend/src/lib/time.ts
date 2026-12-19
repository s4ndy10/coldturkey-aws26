import type { TrainAtStation } from '../types'

const IST = 'Asia/Kolkata'

/** Build a Date from a "YYYY-MM-DD" start date, "HH:MM" time and 1-based journey day (IST). */
export function scheduledDate(startDate: string, hhmm: string, day = 1): Date {
  const d = new Date(`${startDate}T${hhmm}:00+05:30`)
  d.setUTCDate(d.getUTCDate() + (day - 1))
  return d
}

export function formatTime(d: Date | null | undefined): string {
  if (!d || Number.isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: IST })
}

export function formatDate(d: Date): string {
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: IST })
}

export function minutesBetween(a: Date, b: Date): number {
  return Math.round((b.getTime() - a.getTime()) / 60000)
}

export function formatDuration(mins: number): string {
  const sign = mins < 0 ? '−' : ''
  const m = Math.abs(mins)
  if (m < 60) return `${sign}${m} min`
  return `${sign}${Math.floor(m / 60)} h ${m % 60} min`
}

/** Scheduled + expected arrival at this station (null if the train originates here). */
export function arrivalTimes(t: TrainAtStation) {
  const scheduled = t.stop.arrival ? scheduledDate(t.live.startDate, t.stop.arrival, t.stop.day) : null
  const expected = t.live.expectedArrivalTime ? new Date(t.live.expectedArrivalTime) : scheduled
  return { scheduled, expected }
}

/** Scheduled + expected departure from this station (null if the train terminates here). */
export function departureTimes(t: TrainAtStation) {
  const scheduled = t.stop.departure
    ? scheduledDate(t.live.startDate, t.stop.departure, t.stop.departureDay)
    : null
  const expected = t.live.departedAt
    ? new Date(t.live.departedAt)
    : t.live.expectedDepartureTime
      ? new Date(t.live.expectedDepartureTime)
      : scheduled
  return { scheduled, expected }
}
