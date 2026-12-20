import { useCallback, useEffect, useRef, useState } from 'react'
import { addTrip, mockTrip, refreshTrip } from './api'
import type { SavedTrip, TripResponse } from './types'

const STORAGE_KEY = 'coldturkey.trip'
const POLL_MS = 60_000

function loadSaved(): SavedTrip | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as SavedTrip) : null
  } catch {
    return null
  }
}

export function useTrip() {
  const [trip, setTrip] = useState<SavedTrip | null>(loadSaved)
  const [data, setData] = useState<TripResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const inFlight = useRef(false)

  /** Create a trip: validate via /add, then save it. */
  const start = useCallback(async (t: SavedTrip) => {
    setBusy(true)
    setError(null)
    try {
      const res = t.mock ? await mockTrip(t.stationCode, t.train1, t.train2) : await addTrip(t.stationCode, t.train1, t.train2)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(t))
      setTrip(t)
      setData(res)
      setUpdatedAt(new Date())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }, [])

  /** Refresh via /trainandstation. On failure the last good data is kept. */
  const refresh = useCallback(async () => {
    if (!trip || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    try {
      const res = trip.mock
        ? await mockTrip(trip.stationCode, trip.train1, trip.train2)
        : await refreshTrip(trip.stationCode, trip.train1, trip.train2)
      setData(res)
      setUpdatedAt(new Date())
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }, [trip])

  const clear = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY)
    setTrip(null)
    setData(null)
    setError(null)
    setUpdatedAt(null)
  }, [])

  const hasData = useRef(false)
  useEffect(() => {
    hasData.current = data !== null
  }, [data])

  // Restore a saved trip on load (no data yet), then poll while the tab is visible.
  // Mock mode disables polling since sample data is static.
  useEffect(() => {
    if (!trip || trip.mock) return
    const first = hasData.current ? undefined : window.setTimeout(() => void refresh(), 0)
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, POLL_MS)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(id)
    }
  }, [trip, refresh])

  return { trip, data, busy, error, updatedAt, start, refresh, clear }
}
