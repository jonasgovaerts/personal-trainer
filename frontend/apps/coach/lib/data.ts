import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api, ApiError } from '@shared/api'
import type { Activity, Equipment, Exercise, PlannedSession, Routine, TrainingEvent, TrainingSummary, Workout } from './types'

// A tiny request cache so switching tabs doesn't refetch the 1,350-exercise list.
// Keys are API paths; invalidate() drops entries after a write.
const cache = new Map<string, Promise<unknown>>()

export function cached<T>(path: string): Promise<T> {
  let p = cache.get(path) as Promise<T> | undefined
  if (!p) {
    p = api.coach.get<T>(path)
    cache.set(path, p)
    p.catch(() => cache.delete(path))
  }
  return p
}

/** Drop cached responses whose path starts with one of the prefixes. */
export function invalidate(...prefixes: string[]) {
  for (const key of [...cache.keys()]) {
    if (prefixes.some((p) => key.startsWith(p))) cache.delete(key)
  }
}

export const paths = {
  equipment: '/api/equipment',
  myEquipment: '/api/equipment/mine',
  exercises: (all: boolean) => (all ? '/api/exercises?all=1' : '/api/exercises'),
  exercise: (id: number) => `/api/exercises/${id}`,
  routines: '/api/routines',
  history: '/api/workouts/history',
  /** Planned sessions in [from, to], inclusive (YYYY-MM-DD). */
  plan: (from: string, to: string) => `/api/plan?from=${from}&to=${to}`,
  planSession: (id: number) => `/api/plan/${id}`,
  events: '/api/events',
  event: (id: number) => `/api/events/${id}`,
  eventPreview: '/api/events/preview',
  activities: (days: number) => `/api/activities?days=${days}`,
  trainingSummary: '/api/training-summary',
}

export interface Loaded<T> {
  data: T | undefined
  error: boolean
  loading: boolean
  reload: () => void
}

/** Load a cached GET. Pass null to skip. */
export function useLoad<T>(path: string | null): Loaded<T> {
  const [state, setState] = useState<{ path: string | null; data?: T; error: boolean }>({ path: null, error: false })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!path) return
    let alive = true
    cached<T>(path).then(
      (data) => alive && setState({ path, data, error: false }),
      (err) => {
        console.error(`GET ${path} failed`, err)
        if (alive) setState({ path, data: undefined, error: true })
      },
    )
    return () => {
      alive = false
    }
  }, [path, tick])

  const reload = useCallback(() => {
    if (path) invalidate(path)
    setTick((n) => n + 1)
  }, [path])

  const fresh = state.path === path
  return {
    data: fresh ? state.data : undefined,
    error: fresh && state.error,
    loading: !!path && (!fresh || (state.data === undefined && !state.error)),
    reload,
  }
}

export const useEquipment = () => useLoad<Equipment[]>(paths.equipment)
export const useMyEquipment = () => useLoad<{ equipment_ids: number[] }>(paths.myEquipment)
export const useExercises = (all = false) => useLoad<Exercise[]>(paths.exercises(all))
export const useRoutines = () => useLoad<Routine[]>(paths.routines)
export const useHistory = () => useLoad<Workout[]>(paths.history)
export const usePlan = (from: string, to: string) => useLoad<PlannedSession[]>(paths.plan(from, to))
export const useEvents = () => useLoad<TrainingEvent[]>(paths.events)
export const useActivities = (days = 180) => useLoad<Activity[]>(paths.activities(days))
export const useTrainingSummary = () => useLoad<TrainingSummary>(paths.trainingSummary)

/** 5:31 for 331 seconds per km. */
export const fmtPace = (sec?: number) => (sec && sec > 0 ? `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}` : '–')

/** User-facing error text: the server's message when it sent one, else a translated fallback. */
export function useErrorText() {
  const { t } = useTranslation()
  return useCallback(
    (err: unknown, fallbackKey = 'common.error') => {
      console.error(err)
      if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.message) return err.message
      return t(fallbackKey)
    },
    [t],
  )
}

/** True when the user owns nothing but bodyweight. */
export function useOnlyBodyweight(): boolean {
  const eq = useEquipment().data
  const mine = useMyEquipment().data
  if (!eq || !mine) return false
  const bw = eq.find((e) => e.key === 'bodyweight')?.id
  return mine.equipment_ids.filter((id) => id !== bw).length === 0
}
