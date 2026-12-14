import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@shared/api'
import { useUI } from '@shared/ui/feedback'
import { dayOf } from './calc'
import { failText } from './data'
import type { Activity, Workout } from './types'

/** Toast the user-facing text for a failed call (see failText). */
export function useFail() {
  const { toast } = useUI()
  return useCallback(
    (err: unknown, fallback: string, context: string) => {
      const msg = failText(err, fallback, context)
      if (msg) toast(msg, 'error')
    },
    [toast],
  )
}

export interface Burned {
  /** false while loading or when neither coach nor core answered. */
  available: boolean
  /** kcal burned per local calendar day (YYYY-MM-DD). */
  byDay: Record<string, number>
  workouts: Workout[]
  activities: Activity[]
}

const NONE: Burned = { available: false, byDay: {}, workouts: [], activities: [] }

/**
 * Calories burned over the last `days` days, from coach workouts and Apple
 * Health activities in core. Both are optional: whichever service doesn't
 * answer is skipped, and if neither does the page just hides burned/net numbers.
 */
export function useBurned(days: number, refreshKey = 0): Burned {
  const [state, setState] = useState<Burned>(NONE)

  useEffect(() => {
    if (days <= 0) {
      setState(NONE)
      return
    }
    let alive = true
    Promise.allSettled([
      api.coach.get<Workout[] | null>(`/api/workouts/history?days=${days}`),
      api.core.get<Activity[] | null>(`/api/health/activities?days=${days}`),
    ]).then(([w, a]) => {
      if (!alive) return
      if (w.status === 'rejected') console.warn('food: coach workouts unavailable', w.reason)
      if (a.status === 'rejected') console.warn('food: core activities unavailable', a.reason)
      const workouts = w.status === 'fulfilled' && Array.isArray(w.value) ? w.value : []
      const activities = a.status === 'fulfilled' && Array.isArray(a.value) ? a.value : []
      const byDay: Record<string, number> = {}
      for (const x of workouts) {
        // `date` is a calendar date serialised as midnight UTC; take it as written.
        const d = String(x.date).slice(0, 10)
        byDay[d] = (byDay[d] ?? 0) + (x.calories_burned || 0)
      }
      for (const x of activities) {
        const d = dayOf(x.start)
        byDay[d] = (byDay[d] ?? 0) + (x.active_energy_kcal || 0)
      }
      for (const d of Object.keys(byDay)) byDay[d] = Math.round(byDay[d])
      setState({
        available: w.status === 'fulfilled' || a.status === 'fulfilled',
        byDay,
        workouts,
        activities,
      })
    })
    return () => {
      alive = false
    }
  }, [days, refreshKey])

  return state
}

/**
 * Bumps a counter when the tab regains focus and every `everyMs` while visible,
 * so a page can refetch after food was logged elsewhere (e.g. by the AI coach).
 */
export function useRefreshTick(everyMs = 30000): number {
  const [tick, setTick] = useState(0)
  const last = useRef(Date.now())

  useEffect(() => {
    const bump = () => {
      if (document.visibilityState !== 'visible') return
      // Focus and visibilitychange often fire together; refetch once.
      if (Date.now() - last.current < 2000) return
      last.current = Date.now()
      setTick((n) => n + 1)
    }
    const id = window.setInterval(bump, everyMs)
    window.addEventListener('focus', bump)
    document.addEventListener('visibilitychange', bump)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('focus', bump)
      document.removeEventListener('visibilitychange', bump)
    }
  }, [everyMs])

  return tick
}
