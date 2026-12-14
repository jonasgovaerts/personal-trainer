import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, Trash2, Upload } from 'lucide-react'
import { api } from '@shared/api'
import { useScoreboard } from '@shared/AppShell'
import { cn } from '@shared/cn'
import { fmtDate, fmtNum, parseDate } from '@shared/format'
import { Button, Empty, IconButton, PageHeader, Rule, Spinner, Tag } from '@shared/ui'
import { useUI } from '@shared/ui/feedback'
import { invalidate, paths, useErrorText, useHistory } from '../lib/data'
import { weekStats } from '../lib/start'
import type { Workout, WorkoutLog } from '../lib/types'

// Activity files go to core's AI chat, which parses them and records the burned
// calories as a coach workout. Security: this uploads a user-chosen file. We only
// let through the three activity formats and core's 10 MB limit; core also caps the
// body size and never writes the file to disk.
const ACTIVITY_EXT = /\.(fit|gpx|tcx)$/i
const MAX_UPLOAD = 10 << 20

interface ChatReply {
  reply: string
  burned_calories?: number
  activity_name?: string
}

/** Sets in a log row; older rows can hold several sets of the same reps. */
const setCount = (l: WorkoutLog) => Math.max(1, l.sets || 1)

function summary(w: Workout) {
  const logs = w.logs ?? []
  let sets = 0
  let volume = 0
  const exercises = new Set<number>()
  for (const l of logs) {
    sets += setCount(l)
    volume += setCount(l) * (l.reps || 0) * (l.weight_kg || 0)
    exercises.add(l.exercise_id)
  }
  return { sets, volume, exercises: exercises.size }
}

/** Logs grouped by exercise, in the order they were first logged. */
function byExercise(logs: WorkoutLog[]) {
  const groups = new Map<number, { name: string; logs: WorkoutLog[] }>()
  for (const l of logs) {
    const g = groups.get(l.exercise_id) ?? { name: l.exercise?.name ?? `#${l.exercise_id}`, logs: [] }
    g.logs.push(l)
    groups.set(l.exercise_id, g)
  }
  return [...groups.values()]
}

export default function History() {
  const { t } = useTranslation()
  const history = useHistory()
  const week = weekStats(history.data)

  useScoreboard([
    { label: t('board.week'), value: week.sessions, of: t('board.sessions', { count: week.sessions }) },
    { label: t('board.sets'), value: week.sets },
  ])

  const months = useMemo(() => {
    const out: { key: string; label: string; workouts: Workout[] }[] = []
    for (const w of history.data ?? []) {
      const d = parseDate(w.date)
      const key = `${d.getFullYear()}-${d.getMonth()}`
      let m = out[out.length - 1]
      if (!m || m.key !== key) {
        m = { key, label: fmtDate(d, { month: 'long', year: 'numeric' }), workouts: [] }
        out.push(m)
      }
      m.workouts.push(w)
    }
    return out
  }, [history.data])

  return (
    <>
      <PageHeader
        title={t('history.title')}
        kicker={history.data ? t('history.count', { count: history.data.length }) : undefined}
        actions={<ImportButton onDone={history.reload} />}
      />

      {history.loading && !history.data ? (
        <Spinner />
      ) : history.error ? (
        <Empty
          title={t('history.loadErrorTitle')}
          action={
            <Button variant="line" onClick={history.reload}>
              {t('library.retry')}
            </Button>
          }
        >
          {t('history.loadErrorBody')}
        </Empty>
      ) : months.length === 0 ? (
        <Empty
          title={t('history.emptyTitle')}
          action={
            <Link to="/" className="font-medium text-blueline underline-offset-4 hover:underline">
              {t('history.emptyAction')}
            </Link>
          }
        >
          {t('history.emptyBody')}
        </Empty>
      ) : (
        <div className="space-y-8">
          {months.map((m) => (
            <section key={m.key}>
              <Rule>{m.label}</Rule>
              <ol className="mt-3 divide-y divide-line border-y border-line">
                {m.workouts.map((w) => (
                  <Entry key={w.id} workout={w} onDeleted={history.reload} />
                ))}
              </ol>
            </section>
          ))}
        </div>
      )}
    </>
  )
}

function Entry({ workout: w, onDeleted }: { workout: Workout; onDeleted: () => void }) {
  const { t } = useTranslation()
  const { toast, confirm } = useUI()
  const errorText = useErrorText()
  const [open, setOpen] = useState(false)
  const d = parseDate(w.date)
  const s = summary(w)
  const name = w.notes?.trim() || t('history.untitled')
  const logs = w.logs ?? []
  const panelId = `workout-${w.id}`

  const remove = () =>
    confirm(
      t('history.deleteConfirm', { name }),
      async () => {
        try {
          await api.coach.del(`/api/workouts/${w.id}`)
          invalidate(paths.history)
          toast(t('history.deleted'), 'success')
          onDeleted()
        } catch (err) {
          toast(errorText(err), 'error')
        }
      },
      { title: t('history.deleteTitle'), confirmLabel: t('history.deleteAction') },
    )

  return (
    <li>
      <div className="flex items-stretch gap-3 py-3">
        <div className="flex w-12 shrink-0 flex-col items-center justify-center border border-line bg-board py-1">
          <span className="font-display text-[11px] font-semibold uppercase tracking-board text-muted">
            {fmtDate(d, { weekday: 'short' })}
          </span>
          <span className="num font-display text-2xl font-bold leading-none">{d.getDate()}</span>
        </div>

        <button
          type="button"
          className="min-w-0 flex-1 text-left disabled:cursor-default"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls={panelId}
          disabled={logs.length === 0}
        >
          <span className="flex items-center gap-1.5">
            <span className="truncate font-display text-lg font-semibold uppercase leading-tight tracking-tight">{name}</span>
            {logs.length > 0 && (
              <ChevronDown
                className={cn('h-4 w-4 shrink-0 text-muted transition-transform', open && 'rotate-180')}
                aria-hidden
              />
            )}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            {logs.length > 0 && (
              <>
                <span className="num">{t('history.sets', { count: s.sets })}</span>
                <span className="num">{t('history.exercises', { count: s.exercises })}</span>
                {s.volume > 0 && <span className="num">{t('history.volume', { kg: fmtNum(s.volume) })}</span>}
              </>
            )}
            {w.calories_burned > 0 && (
              <Tag tone="blueline" className="num">
                {fmtNum(w.calories_burned)} {t('unit.kcal')}
              </Tag>
            )}
            {logs.length === 0 && w.calories_burned <= 0 && <span>{t('history.noSets')}</span>}
          </span>
        </button>

        <IconButton label={t('history.delete', { name })} tone="danger" onClick={remove} className="self-center">
          <Trash2 className="h-4 w-4" />
        </IconButton>
      </div>

      <AnimatePresence initial={false}>
        {open && logs.length > 0 && (
          <motion.div
            id={panelId}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <ul className="space-y-3 pb-4 pl-[3.75rem]">
              {byExercise(logs).map((g) => (
                <li key={g.name}>
                  <p className="text-[15px] font-medium">{g.name}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {g.logs.flatMap((l) =>
                      Array.from({ length: setCount(l) }, (_, i) => (
                        <span key={`${l.id}-${i}`} className="num border border-line bg-board px-2 py-0.5 text-sm">
                          {l.weight_kg > 0
                            ? t('history.setWeighted', { reps: l.reps, kg: fmtNum(l.weight_kg, 2) })
                            : t('history.setReps', { reps: l.reps })}
                        </span>
                      )),
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  )
}

/** Hidden file input that sends a .fit/.gpx/.tcx file to core's AI coach. */
function ImportButton({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const { toast } = useUI()
  const errorText = useErrorText()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const upload = async (file: File) => {
    if (!ACTIVITY_EXT.test(file.name)) {
      toast(t('history.importType'), 'error')
      return
    }
    if (file.size > MAX_UPLOAD) {
      toast(t('history.importSize'), 'error')
      return
    }
    setBusy(true)
    try {
      const body = new FormData()
      body.append('file', file)
      body.append('message', 'Analyze this activity file and extract the activity name and estimated calories burned.')
      const res = await api.core.post<ChatReply>('/api/ai/chat', body)
      if (res.burned_calories && res.burned_calories > 0) {
        toast(
          t('history.imported', { name: res.activity_name || t('history.activity'), kcal: fmtNum(res.burned_calories) }),
          'success',
        )
      } else {
        toast(t('history.importNothing'), 'info')
      }
      invalidate(paths.history)
      onDone()
    } catch (err) {
      toast(errorText(err, 'history.importError'), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".fit,.gpx,.tcx"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) upload(f)
        }}
      />
      <Button
        variant="line"
        loading={busy}
        icon={<Upload className="h-4 w-4" />}
        onClick={() => input.current?.click()}
        title={t('history.importHint')}
      >
        {t('history.import')}
      </Button>
    </>
  )
}
