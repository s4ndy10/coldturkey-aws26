import type { RiskResponse, SavedTrip, TrainAtStation, TripResponse } from '../types'

export const DEMO_SCENARIOS = [
  { id: 'on-track', label: 'On track' },
  { id: 'tight', label: 'Tight transfer' },
  { id: 'missed', label: 'Missed connection' },
] as const

export function demoTrip(scenario: SavedTrip['scenario'] = 'on-track', now = Date.now()): TripResponse {
  const anchor = Math.floor(now / 60000) * 60000
  const arrival = anchor + 10 * 60000
  const departure = scenario === 'missed' ? anchor - 2 * 60000
    : arrival + (scenario === 'tight' ? 9 : 25) * 60000
  const ist = (time: number) => new Date(time + 330 * 60000).toISOString()
  const train = (incoming: boolean): TrainAtStation => {
    const expected = incoming ? arrival : departure
    const delay = incoming ? 7 : 0
    const scheduled = expected - delay * 60000
    const scheduledDeparture = incoming ? scheduled + 5 * 60000 : scheduled
    const startDate = ist(scheduled).slice(0, 10)
    const departureDate = ist(scheduledDeparture).slice(0, 10)
    return {
      train: {
        number: incoming ? '12919' : '19343',
        name: incoming ? 'Malwa SF Express' : 'Penchvalley Express',
        type: incoming ? 'Superfast Express' : 'Mail/Express',
        source: incoming ? 'DADN' : 'INDB',
        destination: incoming ? 'SVDK' : 'NIR',
      },
      stop: {
        sequence: incoming ? 7 : 1,
        arrival: incoming ? ist(scheduled).slice(11, 16) : null,
        departure: ist(scheduledDeparture).slice(11, 16),
        day: 1,
        departureDay: departureDate === startDate ? 1 : 2,
        distance: incoming ? 21.1 : 0,
        isHalt: true,
        platform: incoming ? '4' : '5',
      },
      live: {
        type: !incoming && scenario === 'missed' ? 'departed' : incoming ? 'upcoming' : 'not-started',
        startDate,
        expectedArrivalTime: incoming ? new Date(arrival).toISOString() : undefined,
        expectedDepartureTime: new Date(incoming ? arrival + 5 * 60000 : departure).toISOString(),
        departedAt: !incoming && scenario === 'missed' ? new Date(departure).toISOString() : undefined,
        delayMinutes: delay,
      },
    }
  }
  return {
    station: { code: 'INDB', name: 'Indore Jn', city: 'Indore' },
    trains: [train(true), train(false)],
  }
}

/** Local equivalent of the platform-risk calculation, used only for sample data. */
export function demoRisk(arrival: Date, departure: Date, from: number, to: number): RiskResponse {
  const low = Math.min(from, to)
  const shared = low >= 2 && low <= 20 && low % 2 === 0 && Math.abs(from - to) === 1
  const route = from === to ? 'same_platform' : shared ? 'shared_island' : 'stairs'
  const transfer = from === to ? 3 : shared ? 5 : 3 + 2 * Math.abs(from - to)
  const margin = (departure.getTime() - arrival.getTime()) / 60000 - transfer
  return {
    route,
    time_left_after_transfer_minutes: margin,
    risk_index: Math.round(Math.max(0, Math.min(100, 75 - 5 * margin))),
    risk: margin < 0 ? 'Very high' : margin < 3 ? 'High' : margin < 6 ? 'Medium' : margin < 10 ? 'Low' : 'Very low',
  }
}
