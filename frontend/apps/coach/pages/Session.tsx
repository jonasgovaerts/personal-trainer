import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronLeft, ChevronRight, Minus, Plus, Undo2 } from 'lucide-react'
import { api } from '@shared/api'
import { useScoreboard } from '@shared/AppShell'
import { cn } from '@shared/cn'
import { localDate } from '@shared/format'
import { Button, Segmented, Spinner } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { ExerciseDetail } from '../components/ExerciseSheet'
import { VideoBlock } from '../components/VideoBlock'
import { invalidate, paths, useErrorText, useLoad } from '../lib/data'
import {
  clearSession,
  clock,
  countSets,
  firstOpen,
  loadSession,
  neighbour,
  nextOpen,
  saveSession,
  type Cursor,
  type Mode,
  type SessionState,
} from '../lib/session'
import type { SessionRouteState } from '../lib/start'
import type { Exercise, Workout } from '../lib/types'

/** Pick the session to show: a reload of the same start, a new start, or a resume. */
function initial(incoming: SessionState | undefined): SessionState | null {
  const saved = loadSession()
  if (incoming) {
    if (saved && saved.key === incoming.key) return saved
    saveSession(incoming)
    return incoming
  }
  return saved
}

export default function Session() {
  const location = useLocation()
  const navigate = useNavigate()
  const incoming = (location.state as SessionRouteState | null)?.session
  const [session, setSession] = useState<SessionState | null>(() => initial(incoming))
  const [exit, setExit] = useState<string | null>(null)

  // Drop the route state so Back after finishing doesn't start the plan again.
  useEffect(() => {
    if (incoming) navigate('/session', { replace: true, state: null })
  }, [incoming, navigate])

  // Persist every change, so a reload or a locked phone never loses a set.
  useEffect(() => {
    if (session) saveSession(session)
  }, [session])

  const onExit = useCallback((to: string) => {
    clearSession()
    setExit(to)
    setSession(null)
  }, [])

  if (!session) return <Navigate to={exit ?? '/'} replace />
  return <Live session={session} setSession={setSession} onExit={onExit} />
}

/* ------------------------------------------------------------------ helpers */

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}

/** Keep the screen on while a session is open. */
function useWakeLock() {
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> }
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Sentinel> } }
    let lock: Sentinel | null = null
    const request = async () => {
      try {
        if (nav.wakeLock && document.visibilityState === 'visible') lock = await nav.wakeLock.request('screen')
      } catch (err) {
        console.error('wake lock unavailable', err)
      }
    }
    request()
    const onVis = () => document.visibilityState === 'visible' && request()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      lock?.release().catch(() => undefined)
    }
  }, [])
}

const fmtKg = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''))

/* --------------------------------------------------------------------- live */

function Live({
  session: s,
  setSession,
  onExit,
}: {
  session: SessionState
  setSession: (fn: (s: SessionState | null) => SessionState | null) => void
  onExit: (to: string) => void
}) {
  const { t, i18n } = useTranslation()
  const { toast, confirm } = useUI()
  const errorText = useErrorText()
  const now = useNow(250)
  const [saving, setSaving] = useState(false)
  const [howTo, setHowTo] = useState(false)
  const buzzed = useRef<number | null>(null)
  useWakeLock()

  const update = useCallback(
    (fn: (s: SessionState) => SessionState) => setSession((prev) => (prev ? fn(prev) : prev)),
    [setSession],
  )

  const { items, mode, cursor } = s
  const item = items[cursor.ex] ?? items[0]
  const entry = item.sets[cursor.set] ?? item.sets[0]
  const { done: doneSets, total: totalSets } = countSets(items)
  const allDone = doneSets === totalSets
  const elapsed = Math.floor((now - s.startedAt) / 1000)
  const restLeft = s.restUntil ? Math.max(0, Math.ceil((s.restUntil - now) / 1000)) : 0
  const resting = restLeft > 0
  const next = allDone ? null : nextOpen(items, mode, cursor)
  const nextItem = next ? items[next.ex] : null
  const rounds = Math.max(...items.map((it) => it.sets.length))

  // Buzz once when the rest runs out.
  useEffect(() => {
    if (s.restUntil && restLeft === 0 && buzzed.current !== s.restUntil) {
      buzzed.current = s.restUntil
      try {
        navigator.vibrate?.([200, 100, 200])
      } catch {
        /* not supported */
      }
      update((p) => ({ ...p, restUntil: null }))
    }
  }, [restLeft, s.restUntil, update])

  useEffect(() => setHowTo(false), [item.exercise.id])

  useScoreboard([
    { label: t('session.board.set'), value: cursor.set + 1, of: `/ ${item.sets.length}` },
    { label: t('session.board.time'), value: clock(elapsed) },
    ...(resting ? [{ label: t('session.board.rest'), value: clock(restLeft), alarm: restLeft <= 5 }] : []),
  ])

  /* ---- edits ---- */

  const setEntry = (patch: Partial<{ reps: number; weight: number }>) =>
    update((p) => {
      const its = p.items.map((it, i) =>
        i !== p.cursor.ex ? it : { ...it, sets: it.sets.map((st, j) => (j === p.cursor.set ? { ...st, ...patch } : st)) },
      )
      return { ...p, items: its }
    })

  const setRest = (rest: number) =>
    update((p) => ({ ...p, items: p.items.map((it, i) => (i === p.cursor.ex ? { ...it, rest } : it)) }))

  const go = (c: Cursor | null) => c && update((p) => ({ ...p, cursor: c }))

  const logSet = () =>
    update((p) => {
      const cur = p.items[p.cursor.ex].sets[p.cursor.set]
      const its = p.items.map((it, i) => {
        if (i !== p.cursor.ex) return it
        return {
          ...it,
          sets: it.sets.map((st, j) => {
            if (j === p.cursor.set) return { ...st, done: true }
            // Carry the numbers you actually used into the sets still to come.
            if (j > p.cursor.set && !st.done) return { ...st, reps: cur.reps, weight: cur.weight }
            return st
          }),
        }
      })
      const nx = nextOpen(its, p.mode, p.cursor)
      const rest = p.items[p.cursor.ex].rest
      return { ...p, items: its, cursor: nx ?? p.cursor, restUntil: nx && rest > 0 ? Date.now() + rest * 1000 : null }
    })

  const undoSet = () =>
    update((p) => ({
      ...p,
      items: p.items.map((it, i) =>
        i !== p.cursor.ex ? it : { ...it, sets: it.sets.map((st, j) => (j === p.cursor.set ? { ...st, done: false } : st)) },
      ),
      restUntil: null,
    }))

  const addSet = () =>
    update((p) => {
      const it = p.items[p.cursor.ex]
      const last = it.sets[it.sets.length - 1]
      const sets = [...it.sets, { reps: last?.reps ?? 0, weight: last?.weight ?? 0, done: false }]
      return { ...p, items: p.items.map((x, i) => (i === p.cursor.ex ? { ...x, sets } : x)) }
    })

  const setMode = (m: Mode) => update((p) => ({ ...p, mode: m, cursor: firstOpen(p.items, m) }))

  /* ---- finish ---- */

  const save = async () => {
    setSaving(true)
    try {
      let workoutId = s.workoutId
      if (!workoutId) {
        const w = await api.coach.post<Workout>('/api/workouts', { notes: s.name, date: localDate(new Date(s.startedAt)) })
        workoutId = w.id
        update((p) => ({ ...p, workoutId: w.id, synced: 0 }))
      }
      const logs = items.flatMap((it) =>
        it.sets.filter((st) => st.done).map((st) => ({ exercise_id: it.exercise.id, sets: 1, reps: st.reps, weight_kg: st.weight })),
      )
      // Resume after a partial failure without logging a set twice.
      for (let i = s.synced ?? 0; i < logs.length; i++) {
        await api.coach.post(`/api/workouts/${workoutId}/log`, logs[i])
        update((p) => ({ ...p, workoutId, synced: i + 1 }))
      }
      invalidate(paths.history)
      toast(t('session.saved'), 'success')
      onExit('/history')
    } catch (err) {
      toast(errorText(err, 'session.saveError'), 'error')
    } finally {
      setSaving(false)
    }
  }

  const discard = () => onExit('/')

  const finish = () => {
    if (doneSets === 0) {
      confirm(t('session.nothingLogged'), discard, { title: t('session.endTitle'), confirmLabel: t('session.discard') })
    } else if (!allDone) {
      confirm(t('session.finishEarly', { count: totalSets - doneSets }), save, {
        title: t('session.finishTitle'),
        confirmLabel: t('session.finish'),
        danger: false,
      })
    } else save()
  }

  const endWithoutSaving = () =>
    confirm(t('session.discardConfirm'), discard, { title: t('session.endTitle'), confirmLabel: t('session.discard') })

  /* ---- view ---- */

  const today = new Intl.DateTimeFormat(i18n.language === 'nl' ? 'nl-BE' : 'en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(new Date(s.startedAt))
    .replace(/\./g, '')

  return (
    <div className="mx-auto max-w-3xl">
      {/* The board. */}
      <section className="-mx-4 -mt-5 bg-sb px-4 pb-5 pt-4 text-sb-ink sm:mx-0 sm:mt-0 sm:px-6" aria-label={t('session.board.label')}>
        <div className="flex items-center justify-between gap-3 font-display text-[13px] font-semibold uppercase tracking-board text-sb-dim">
          <span className="flex items-center gap-3">
            <span>{t('app.coach')}</span>
            <span>{today}</span>
            <span className="flex items-center gap-1.5 text-sb-ink">
              <span className="h-2 w-2 bg-goal" aria-hidden />
              {t('session.live')}
            </span>
          </span>
          <span className="num text-[15px] text-sb-ink">{clock(elapsed)}</span>
        </div>

        <div className="mt-3 flex items-baseline justify-between gap-3 border-b border-sb-ink/10 pb-2">
          <p className="min-w-0 truncate font-display text-lg font-semibold uppercase tracking-board">{s.name}</p>
          <p className="num shrink-0 text-lg font-bold">
            <span className="text-sb-dim">{mode === 'circuit' ? t('session.round') : t('session.set')} </span>
            {cursor.set + 1}
            <span className="text-sb-dim"> / {mode === 'circuit' ? rounds : item.sets.length}</span>
          </p>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          <motion.h1
            key={`${cursor.ex}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.15 }}
            className="mt-3 font-display text-[44px] font-bold uppercase leading-[0.88] [overflow-wrap:anywhere] sm:text-[68px]"
          >
            {item.exercise.name}
          </motion.h1>
        </AnimatePresence>
        <p className="mt-2 font-display text-sm font-semibold uppercase tracking-board text-sb-dim">
          {t('session.exerciseOf', { n: cursor.ex + 1, total: items.length })}
          {entry.done && <span className="ml-3 text-good">✓ {t('session.logged')}</span>}
        </p>

        <div className="mt-5 grid grid-cols-3 divide-x divide-sb-ink/10 border-y border-sb-ink/10">
          <BoardNumber
            label={t('session.reps')}
            value={entry.reps}
            display={String(entry.reps).padStart(2, '0')}
            onStep={(d) => setEntry({ reps: Math.max(0, entry.reps + d) })}
            onType={(n) => setEntry({ reps: Math.max(0, Math.round(n)) })}
            step={1}
          />
          <BoardNumber
            label={t('session.kg')}
            value={entry.weight}
            display={fmtKg(entry.weight)}
            onStep={(d) => setEntry({ weight: Math.max(0, Math.round((entry.weight + d) * 4) / 4) })}
            onType={(n) => setEntry({ weight: Math.max(0, Math.round(n * 4) / 4) })}
            step={2.5}
            decimal
          />
          <BoardNumber
            label={t('session.rest')}
            value={item.rest}
            display={clock(item.rest)}
            onStep={(d) => setRest(Math.max(0, item.rest + d))}
            step={15}
          />
        </div>

        {resting && (
          <div className="mt-4 border border-sb-ink/15 p-3" role="timer" aria-live="off">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="board-label text-sb-dim">{t('session.resting')}</p>
                <p className={cn('num text-[44px] font-bold leading-none', restLeft <= 5 ? 'text-goal' : 'text-sb-ink')}>
                  {clock(restLeft)}
                </p>
              </div>
              <div className="flex gap-2">
                <BoardButton onClick={() => update((p) => ({ ...p, restUntil: (p.restUntil ?? Date.now()) + 15000 }))}>
                  +15s
                </BoardButton>
                <BoardButton onClick={() => update((p) => ({ ...p, restUntil: null }))}>{t('session.skipRest')}</BoardButton>
              </div>
            </div>
            <div className="mt-3 h-1 bg-sb-ink/10">
              <div
                className="h-full bg-sb-ink transition-[width] duration-200 ease-linear"
                style={{ width: `${Math.min(100, (restLeft / Math.max(1, item.rest)) * 100)}%` }}
              />
            </div>
          </div>
        )}

        <div className="mt-4">
          {allDone ? (
            <Button variant="goal" size="lg" className="h-16 w-full text-2xl" onClick={finish} loading={saving}>
              {t('session.finish')}
            </Button>
          ) : entry.done ? (
            <div className="flex gap-2">
              <BoardButton onClick={undoSet} className="h-16 px-4">
                <Undo2 className="h-4 w-4" aria-hidden />
                {t('session.undo')}
              </BoardButton>
              <Button variant="goal" size="lg" className="h-16 flex-1 text-2xl" onClick={() => go(next)} disabled={!next}>
                {t('session.toNext')}
              </Button>
            </div>
          ) : (
            <Button variant="goal" size="lg" className="h-16 w-full text-2xl" onClick={logSet}>
              {t('session.logSet')}
            </Button>
          )}
        </div>

        {next && nextItem && (
          <p className="mt-3 flex items-baseline gap-2 text-sm text-sb-dim">
            <span className="font-display font-semibold uppercase tracking-board">{t('session.next')} ▸</span>
            <span className="min-w-0 flex-1 truncate font-display text-base font-semibold uppercase text-sb-ink">
              {nextItem.exercise.name}
            </span>
            <span className="num shrink-0">
              <span className="mr-3">{t('session.setShort', { n: next.set + 1, total: nextItem.sets.length })}</span>
              {nextItem.sets[next.set].reps}×{fmtKg(nextItem.sets[next.set].weight)} kg
            </span>
          </p>
        )}
      </section>

      {/* Below the board: steps, sets, mode, how-to. */}
      <div className="mt-4 flex items-center justify-between gap-2">
        <Button variant="ghost" size="sm" icon={<ChevronLeft className="h-4 w-4" />} disabled={!neighbour(items, mode, cursor, -1)} onClick={() => go(neighbour(items, mode, cursor, -1))}>
          {t('session.prev')}
        </Button>
        <Segmented
          size="sm"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'standard', label: t('session.standard') },
            { value: 'circuit', label: t('session.circuit') },
          ]}
        />
        <Button variant="ghost" size="sm" disabled={!neighbour(items, mode, cursor, 1)} onClick={() => go(neighbour(items, mode, cursor, 1))}>
          {t('session.skip')}
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      <p className="mt-1 text-center text-xs text-muted">{mode === 'circuit' ? t('session.circuitHint') : t('session.standardHint')}</p>

      <section className="mt-6">
        <h2 className="rule-heading mb-3">{t('session.sets')}</h2>
        <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {item.sets.map((st, j) => {
            const here = j === cursor.set
            return (
              <li key={j}>
                <motion.button
                  type="button"
                  onClick={() => go({ ex: cursor.ex, set: j })}
                  animate={st.done ? { scale: [1, 1.04, 1] } : { scale: 1 }}
                  transition={{ duration: 0.25 }}
                  aria-current={here ? 'step' : undefined}
                  className={cn(
                    'flex h-14 w-full items-center gap-2 border px-3 text-left transition-colors',
                    here ? 'border-ink border-b-[3px] border-b-goal' : 'border-line hover:border-ink/50',
                    st.done ? 'bg-ink text-ice' : 'bg-board',
                  )}
                >
                  <span className={cn('num text-2xl font-bold', st.done ? 'text-ice' : 'text-muted')}>{j + 1}</span>
                  <span className="num min-w-0 flex-1 truncate text-[17px] font-semibold">
                    {st.reps}×{fmtKg(st.weight)}
                    <span className={cn('text-xs', st.done ? 'text-ice/70' : 'text-muted')}> kg</span>
                  </span>
                  {st.done && <Check className="h-4 w-4 shrink-0 text-good" aria-label={t('session.logged')} />}
                </motion.button>
              </li>
            )
          })}
          {mode === 'standard' && (
            <li>
              <button
                type="button"
                onClick={addSet}
                className="flex h-14 w-full items-center justify-center gap-1.5 border border-dashed border-line font-display text-[15px] font-semibold uppercase tracking-board text-muted hover:border-ink/50 hover:text-ink"
              >
                <Plus className="h-4 w-4" aria-hidden />
                {t('session.addSet')}
              </button>
            </li>
          )}
        </ol>
      </section>

      <section className="mt-6">
        <h2 className="rule-heading mb-3">{t('session.order')}</h2>
        <ol className="divide-y divide-line border-y border-line">
          {items.map((it, i) => {
            const d = it.sets.filter((x) => x.done).length
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => go({ ex: i, set: Math.max(0, it.sets.findIndex((x) => !x.done)) })}
                  className={cn('flex w-full items-center gap-3 py-2 text-left hover:bg-board', i === cursor.ex && 'bg-board')}
                >
                  <span className={cn('num w-7 text-right text-xl font-bold', i === cursor.ex ? 'text-ink' : 'text-muted')}>{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-display text-[17px] font-semibold uppercase">{it.exercise.name}</span>
                  <span className={cn('num pr-2 text-[15px]', d === it.sets.length ? 'text-good' : 'text-muted')}>
                    {d}/{it.sets.length}
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </section>

      <section className="mt-6">
        {item.exercise.source === 'hockey' && item.exercise.video_url && (
          <VideoBlock key={item.exercise.id} url={item.exercise.video_url} title={item.exercise.name} className="mb-4" />
        )}
        <button
          type="button"
          aria-expanded={howTo}
          onClick={() => setHowTo((o) => !o)}
          className="rule-heading w-full hover:text-ink"
        >
          {howTo ? t('session.hideHowTo') : t('session.showHowTo')}
        </button>
        {howTo && <HowTo id={item.exercise.id} />}
      </section>

      <div className="mt-8 flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-between">
        <Button variant="ghost" onClick={endWithoutSaving} className="text-muted hover:text-goal">
          {t('session.endWithoutSaving')}
        </Button>
        {!allDone && (
          <Button variant="line" onClick={finish} loading={saving}>
            {t('session.finishNow')}
          </Button>
        )}
      </div>
    </div>
  )
}

function HowTo({ id }: { id: number }) {
  const { t } = useTranslation()
  const { data, loading, error } = useLoad<Exercise>(paths.exercise(id))
  if (loading && !data) return <Spinner />
  if (error || !data) return <p className="py-3 text-sm text-muted">{t('session.howToError')}</p>
  // The video already sits above; show the rest.
  return (
    <div className="pt-4">
      <ExerciseDetail exercise={{ ...data, video_url: '' }} />
    </div>
  )
}

/* -------------------------------------------------------------- board bits */

function BoardButton({ children, onClick, className }: { children: ReactNode; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex h-10 items-center justify-center gap-1.5 border border-sb-ink/25 px-3 font-display text-[15px] font-semibold uppercase tracking-board text-sb-ink hover:border-sb-ink',
        className,
      )}
    >
      {children}
    </button>
  )
}

/** One big scoreboard number with − / + and, for reps and kg, tap-to-type. */
function BoardNumber({
  label,
  value,
  display,
  onStep,
  onType,
  step,
  decimal,
}: {
  label: string
  value: number
  display: string
  onStep: (delta: number) => void
  onType?: (n: number) => void
  step: number
  decimal?: boolean
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<string | null>(null)

  const commit = () => {
    if (draft !== null && onType) {
      const n = parseFloat(draft.replace(',', '.'))
      if (Number.isFinite(n)) onType(n)
    }
    setDraft(null)
  }

  return (
    <div className="flex flex-col items-center px-1 py-3">
      <span className="board-label text-sb-dim">{label}</span>
      {onType ? (
        <input
          type="text"
          inputMode={decimal ? 'decimal' : 'numeric'}
          aria-label={label}
          value={draft ?? display}
          onFocus={(e) => {
            setDraft(String(value))
            requestAnimationFrame(() => e.target.select())
          }}
          onChange={(e) => setDraft(e.target.value.replace(/[^\d.,]/g, '').slice(0, 6))}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          className="num w-full bg-transparent text-center text-[52px] font-bold leading-none text-sb-ink focus:outline-none sm:text-[72px]"
        />
      ) : (
        <span className="num text-[52px] font-bold leading-none sm:text-[72px]" aria-label={label}>
          {display}
        </span>
      )}
      <div className="mt-2 flex gap-1.5">
        <button
          type="button"
          onClick={() => onStep(-step)}
          aria-label={t('session.less', { what: label, step })}
          className="flex h-9 w-10 items-center justify-center border border-sb-ink/25 text-sb-ink hover:border-sb-ink"
        >
          <Minus className="h-4 w-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => onStep(step)}
          aria-label={t('session.more', { what: label, step })}
          className="flex h-9 w-10 items-center justify-center border border-sb-ink/25 text-sb-ink hover:border-sb-ink"
        >
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  )
}
