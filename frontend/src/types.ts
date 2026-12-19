// Shapes returned by backend/app.py (which proxies the RailRadar live-station API)

export interface Station {
  code: string
  name: string
  city?: string
  elevation_m?: number
  lat?: number
  lng?: number
}

export interface TrainMeta {
  number: string
  name: string
  type: string
  source: string
  destination: string
  runDays?: string[]
}

export interface TrainStop {
  sequence: number
  arrival: string | null // "HH:MM" scheduled
  departure: string | null // "HH:MM" scheduled
  day: number
  departureDay: number
  distance: number
  isHalt: boolean
  platform: string | null
}

export type LiveType = 'not-started' | 'upcoming' | 'at-station' | 'departed' | string

export interface TrainLive {
  type: LiveType
  startDate: string // "YYYY-MM-DD"
  expectedArrivalTime?: string // ISO with offset
  expectedDepartureTime?: string
  departedAt?: string
  delayMinutes?: number
}

export interface TrainAtStation {
  train: TrainMeta
  stop: TrainStop
  live: TrainLive
}

export interface TripResponse {
  station: Station
  trains: [TrainAtStation | null, TrainAtStation | null]
}

export interface SavedTrip {
  stationCode: string
  train1: string
  train2: string
  transferMinutes: number
  mock: boolean
}
