import type { RiskResponse, StationLiveResponse, TrainAtStation, TripResponse } from './types'

const BASE = (import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000').replace(/\/$/, '')

export class ApiError extends Error {}

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const qs = new URLSearchParams(params).toString()
  let res: Response
  try {
    res = await fetch(`${BASE}${path}?${qs}`)
  } catch {
    throw new ApiError(`Can't reach the backend at ${BASE}. Is it running?`)
  }
  if (!res.ok) {
    // FastAPI errors: {"detail": "..."} for HTTPException, {"detail": [{msg}, ...]} for 422 validation
    const detail = await res
      .json()
      .then((b) =>
        typeof b?.detail === 'string'
          ? b.detail
          : Array.isArray(b?.detail)
            ? b.detail.map((d: { msg?: string }) => d.msg).join('; ')
            : null,
      )
      .catch(() => null)
    throw new ApiError(detail ?? `Backend responded ${res.status} ${res.statusText}`)
  }
  const body = await res.json()
  if (body && typeof body === 'object' && 'error' in body) {
    throw new ApiError(String(body.error).replace(/^error:\s*/, ''))
  }
  return body as T
}

/** First-time trip creation — backend validates both trains and their order. */
export function addTrip(station: string, train1: string, train2: string) {
  return get<TripResponse>('/add', { station_code: station, train_1: train1, train_2: train2 })
}

export function findStationTrains(station: string) {
  return get<StationLiveResponse>(`/stations/${encodeURIComponent(station)}/live`, {})
}

/** Polling refresh — no validation, either train may be null once it leaves the live window. */
export function refreshTrip(station: string, train1: string, train2: string) {
  return get<TripResponse>('/trainandstation', {
    station_code: station,
    train_1: train1,
    train_2: train2,
  })
}

/**
 * Mock mode: the backend's `/` route returns a fixed Indore (INDB) snapshot without
 * calling RailRadar, so the UI can be demoed without an API key. We mirror /add's checks here.
 */
export async function mockTrip(station: string, train1: string, train2: string): Promise<TripResponse> {
  const trains = await get<TrainAtStation[]>('/', { station_code: station })
  const t1 = trains.find((t) => t.train.number === train1) ?? null
  const t2 = trains.find((t) => t.train.number === train2) ?? null
  if (!t1) throw new ApiError('train 1 not found')
  if (!t2) throw new ApiError('train 2 not found')
  return {
    station: { code: 'INDB', name: 'Indore Jn', city: 'Indore' },
    trains: [t1, t2],
  }
}

export function apiBase() {
  return BASE
}

/** Platform-aware connection risk from the backend. Doesn't call RailRadar, so it also works in sample mode. */
export function calculateRisk(arrival: Date, departure: Date, fromPlatform: number, toPlatform: number) {
  return get<RiskResponse>('/calculaterisk', {
    arrival_text: arrival.toISOString(),
    departure_text: departure.toISOString(),
    from_platform: String(fromPlatform),
    to_platform: String(toPlatform),
  })
}
