import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, loadMeta, type Meta } from './api'

// Profile is owned by core; every app reads it for the name in the shell, and
// food reads the nutrition goals from it.
export interface Profile {
  id: number
  username: string
  name: string
  gender: string
  birth_date: string
  height: number
  current_weight: number
  target_weight: number
  activity_level: string
  goal_calories: number
  goal_protein: number
  goal_carbs: number
  goal_fat: number
  goal_water_ml: number
  health_api_key?: string
  hockey_position: string
  last_weight_update: string
  created_at: string
}

interface SessionState {
  meta: Meta
  profile: Profile
  refreshProfile: () => Promise<void>
}

const BOOT_TIMEOUT_MS = 15_000

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms)
    p.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      },
    )
  })
}

const SessionContext = createContext<SessionState | null>(null)

type Status = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; meta: Meta; profile: Profile }

export function SessionProvider({
  children,
  loading,
  failed,
}: {
  children: ReactNode
  loading: ReactNode
  failed: ReactNode
}) {
  const [status, setStatus] = useState<Status>({ kind: 'loading' })

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        // Never spin forever: if core is unreachable (wrong DNS, server down), show
        // the "can't connect" screen with a reload button instead.
        const { meta, profile } = await withTimeout(
          (async () => {
            const meta = await loadMeta()
            const profile = await api.core.get<Profile>('/api/user/me')
            return { meta, profile }
          })(),
          BOOT_TIMEOUT_MS,
        )
        if (alive) setStatus({ kind: 'ready', meta, profile })
      } catch (err) {
        // A 401 has already navigated away to the login page.
        if ((err as { status?: number }).status === 401) return
        console.error('session bootstrap failed', err)
        if (alive) setStatus({ kind: 'error' })
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const refreshProfile = useCallback(async () => {
    const profile = await api.core.get<Profile>('/api/user/me')
    setStatus((s) => (s.kind === 'ready' ? { ...s, profile } : s))
  }, [])

  if (status.kind === 'loading') return <>{loading}</>
  if (status.kind === 'error') return <>{failed}</>
  return (
    <SessionContext.Provider value={{ meta: status.meta, profile: status.profile, refreshProfile }}>
      {children}
    </SessionContext.Provider>
  )
}

export function useSession(): SessionState {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside SessionProvider')
  return ctx
}
