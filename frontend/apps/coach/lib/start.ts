import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useUI } from '@shared/ui/feedback'
import { startOfWeek } from 'date-fns'
import { parseDate } from '@shared/format'
import { loadSession, newSession, type SessionEntry, type SessionState } from './session'
import type { Workout } from './types'

/** Route state handed to /session. */
export interface SessionRouteState {
  session?: SessionState
}

/**
 * Start a session from a plan or routine. If an unfinished session is stored,
 * ask before replacing it.
 */
export function useStartSession() {
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { confirm } = useUI()
  return useCallback(
    (name: string, entries: SessionEntry[]) => {
      const go = () => {
        const state: SessionRouteState = { session: newSession(name, entries) }
        navigate('/session', { state })
      }
      const existing = loadSession()
      if (existing) {
        confirm(t('start.replace', { name: existing.name }), go, {
          title: t('start.replaceTitle'),
          confirmLabel: t('start.replaceAction'),
        })
      } else go()
    },
    [navigate, t, confirm],
  )
}

/** Sessions and logged sets since Monday. */
export function weekStats(history: Workout[] | undefined) {
  const monday = startOfWeek(new Date(), { weekStartsOn: 1 })
  let sessions = 0
  let sets = 0
  for (const w of history ?? []) {
    if (parseDate(w.date) >= monday) {
      sessions++
      sets += (w.logs ?? []).reduce((n, l) => n + Math.max(1, l.sets || 1), 0)
    }
  }
  return { sessions, sets }
}
