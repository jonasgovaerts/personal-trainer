import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown, ChevronLeft, ChevronRight, PlusCircle, Undo2 } from 'lucide-react'
import { api } from '@shared/api'
import { cn } from '@shared/cn'
import { localDate } from '@shared/format'
import { Button, Group, PageHeader, ProgressBar, Rings, Row, Segmented, Spinner, Stat } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { ExerciseDetail } from '../components/ExerciseSheet'
import { anatomyLine, ExerciseThumb } from '../components/ExerciseTile'
import { Stepper } from '../components/kit'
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
  type SessionExercise,
  type SessionState,
} from '../lib/session'
import type { SessionRouteState } from '../lib/start'
import type { Exercise, Workout } from '../lib/types'
import { useVocab } from '../lib/vocab'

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

const fmtKg = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '').replace(/\.0$/, ''))

/** Session exercises stored before images were carried along have no image_url. */
const media = (e: SessionExercise) => ({ ...e, image_url: e.image_url ?? '' })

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
  const v = useVocab()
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
  const doneHere = item.sets.filter((x) => x.done).length
  const prev = neighbour(items, mode, cursor, -1)
  const skip = neighbour(items, mode, cursor, 1)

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
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(s.startedAt))

  const counterLabel = mode === 'circuit' ? t('session.round') : t('session.set')
  const counterOf = mode === 'circuit' ? rounds : item.sets.length
  const video = item.exercise.source === 'hockey' && item.exercise.video_url

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title={s.name}
        kicker={today}
        actions={
          <Button variant="destructive" size="sm" onClick={endWithoutSaving}>
            {t('session.end')}
          </Button>
        }
      />

      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)] lg:items-start lg:gap-8">
        <div className="space-y-5">
          {/* Live metrics, like the top of the Workout app. */}
          <div className="grid grid-cols-2 gap-3" aria-live="off">
            <Stat label={t('session.elapsed')} value={clock(elapsed)} tone="orange" size="lg" />
            <Stat
              label={t('session.setsDone')}
              value={doneSets}
              unit={t('session.ofTotal', { total: totalSets })}
              size="lg"
              className="text-right [&>div]:justify-end"
            />
          </div>

          <AnimatePresence initial={false}>
            {resting && (
              <motion.section
                key="rest"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.25, ease: [0.32, 0.72, 0, 1] }}
                className="overflow-hidden"
                aria-label={t('session.resting')}
              >
                <div className="rounded-2xl bg-card p-5" role="timer" aria-live="off">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-footnote font-semibold text-label2">{t('session.resting')}</p>
                      <p className={cn('num text-[56px] font-bold leading-[60px]', restLeft <= 5 ? 'text-red' : 'text-label')}>
                        {clock(restLeft)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                      <Button
                        variant="gray"
                        size="sm"
                        onClick={() => update((p) => ({ ...p, restUntil: (p.restUntil ?? Date.now()) + 15000 }))}
                      >
                        {t('session.addRest')}
                      </Button>
                      <Button variant="tinted" size="sm" onClick={() => update((p) => ({ ...p, restUntil: null }))}>
                        {t('session.skipRest')}
                      </Button>
                    </div>
                  </div>
                  <ProgressBar value={restLeft} goal={Math.max(1, item.rest, restLeft)} tone="gray" className="mt-4" />
                </div>
              </motion.section>
            )}
          </AnimatePresence>

          {/* The current exercise. */}
          <section className="rounded-2xl bg-card p-5 sm:p-6" aria-labelledby="session-current">
            <p className="text-footnote font-semibold text-label2">
              {t('session.exerciseOf', { n: cursor.ex + 1, total: items.length })}
            </p>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={cursor.ex}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
              >
                <h2 id="session-current" className="mt-1 text-title1 font-bold [overflow-wrap:anywhere] sm:text-large-title">
                  {item.exercise.name}
                </h2>
                <p className="mt-0.5 text-subhead text-label2">{anatomyLine(item.exercise, v)}</p>
              </motion.div>
            </AnimatePresence>

            <div className="mt-6 flex flex-col items-center">
              <Rings
                size={188}
                stroke={18}
                rings={[{ value: doneHere, goal: item.sets.length, tone: 'orange' }]}
                label={t('session.ringLabel', { done: doneHere, total: item.sets.length })}
              >
                <span className="text-footnote font-semibold text-label2">{counterLabel}</span>
                <span className="num text-[56px] font-bold leading-[56px]">{cursor.set + 1}</span>
                <span className="num text-subhead font-semibold text-label2">{t('session.ofTotal', { total: counterOf })}</span>
              </Rings>
              <p
                className={cn(
                  'mt-3 flex h-5 items-center gap-1 text-subhead font-semibold text-orange transition-opacity',
                  entry.done ? 'opacity-100' : 'opacity-0',
                )}
                aria-hidden={!entry.done}
              >
                <Check className="h-4 w-4" strokeWidth={3} aria-hidden />
                {t('session.logged')}
              </p>
            </div>

            <div className="mt-4 grid gap-5 sm:grid-cols-2">
              <Metric label={t('session.reps')}>
                <Stepper
                  size="lg"
                  label={t('session.reps')}
                  value={entry.reps}
                  onChange={(n) => setEntry({ reps: n })}
                />
              </Metric>
              <Metric label={t('session.kg')}>
                <Stepper
                  size="lg"
                  decimal
                  step={2.5}
                  label={t('session.kg')}
                  value={entry.weight}
                  display={fmtKg}
                  onChange={(n) => setEntry({ weight: n })}
                />
              </Metric>
            </div>

            <div className="mt-5 flex items-center justify-between gap-3 border-t border-separator pt-4">
              <span className="text-subhead text-label2">{t('session.restAfter')}</span>
              <Stepper
                label={t('session.rest')}
                value={item.rest}
                step={15}
                max={600}
                display={clock}
                typeable={false}
                onChange={setRest}
                className="[&>span]:min-w-14"
              />
            </div>

            <div className="mt-5">
              {allDone ? (
                <Button size="lg" block className="h-14 text-headline" onClick={finish} loading={saving}>
                  {t('session.finish')}
                </Button>
              ) : entry.done ? (
                <div className="flex gap-3">
                  <Button variant="gray" size="lg" className="h-14" icon={<Undo2 />} onClick={undoSet}>
                    {t('session.undo')}
                  </Button>
                  <Button size="lg" className="h-14 flex-1 text-headline" onClick={() => go(next)} disabled={!next}>
                    {t('session.toNext')}
                  </Button>
                </div>
              ) : (
                <Button size="lg" block className="h-14 text-headline" onClick={logSet}>
                  {t('session.logSet')}
                </Button>
              )}
            </div>

            <div className="mt-2 flex items-center justify-between">
              <Button variant="plain" size="sm" icon={<ChevronLeft />} disabled={!prev} onClick={() => go(prev)}>
                {t('session.prev')}
              </Button>
              <Button variant="plain" size="sm" disabled={!skip} onClick={() => go(skip)}>
                {t('session.skip')}
                <ChevronRight aria-hidden />
              </Button>
            </div>
          </section>

          {next && nextItem && !(next.ex === cursor.ex) && (
            <Group header={t('session.next')}>
              <Row
                icon={<ExerciseThumb exercise={media(nextItem.exercise)} size={44} />}
                title={nextItem.exercise.name}
                subtitle={t('session.nextLine', {
                  n: next.set + 1,
                  total: nextItem.sets.length,
                  reps: nextItem.sets[next.set].reps,
                  kg: fmtKg(nextItem.sets[next.set].weight),
                })}
                className="after:left-[72px]"
              />
            </Group>
          )}

          <Group footer={mode === 'circuit' ? t('session.circuitHint') : t('session.standardHint')}>
            <Row
              title={t('session.mode')}
              accessory={
                <Segmented
                  size="sm"
                  label={t('session.mode')}
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'standard', label: t('session.standard') },
                    { value: 'circuit', label: t('session.circuit') },
                  ]}
                />
              }
            />
          </Group>
        </div>

        <div className="mt-5 space-y-5 lg:mt-0">
          {video && (
            <VideoBlock key={item.exercise.id} url={item.exercise.video_url} title={item.exercise.name} poster={item.exercise.image_url} />
          )}

          <Group header={t('session.sets')}>
            {item.sets.map((st, j) => {
              const here = j === cursor.set
              return (
                <Row
                  key={j}
                  icon={<SetBadge n={j + 1} done={st.done} here={here} />}
                  title={<span className={cn('text-label', here && 'font-semibold')}>{t('session.setN', { n: j + 1 })}</span>}
                  value={
                    <span className="num">
                      {t('session.setValue', { reps: st.reps, kg: fmtKg(st.weight) })}
                    </span>
                  }
                  onClick={() => go({ ex: cursor.ex, set: j })}
                  className={cn(here && 'bg-fill/60')}
                />
              )
            })}
            {mode === 'standard' && (
              <Row icon={<PlusCircle className="h-[22px] w-[22px] text-tint" aria-hidden />} title={t('session.addSet')} onClick={addSet} />
            )}
          </Group>

          <Group header={t('session.order')}>
            {items.map((it, i) => {
              const d = it.sets.filter((x) => x.done).length
              const complete = d === it.sets.length
              return (
                <Row
                  key={i}
                  icon={<ExerciseThumb exercise={media(it.exercise)} size={44} />}
                  title={<span className={cn('text-label', i === cursor.ex && 'font-semibold')}>{it.exercise.name}</span>}
                  subtitle={anatomyLine(it.exercise, v)}
                  value={
                    <span className={cn('num inline-flex items-center gap-1', complete && 'font-semibold text-orange')}>
                      {complete && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}
                      {t('session.doneOf', { done: d, total: it.sets.length })}
                    </span>
                  }
                  onClick={() => go({ ex: i, set: Math.max(0, it.sets.findIndex((x) => !x.done)) })}
                  className={cn('after:left-[72px]', i === cursor.ex && 'bg-fill/60')}
                />
              )
            })}
          </Group>

          <Group>
            <Row
              title={<span className="text-label">{howTo ? t('session.hideHowTo') : t('session.showHowTo')}</span>}
              accessory={
                <ChevronDown className={cn('h-5 w-5 text-label3 transition-transform duration-200', howTo && 'rotate-180')} aria-hidden />
              }
              onClick={() => setHowTo((o) => !o)}
            />
          </Group>
          {howTo && <HowTo id={item.exercise.id} />}

          {!allDone && (
            <Button variant="gray" size="lg" block onClick={finish} loading={saving}>
              {t('session.finishNow')}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

function Metric({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-footnote font-semibold text-label2">{label}</span>
      {children}
    </div>
  )
}

/** Round set number: orange check when logged, tint ring for the current set. */
function SetBadge({ n, done, here }: { n: number; done: boolean; here: boolean }) {
  return (
    <span
      className={cn(
        'num flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full text-subhead font-semibold',
        done ? 'bg-orange text-white' : here ? 'bg-tint/15 text-tint ring-2 ring-inset ring-tint' : 'bg-fill text-label2',
      )}
      aria-hidden
    >
      {done ? <Check className="h-4 w-4" strokeWidth={3} /> : n}
    </span>
  )
}

function HowTo({ id }: { id: number }) {
  const { t } = useTranslation()
  const { data, loading, error } = useLoad<Exercise>(paths.exercise(id))
  if (loading && !data) return <Spinner />
  if (error || !data) return <p className="px-4 text-footnote text-label2">{t('session.howToError')}</p>
  // The video already sits above; show the rest.
  return <ExerciseDetail exercise={data} media={false} />
}
